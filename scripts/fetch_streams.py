"""Resilient Spotify Stream Fetcher (Playwright Primary + Optional RapidAPI Fallback).

Runs daily via GitHub Actions (00:30 UTC / 06:00 AM IST) or manually.
Primary source: Single headless Chromium session via Playwright intercepting
Spotify Web Player's internal `pathfinder/v1/query` (`getTrack` / `getAlbum`)
GraphQL responses, with DOM fallback if playcount is omitted from JSON.
Optional fallback: RapidAPI Spotify Stream Count provider (only used if
`RAPIDAPI_KEYS` is configured and Playwright fails for a track).
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import logging
import os
import random
import re
import sys
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple
from zoneinfo import ZoneInfo
import requests

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts.artist_discovery import (
    DiscoveredRelease,
    discover_new_releases,
    parse_album_tracks_payload,
    parse_artist_discography_releases,
)
from scripts.notify import (
    compute_weekly_digest,
    detect_approaching_major_milestones,
    detect_major_milestone_hits,
    dispatch_notification,
    format_failed_message,
    format_stale_message,
    format_updated_message,
    format_weekly_digest_message,
    should_notify_stale,
)
from scripts.supabase_client import (
    SupabaseAPIError,
    SupabaseRestClient,
    build_supabase_client_from_env,
    load_local_env,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("fetch_streams")

ROTATABLE_STATUS_CODES = {401, 403, 429, 500, 502, 503, 504}
THRESHOLD_PATTERNS = (
    "<1000",
    "< 1000",
    "< 1,000",
    "<1,000",
    "below threshold",
    "less than 1000",
    "less than 1,000",
    "under 1000",
)
DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


@dataclass
class StreamQuote:
    """Normalized stream fetch outcome for a single track."""

    stream_count: Optional[int]
    below_threshold: bool
    provider: str


@dataclass
class ProviderError(Exception):
    """Structured provider failure describing retryability and status."""

    provider: str
    message: str
    status_code: Optional[int] = None
    retryable: bool = True
    rotate_key: bool = False

    def __str__(self) -> str:
        code = f"HTTP {self.status_code} " if self.status_code else ""
        return f"[{self.provider}] {code}{self.message}"


@dataclass
class FetchRunReport:
    """Summary of a complete catalog fetch run."""

    run_date: str
    total_tracks: int
    succeeded: int
    failed: int
    sync_status: str = "updated"
    attempt_number: int = 1
    provider_summary: Dict[str, int] = field(default_factory=dict)
    error_details: List[Dict[str, Any]] = field(default_factory=list)
    duration_seconds: float = 0.0


def parse_stream_number(value: Any) -> Optional[int]:
    """Parse integer stream counts from ints, floats, or comma-formatted strings."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return int(value) if value >= 0 else None
    if isinstance(value, str):
        stripped = value.strip()
        lowered = stripped.lower()
        if any(pat in lowered for pat in THRESHOLD_PATTERNS):
            return None
        digits = re.sub(r"[^\d]", "", stripped)
        if not digits:
            return None
        return int(digits)
    return None


def _walk_payload_for_key(payload: Any, candidate_keys: Sequence[str]) -> Optional[Any]:
    """Depth-first search across nested dicts/lists for stream count keys."""
    if isinstance(payload, dict):
        lower_map = {str(k).lower(): v for k, v in payload.items()}
        for key in candidate_keys:
            if key in lower_map and lower_map[key] is not None:
                return lower_map[key]
        for child in payload.values():
            found = _walk_payload_for_key(child, candidate_keys)
            if found is not None:
                return found
    elif isinstance(payload, list):
        for item in payload:
            found = _walk_payload_for_key(item, candidate_keys)
            if found is not None:
                return found
    return None


def _extract_exact_track_playcount_from_node(
    node: Dict[str, Any],
    target_track_id: str,
) -> Tuple[bool, Optional[Any]]:
    """Verify node matches target_track_id and extract playcount only from that exact track node."""
    target_uri = f"spotify:track:{target_track_id}"
    node_uri = str(node.get("uri") or "")
    node_id = str(node.get("id") or "")

    if node_uri != target_uri and node_id != target_track_id:
        return False, None

    if "playcount" in node:
        return True, node.get("playcount")
    if "playCount" in node:
        return True, node.get("playCount")
    return False, None


def _find_track_node_playcount(
    payload: Any,
    target_track_id: str,
) -> Tuple[bool, Optional[Any]]:
    """Recursively locate ONLY the node whose uri/id matches target_track_id and holds playcount."""
    if isinstance(payload, dict):
        matched, raw_val = _extract_exact_track_playcount_from_node(payload, target_track_id)
        if matched:
            return True, raw_val

        for child in payload.values():
            found, val = _find_track_node_playcount(child, target_track_id)
            if found:
                return True, val

    elif isinstance(payload, list):
        for item in payload:
            found, val = _find_track_node_playcount(item, target_track_id)
            if found:
                return True, val

    return False, None


def _to_stream_quote(raw_playcount: Any, provider_name: str) -> StreamQuote:
    """Convert a matched track's raw playcount value into a normalized StreamQuote."""
    if raw_playcount is None:
        return StreamQuote(stream_count=0, below_threshold=True, provider=provider_name)
    parsed = parse_stream_number(raw_playcount)
    if parsed is None or parsed < 1000:
        return StreamQuote(stream_count=0, below_threshold=True, provider=provider_name)
    return StreamQuote(stream_count=parsed, below_threshold=False, provider=provider_name)


def extract_pathfinder_playcount(
    payload: Any,
    track_id: str,
    provider_name: str = "spotify_playwright",
) -> Tuple[bool, Optional[StreamQuote]]:
    """Strictly inspect a Spotify pathfinder GraphQL JSON payload for the target track's playcount.

    Ignores unrelated tracks (e.g., artist popular tracks or recommendations) by requiring
    an explicit match on `spotify:track:{track_id}` (or `id == track_id`) on the same node
    that holds `playcount`.
    Returns (target_track_seen, StreamQuote | None).
    """
    if not isinstance(payload, dict):
        return False, None

    target_uri = f"spotify:track:{track_id}"

    # Priority 1: Explicit `getTrack` response (`data.trackUnion`) matching target URI/ID
    data = payload.get("data")
    if isinstance(data, dict):
        tu = data.get("trackUnion")
        if isinstance(tu, dict):
            tu_uri = str(tu.get("uri") or "")
            tu_id = str(tu.get("id") or "")
            if tu_uri == target_uri or tu_id == track_id:
                if "playcount" in tu:
                    return True, _to_stream_quote(tu.get("playcount"), provider_name)
                if "playCount" in tu:
                    return True, _to_stream_quote(tu.get("playCount"), provider_name)
                # Primary trackUnion matched this exact track ID, but omitted playcount
                return True, None

    # Priority 2: Search `getAlbum` or nested track nodes strictly matching target URI/ID with playcount
    found_node, raw_playcount = _find_track_node_playcount(payload, track_id)
    if found_node:
        return True, _to_stream_quote(raw_playcount, provider_name)

    return False, None


def parse_dom_playcount_text(
    raw_text: str,
    provider_name: str = "spotify_playwright",
) -> Optional[StreamQuote]:
    """Parse playcount text extracted from Spotify Web Player DOM."""
    cleaned = (raw_text or "").strip()
    if not cleaned:
        return None

    lowered = cleaned.lower()
    if any(pat in lowered for pat in THRESHOLD_PATTERNS):
        return StreamQuote(stream_count=0, below_threshold=True, provider=provider_name)

    match = re.search(r"(\d[\d,]*)", cleaned)
    if not match:
        return None
    count = int(match.group(1).replace(",", ""))
    if count < 1000:
        return StreamQuote(stream_count=0, below_threshold=True, provider=provider_name)
    return StreamQuote(stream_count=count, below_threshold=False, provider=provider_name)


def extract_stream_quote(
    payload: Any,
    provider_name: str,
    raw_text: str = "",
) -> Optional[StreamQuote]:
    """Extract normalized StreamQuote from RapidAPI or generic JSON payloads."""
    combined_text = (raw_text or "").lower()
    if isinstance(payload, dict):
        msg_text = str(payload.get("message") or payload.get("note") or "").lower()
        combined_text = f"{combined_text} {msg_text}"

        if payload.get("below_threshold") is True or payload.get("belowThreshold") is True:
            return StreamQuote(stream_count=0, below_threshold=True, provider=provider_name)

    if any(pat in combined_text for pat in THRESHOLD_PATTERNS):
        return StreamQuote(stream_count=0, below_threshold=True, provider=provider_name)

    candidate_keys = (
        "stream_count",
        "streamcount",
        "streams",
        "playcount",
        "play_count",
        "plays",
        "total_streams",
        "totalstreams",
        "count",
    )
    raw_value = _walk_payload_for_key(payload, candidate_keys)
    if raw_value is None:
        return None

    if isinstance(raw_value, str) and any(p in raw_value.lower() for p in THRESHOLD_PATTERNS):
        return StreamQuote(stream_count=0, below_threshold=True, provider=provider_name)

    parsed = parse_stream_number(raw_value)
    if parsed is None:
        return None

    if parsed < 1000:
        return StreamQuote(stream_count=0, below_threshold=True, provider=provider_name)

    return StreamQuote(stream_count=parsed, below_threshold=False, provider=provider_name)


class StreamProvider(ABC):
    """Abstract base class for stream count data providers."""

    name: str

    @abstractmethod
    def is_configured(self) -> bool:
        """Return True if the provider is ready for use."""

    @abstractmethod
    def fetch_track_streams(self, track_id: str) -> StreamQuote:
        """Fetch current stream count for a Spotify track ID."""

    def close(self) -> None:
        """Optional cleanup hook for stateful providers (e.g., browser sessions)."""


class SpotifyPlaywrightProvider(StreamProvider):
    """Provider 1 (Primary): Headless Chromium intercepting Spotify Web Player Pathfinder GraphQL."""

    name = "spotify_playwright"

    def __init__(
        self,
        playwright_factory: Optional[Callable[[], Any]] = None,
        headless: bool = True,
        timeout_ms: Optional[int] = None,
    ) -> None:
        self._playwright_factory = playwright_factory
        self.headless = headless
        self.timeout_ms = timeout_ms or int(os.getenv("PLAYWRIGHT_TIMEOUT_MS", "25000"))
        self._pw_cm: Any = None
        self._playwright: Any = None
        self._browser: Any = None
        self._context: Any = None

    def is_configured(self) -> bool:
        return os.getenv("SPOTIFY_PLAYWRIGHT_ENABLED", "true").strip().lower() != "false"

    def _ensure_started(self) -> Any:
        """Launch a single Chromium browser + shared context lazily and reuse across all tracks."""
        if self._context is not None:
            return self._context

        factory = self._playwright_factory
        if factory is None:
            try:
                from playwright.sync_api import sync_playwright
            except ImportError as exc:
                raise ProviderError(
                    self.name,
                    "Playwright is not installed. Run `pip install playwright && python -m playwright install chromium`.",
                    retryable=False,
                ) from exc
            factory = sync_playwright

        self._pw_cm = factory()
        self._playwright = self._pw_cm.__enter__()
        self._browser = self._playwright.chromium.launch(
            headless=self.headless,
            args=[
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--disable-blink-features=AutomationControlled",
            ],
        )
        self._context = self._browser.new_context(
            viewport={"width": 1280, "height": 800},
            locale="en-US",
            user_agent=DEFAULT_USER_AGENT,
        )

        # Block audio/video streams to reduce memory & bandwidth while keeping JS/XHR intact
        def _route_filter(route: Any) -> None:
            if route.request.resource_type == "media":
                route.abort()
            else:
                route.continue_()

        self._context.route("**/*", _route_filter)
        return self._context

    @staticmethod
    def _is_pathfinder_response(url: str) -> bool:
        return "api-partner.spotify.com/pathfinder/" in url and "/query" in url

    def _extract_dom_quote(self, page: Any) -> Optional[StreamQuote]:
        """Fall back strictly to reading playcount from the main track header block in DOM.

        Scoping to the top track header prevents accidentally picking up playcounts
        from "Popular tracks by..." or recommended track-list rows lower on the page.
        """
        header_scoped_selectors = (
            'section[data-testid="track-page"] > div:first-child [data-testid="playcount"]',
            '[data-testid="track-page"] header [data-testid="playcount"]',
            'main section > div:first-of-type [data-testid="playcount"]',
            '[data-testid="entityTitle"] ~ div [data-testid="playcount"]',
        )
        for selector in header_scoped_selectors:
            try:
                locator = page.locator(selector).first
                if locator.count() > 0:
                    text = locator.inner_text(timeout=1500)
                    quote = parse_dom_playcount_text(text, self.name)
                    if quote is not None:
                        return quote
            except Exception:  # noqa: BLE001
                continue

        # Fallback: inspect `[data-testid="playcount"]` only if it is NOT inside a track-list/grid
        try:
            el = page.locator('[data-testid="playcount"]').first
            if el.count() > 0:
                is_in_list = False
                if hasattr(el, "evaluate"):
                    is_in_list = bool(
                        el.evaluate(
                            "node => Boolean(node.closest('[data-testid=\"track-list\"], [role=\"grid\"], [aria-label*=\"Popular\"]'))"
                        )
                    )
                if not is_in_list:
                    text = el.inner_text(timeout=1500)
                    quote = parse_dom_playcount_text(text, self.name)
                    if quote is not None:
                        return quote
        except Exception:  # noqa: BLE001
            pass
        return None

    def _is_track_page_rendered(self, page: Any) -> bool:
        """Check whether Spotify's track header rendered cleanly (to detect <1K omitted playcounts)."""
        for selector in ('[data-testid="entityTitle"]', '[data-testid="track-page"]', "h1"):
            try:
                if page.locator(selector).first.count() > 0:
                    return True
            except Exception:  # noqa: BLE001
                continue
        return False

    def fetch_track_streams(self, track_id: str) -> StreamQuote:
        context = self._ensure_started()
        page = context.new_page()

        captured_quote: Optional[StreamQuote] = None
        target_track_seen = False
        below_threshold_seen_at: Optional[float] = None

        def _handle_response(response: Any) -> None:
            nonlocal captured_quote, target_track_seen, below_threshold_seen_at
            try:
                url = str(response.url)
                if not self._is_pathfinder_response(url):
                    return
                if response.status != 200:
                    return
                payload = response.json()
            except Exception:  # noqa: BLE001
                return

            seen, quote = extract_pathfinder_playcount(payload, track_id, self.name)
            if seen:
                target_track_seen = True
                if quote is None and below_threshold_seen_at is None:
                    below_threshold_seen_at = time.monotonic()

            if quote is not None:
                if not quote.below_threshold:
                    captured_quote = quote
                elif captured_quote is None:
                    captured_quote = quote
                    if below_threshold_seen_at is None:
                        below_threshold_seen_at = time.monotonic()

        page.on("response", _handle_response)
        track_url = f"https://open.spotify.com/track/{track_id}"

        try:
            page.goto(track_url, wait_until="domcontentloaded", timeout=self.timeout_ms)

            # Wait specifically until a Pathfinder response resolves the target track's playcount
            # (or until timeout_ms expires). If a matching track node reported <1000/omitted,
            # allow a short 2.0s grace period for any sibling getAlbum response with exact count.
            deadline = time.monotonic() + (self.timeout_ms / 1000.0)
            while time.monotonic() < deadline:
                if captured_quote is not None and not captured_quote.below_threshold:
                    return captured_quote
                if (
                    below_threshold_seen_at is not None
                    and (time.monotonic() - below_threshold_seen_at) >= 2.0
                ):
                    break
                page.wait_for_timeout(200)

            if captured_quote is not None:
                return captured_quote

            # Only fall back to strictly header-scoped DOM parsing if Pathfinder did not return playcount
            dom_quote = self._extract_dom_quote(page)
            if dom_quote is not None:
                return dom_quote

            # If Spotify rendered the track page & returned the target track's Pathfinder node
            # without a playcount, Spotify suppresses public playcounts under 1,000 streams.
            if target_track_seen and self._is_track_page_rendered(page):
                return StreamQuote(stream_count=0, below_threshold=True, provider=self.name)

            raise ProviderError(
                self.name,
                f"Target track {track_id} playcount missing from Pathfinder and DOM",
                retryable=True,
            )
        except ProviderError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise ProviderError(
                self.name,
                f"Playwright navigation/interception failed: {exc}",
                retryable=True,
            ) from exc
        finally:
            try:
                page.close()
            except Exception:  # noqa: BLE001
                pass

    def _browse_and_collect_pathfinder(
        self,
        url: str,
        is_ready: Callable[[List[Dict[str, Any]]], bool],
    ) -> List[Dict[str, Any]]:
        """Open a Spotify Web Player URL and collect Pathfinder GraphQL JSON payloads."""
        context = self._ensure_started()
        page = context.new_page()
        payloads: List[Dict[str, Any]] = []

        def _handle_response(response: Any) -> None:
            try:
                resp_url = str(response.url)
                if not self._is_pathfinder_response(resp_url) or response.status != 200:
                    return
                payload = response.json()
                if isinstance(payload, dict):
                    payloads.append(payload)
            except Exception:  # noqa: BLE001
                return

        page.on("response", _handle_response)
        try:
            page.goto(url, wait_until="domcontentloaded", timeout=self.timeout_ms)
            deadline = time.monotonic() + (self.timeout_ms / 1000.0)
            while time.monotonic() < deadline:
                if is_ready(payloads):
                    return payloads
                page.wait_for_timeout(200)
            return payloads
        except Exception as exc:  # noqa: BLE001
            raise ProviderError(
                self.name,
                f"Playwright navigation failed for {url}: {exc}",
                retryable=True,
            ) from exc
        finally:
            try:
                page.close()
            except Exception:  # noqa: BLE001
                pass

    def fetch_artist_releases(self, artist_id: str) -> List[DiscoveredRelease]:
        """Load an artist's discography page and extract release metadata."""
        url = f"https://open.spotify.com/artist/{artist_id}/discography/all"
        payloads = self._browse_and_collect_pathfinder(
            url,
            is_ready=lambda p: (
                lambda res: bool(res[0]) or res[1] == 0
            )(parse_artist_discography_releases(p)),
        )
        releases, _ = parse_artist_discography_releases(payloads)
        return releases

    def fetch_album_tracks(self, album_id: str) -> List[Dict[str, Any]]:
        """Load an album/single page and extract normalized track rows."""
        url = f"https://open.spotify.com/album/{album_id}"
        payloads = self._browse_and_collect_pathfinder(
            url,
            is_ready=lambda p: bool(parse_album_tracks_payload(p, album_id)),
        )
        return parse_album_tracks_payload(payloads, album_id)

    def close(self) -> None:
        """Close the shared Chromium browser and Playwright runtime cleanly."""
        for obj, method in (
            (self._context, "close"),
            (self._browser, "close"),
        ):
            if obj is not None:
                try:
                    getattr(obj, method)()
                except Exception:  # noqa: BLE001
                    pass
        if self._pw_cm is not None:
            try:
                self._pw_cm.__exit__(None, None, None)
            except Exception:  # noqa: BLE001
                pass
        self._context = None
        self._browser = None
        self._playwright = None
        self._pw_cm = None


class RapidAPIStreamProvider(StreamProvider):
    """Provider 2 (Optional Fallback): RapidAPI Spotify Stream Count provider with key rotation."""

    name = "rapidapi_fallback"

    def __init__(
        self,
        keys: Optional[Sequence[str]] = None,
        endpoint_url: Optional[str] = None,
        host: Optional[str] = None,
        timeout_sec: int = 15,
        session: Optional[requests.Session] = None,
        provider_name: str = "rapidapi_fallback",
    ) -> None:
        self.name = provider_name
        if keys is not None:
            self.keys = [k.strip() for k in keys if k and k.strip()]
        else:
            raw_keys = os.getenv("RAPIDAPI_KEYS", "") or os.getenv("RAPIDAPI_KEY", "")
            self.keys = [k.strip() for k in raw_keys.split(",") if k.strip()]

        self.endpoint_url = (
            endpoint_url
            if endpoint_url is not None
            else os.getenv(
                "RAPIDAPI_ENDPOINT_URL",
                "https://spotify-statistics-and-stream-count.p.rapidapi.com/track",
            )
        ).strip()
        self.host = (
            host
            if host is not None
            else os.getenv(
                "RAPIDAPI_HOST",
                "spotify-statistics-and-stream-count.p.rapidapi.com",
            )
        ).strip()
        self.timeout_sec = timeout_sec
        self.session = session or requests.Session()
        self._key_index = 0
        self._exhausted_keys: set[int] = set()

    def is_configured(self) -> bool:
        return bool(self.keys and self.endpoint_url and self.host)

    def _current_key(self) -> str:
        if not self.keys:
            raise ProviderError(self.name, "No RapidAPI keys configured", retryable=False)
        if len(self._exhausted_keys) >= len(self.keys):
            self._exhausted_keys.clear()
        for _ in range(len(self.keys)):
            idx = self._key_index % len(self.keys)
            if idx not in self._exhausted_keys:
                return self.keys[idx]
            self._key_index = (self._key_index + 1) % len(self.keys)
        return self.keys[self._key_index % len(self.keys)]

    def rotate_key(self, mark_exhausted: bool = False) -> None:
        if not self.keys:
            return
        if mark_exhausted:
            self._exhausted_keys.add(self._key_index % len(self.keys))
        self._key_index = (self._key_index + 1) % len(self.keys)

    def fetch_track_streams(self, track_id: str) -> StreamQuote:
        api_key = self._current_key()
        headers = {
            "X-RapidAPI-Key": api_key,
            "X-RapidAPI-Host": self.host,
            "Accept": "application/json",
        }
        params = {
            "url": f"https://open.spotify.com/track/{track_id}",
            "spotify_track_id": track_id,
            "id": track_id,
        }

        try:
            resp = self.session.get(
                self.endpoint_url,
                headers=headers,
                params=params,
                timeout=self.timeout_sec,
            )
        except requests.RequestException as exc:
            raise ProviderError(
                self.name,
                f"Network error: {exc}",
                retryable=True,
                rotate_key=False,
            ) from exc

        if resp.status_code in ROTATABLE_STATUS_CODES:
            self.rotate_key(mark_exhausted=(resp.status_code in {401, 403, 429}))
            raise ProviderError(
                self.name,
                resp.text[:250] or "RapidAPI quota/auth/upstream error",
                status_code=resp.status_code,
                retryable=True,
                rotate_key=True,
            )

        if resp.status_code == 404:
            if any(pat in resp.text.lower() for pat in THRESHOLD_PATTERNS):
                return StreamQuote(stream_count=0, below_threshold=True, provider=self.name)
            raise ProviderError(
                self.name,
                "Track not found on RapidAPI provider",
                status_code=404,
                retryable=False,
            )

        if not resp.ok:
            raise ProviderError(
                self.name,
                resp.text[:250] or "Unexpected HTTP status",
                status_code=resp.status_code,
                retryable=False,
            )

        try:
            payload = resp.json()
        except ValueError as exc:
            raise ProviderError(self.name, "Invalid JSON payload", retryable=False) from exc

        quote = extract_stream_quote(payload, self.name, resp.text)
        if quote is None:
            raise ProviderError(
                self.name,
                "Stream count field missing from RapidAPI payload",
                retryable=False,
            )
        return quote


class MockStreamProvider(StreamProvider):
    """Deterministic offline mock provider for tests & `--dry-run --mock` verification."""

    name = "mock_provider"

    def is_configured(self) -> bool:
        return True

    def fetch_track_streams(self, track_id: str) -> StreamQuote:
        digest = int(hashlib.sha256(track_id.encode("utf-8")).hexdigest()[:8], 16)
        if digest % 11 == 0:
            return StreamQuote(stream_count=0, below_threshold=True, provider=self.name)
        streams = 1200 + (digest % 48000)
        return StreamQuote(stream_count=streams, below_threshold=False, provider=self.name)


def build_default_providers(mock: bool = False) -> List[StreamProvider]:
    """Build provider chain: Playwright Primary -> Optional RapidAPI Fallback."""
    if mock:
        return [MockStreamProvider()]

    timeout_sec = int(os.getenv("REQUEST_TIMEOUT_SEC", "15"))
    return [
        SpotifyPlaywrightProvider(),
        RapidAPIStreamProvider(timeout_sec=timeout_sec),
    ]


def fetch_track_with_failover(
    track_id: str,
    providers: Sequence[StreamProvider],
    max_retries: int = 2,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> StreamQuote:
    """Try primary provider (max retries) and optionally fall back if configured."""
    errors: List[str] = []

    for provider in providers:
        if not provider.is_configured():
            continue

        attempts_allowed = max_retries + 1  # initial attempt + up to max_retries retries
        for attempt in range(attempts_allowed):
            try:
                return provider.fetch_track_streams(track_id)
            except ProviderError as exc:
                errors.append(str(exc))
                is_last_attempt = attempt >= attempts_allowed - 1
                if not exc.retryable or is_last_attempt:
                    logger.warning(
                        "Provider %s failed for %s (attempt %d/%d): %s",
                        provider.name,
                        track_id,
                        attempt + 1,
                        attempts_allowed,
                        exc,
                    )
                    break

                delay = (0.4 + random.uniform(0.1, 0.4)) if exc.rotate_key else (
                    (2 ** attempt) + random.uniform(0.2, 0.7)
                )
                logger.info(
                    "Retrying %s with %s in %.2fs (attempt %d/%d)...",
                    track_id,
                    provider.name,
                    delay,
                    attempt + 2,
                    attempts_allowed,
                )
                sleep_fn(delay)

    if not errors:
        raise RuntimeError("No configured stream providers available.")
    raise RuntimeError(" | ".join(errors))


def compute_daily_delta(
    today_streams: Optional[int],
    previous_streams: Optional[int],
    below_threshold: bool = False,
) -> int:
    """Compute daily_delta = today_streams - previous_recorded_streams.

    Returns 0 on the baseline snapshot (when previous_streams is None) or when
    the track is below the 1,000 stream threshold.
    """
    if below_threshold or today_streams is None or previous_streams is None:
        return 0
    return int(today_streams - previous_streams)


def load_previous_stream_map(
    client: SupabaseRestClient,
    target_date: str,
) -> Dict[str, int]:
    """Fetch the most recent measurable stream_count per track prior to target_date."""
    rows = client.select(
        table="daily_streams",
        columns="spotify_track_id,recorded_date,stream_count,below_threshold",
        filters={
            "recorded_date": f"lt.{target_date}",
            "below_threshold": "eq.false",
            "stream_count": "not.is.null",
        },
        order="recorded_date.desc,id.desc",
    )
    previous_map: Dict[str, int] = {}
    for row in rows:
        tid = row["spotify_track_id"]
        if tid not in previous_map and row.get("stream_count") is not None:
            previous_map[tid] = int(row["stream_count"])
    return previous_map


def _can_use_supabase_from_env() -> bool:
    return bool(
        os.getenv("SUPABASE_URL", "").strip()
        and os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    )


def _upsert_tracks_safe(db_client: SupabaseRestClient, rows: List[Dict[str, Any]]) -> None:
    """Upsert track rows, gracefully stripping newer schema columns if migration has not run."""
    if not rows:
        return
    try:
        db_client.upsert(
            table="tracks",
            rows=rows,
            on_conflict="spotify_track_id",
            batch_size=100,
        )
    except SupabaseAPIError as exc:
        if exc.status_code in (400, 404) and any(
            col in exc.message for col in ("language", "work_id", "title_mr")
        ):
            logger.warning(
                "tracks table missing title_mr/work_id/language columns; falling back to base track fields."
            )
            legacy_rows = [
                {k: v for k, v in r.items() if k not in ("title_mr", "work_id", "language")}
                for r in rows
            ]
            db_client.upsert(
                table="tracks",
                rows=legacy_rows,
                on_conflict="spotify_track_id",
                batch_size=100,
            )
        else:
            raise


def export_supabase_backup(db_client: SupabaseRestClient, output_dir: Path) -> Dict[str, int]:
    """Export tracks, daily_streams, fetch_logs, and optional catalog_events to CSV backups."""
    output_dir.mkdir(parents=True, exist_ok=True)
    specs = [
        ("tracks", "*", "created_at.asc,spotify_track_id.asc"),
        ("daily_streams", "*", "recorded_date.asc,id.asc"),
        ("fetch_logs", "*", "created_at.asc,id.asc"),
    ]
    counts: Dict[str, int] = {}
    for table, cols, order in specs:
        rows = db_client.select(table=table, columns=cols, order=order)
        counts[table] = len(rows)
        dest = output_dir / f"{table}.csv"
        fieldnames = sorted({k for r in rows for k in r.keys()}) if rows else []
        with dest.open("w", encoding="utf-8", newline="") as fh:
            if fieldnames:
                writer = csv.DictWriter(fh, fieldnames=fieldnames)
                writer.writeheader()
                writer.writerows(rows)

    try:
        ev_rows = db_client.select(table="catalog_events", columns="*", order="event_date.asc,id.asc")
        counts["catalog_events"] = len(ev_rows)
        dest = output_dir / "catalog_events.csv"
        fieldnames = sorted({k for r in ev_rows for k in r.keys()}) if ev_rows else []
        with dest.open("w", encoding="utf-8", newline="") as fh:
            if fieldnames:
                writer = csv.DictWriter(fh, fieldnames=fieldnames)
                writer.writeheader()
                writer.writerows(ev_rows)
    except SupabaseAPIError:
        # Optional table prior to running supabase_migration.sql
        pass
    return counts


def _insert_fetch_log(db_client: SupabaseRestClient, row: Dict[str, Any]) -> None:
    """Insert a fetch_logs record, gracefully degrading if migration columns are missing."""
    try:
        db_client.insert(table="fetch_logs", rows=[row])
    except SupabaseAPIError as exc:
        if exc.status_code in (400, 404) and (
            "sync_status" in exc.message or "attempt_number" in exc.message
        ):
            logger.warning(
                "fetch_logs missing sync_status/attempt_number columns; run schema.sql migration. Falling back."
            )
            legacy_row = {
                k: v
                for k, v in row.items()
                if k not in ("sync_status", "attempt_number")
            }
            db_client.insert(table="fetch_logs", rows=[legacy_row])
        else:
            raise


def _load_todays_logs(db_client: SupabaseRestClient, run_date: str) -> List[Dict[str, Any]]:
    """Load existing fetch_logs entries for run_date ordered chronologically."""
    return db_client.select(
        table="fetch_logs",
        columns="*",
        filters={"run_date": f"eq.{run_date}"},
        order="created_at.asc,id.asc",
    )


def _get_local_now() -> datetime:
    tz_name = os.getenv("SYNC_TIMEZONE", "Asia/Kolkata").strip() or "Asia/Kolkata"
    return datetime.now(ZoneInfo(tz_name))


def is_already_updated_for_date(todays_logs: Sequence[Dict[str, Any]]) -> bool:
    """Return True if any log for today already recorded updated or baseline status."""
    return any(row.get("sync_status") in ("updated", "baseline") for row in todays_logs)


def check_today_updated(
    target_date: Optional[str] = None,
    client: Optional[SupabaseRestClient] = None,
    now_local: Optional[datetime] = None,
) -> Tuple[str, bool]:
    """Fast DB-only pre-check to see if today's IST date is already updated."""
    local_now = now_local or _get_local_now()
    run_date = target_date or local_now.date().isoformat()
    db_client = client if client is not None else build_supabase_client_from_env()
    todays_logs = _load_todays_logs(db_client, run_date)
    return run_date, is_already_updated_for_date(todays_logs)


def run_daily_fetch(
    target_date: Optional[str] = None,
    dry_run: bool = False,
    mock: bool = False,
    limit: Optional[int] = None,
    smart_retry: bool = False,
    force: bool = False,
    batch_index: Optional[int] = None,
    total_batches: Optional[int] = None,
    weekly_digest: bool = False,
    providers: Optional[Sequence[StreamProvider]] = None,
    client: Optional[SupabaseRestClient] = None,
    sleep_fn: Callable[[float], None] = time.sleep,
    now_local: Optional[datetime] = None,
    notifier: Callable[[str], Dict[str, bool]] = dispatch_notification,
) -> FetchRunReport:
    """Execute the daily fetch job with smart stale detection, reused Chromium, and notifications."""
    started_at = time.monotonic()
    local_now = now_local or _get_local_now()
    run_date = target_date or local_now.date().isoformat()
    min_delay = float(os.getenv("FETCH_MIN_DELAY_SEC", "2.0"))
    max_delay = float(os.getenv("FETCH_MAX_DELAY_SEC", "4.0"))
    max_retries = int(os.getenv("FETCH_MAX_RETRIES", "2"))

    if client is not None:
        db_client: Optional[SupabaseRestClient] = client
    elif dry_run and (mock or not _can_use_supabase_from_env()):
        db_client = None
    else:
        db_client = build_supabase_client_from_env()

    todays_logs: List[Dict[str, Any]] = []
    attempt_number = 1
    has_stale_today = False

    if db_client is not None:
        todays_logs = _load_todays_logs(db_client, run_date)
        attempt_number = len(todays_logs) + 1
        has_stale_today = any(row.get("sync_status") == "stale" for row in todays_logs)

        if smart_retry and not force:
            if is_already_updated_for_date(todays_logs):
                logger.info("Today's streams are already updated. Skipping.")
                return FetchRunReport(
                    run_date=run_date,
                    total_tracks=0,
                    succeeded=0,
                    failed=0,
                    sync_status="skipped",
                    attempt_number=attempt_number,
                    duration_seconds=round(time.monotonic() - started_at, 2),
                )

    active_providers = (
        list(providers) if providers is not None else build_default_providers(mock=mock)
    )

    all_db_tracks: List[Dict[str, Any]] = []
    if db_client is not None:
        all_db_tracks = db_client.select(
            table="tracks",
            columns="spotify_track_id,song_name,album,album_date,is_active",
            order="created_at.asc,spotify_track_id.asc",
        )
        tracks = [t for t in all_db_tracks if t.get("is_active", True)]
        previous_map = load_previous_stream_map(db_client, run_date)
    else:
        from scripts.seed_tracks import parse_and_deduplicate_csv, resolve_csv_path

        tracks = parse_and_deduplicate_csv(resolve_csv_path(None)).unique_tracks
        all_db_tracks = list(tracks)
        previous_map = {}

    if total_batches is not None and total_batches > 1:
        idx_val = max(0, batch_index or 0)
        if idx_val >= total_batches:
            raise ValueError(f"--batch-index ({idx_val}) must be < --total-batches ({total_batches}).")
        tracks = [t for i, t in enumerate(tracks) if i % total_batches == idx_val]

    if limit is not None and limit > 0:
        tracks = tracks[:limit]

    report = FetchRunReport(
        run_date=run_date,
        total_tracks=len(tracks),
        succeeded=0,
        failed=0,
        attempt_number=attempt_number,
    )
    snapshots: List[Dict[str, Any]] = []
    fetched_timestamp = datetime.now(timezone.utc).isoformat()
    track_names = {
        t["spotify_track_id"]: t.get("song_name", t["spotify_track_id"]) for t in tracks
    }

    prefetched_quotes: Dict[str, StreamQuote] = {}
    prefetched_errors: Dict[str, str] = {}
    canary_aborted_stale = False

    try:
        # Smart-Retry Canary Probe: test top 3 highest-stream active tracks first
        if smart_retry and not force and previous_map and tracks:
            canary_tracks = sorted(
                [t for t in tracks if t["spotify_track_id"] in previous_map],
                key=lambda t: previous_map[t["spotify_track_id"]],
                reverse=True,
            )[:3]

            if canary_tracks:
                logger.info(
                    "Running smart-retry canary probe on %d top tracks (Attempt #%d)...",
                    len(canary_tracks),
                    attempt_number,
                )
                comparable_results: List[Tuple[str, int, int]] = []

                for c_idx, c_track in enumerate(canary_tracks):
                    cid = c_track["spotify_track_id"]
                    cname = track_names[cid]
                    try:
                        quote = fetch_track_with_failover(
                            track_id=cid,
                            providers=active_providers,
                            max_retries=max_retries,
                            sleep_fn=sleep_fn,
                        )
                        prefetched_quotes[cid] = quote
                        if not quote.below_threshold and quote.stream_count is not None:
                            comparable_results.append(
                                (cid, quote.stream_count, previous_map[cid])
                            )
                    except Exception as exc:  # noqa: BLE001
                        prefetched_errors[cid] = str(exc)
                        logger.warning("Canary probe failed for %s (%s): %s", cname, cid, exc)

                    if c_idx < len(canary_tracks) - 1 and max_delay > 0:
                        sleep_fn(random.uniform(min_delay, max_delay))

                unchanged_count = sum(
                    1 for _, curr, prev in comparable_results if curr == prev
                )
                updated_canary = len(comparable_results) - unchanged_count
                if local_now.hour < 12 and len(comparable_results) >= 2:
                    # Morning: wait for full rollover across all tested canary tracks
                    is_canary_stale = unchanged_count > 0
                elif local_now.hour < 20 and len(comparable_results) >= 3:
                    # Afternoon: require majority (>= 2/3) canary rollover so 1 early song
                    # doesn't cause dozens of lagging 0-gain / double-day rows later.
                    is_canary_stale = updated_canary < 2
                else:
                    is_canary_stale = bool(comparable_results) and (
                        unchanged_count == len(comparable_results)
                    )
                if is_canary_stale:
                    canary_aborted_stale = True
                    report.sync_status = "stale"
                    checkpoint_label = local_now.strftime("%I:%M %p IST")
                    report.provider_summary = {"canary_checked": len(comparable_results)}
                    reason = (
                        f"Partial Spotify rollover detected ({updated_canary}/{len(comparable_results)} canary tracks updated at {checkpoint_label}); waiting for full catalog refresh."
                        if unchanged_count < len(comparable_results)
                        else f"All {len(comparable_results)} canary tracks unchanged (delta == 0) vs previous snapshot; next retry window will run automatically."
                    )
                    report.error_details = [
                        {
                            "spotify_track_id": "CANARY_PROBE",
                            "song_name": f"Checkpoint #{attempt_number} ({checkpoint_label})",
                            "error": reason,
                        }
                    ]
                    logger.info(
                        "Canary check stale (%d/%d unchanged) at %s. Skipping remaining %d tracks.",
                        unchanged_count,
                        len(comparable_results),
                        checkpoint_label,
                        max(0, len(tracks) - len(canary_tracks)),
                    )

        if not canary_aborted_stale:
            # Discover any brand-new releases uploaded by monitored artists before scraping streams
            discovery_provider = next(
                (
                    prov
                    for prov in active_providers
                    if prov.is_configured()
                    and hasattr(prov, "fetch_artist_releases")
                    and hasattr(prov, "fetch_album_tracks")
                ),
                None,
            )
            if discovery_provider is not None and not mock and limit is None and (total_batches is None or total_batches <= 1):
                discovered_tracks = discover_new_releases(
                    provider=discovery_provider,  # type: ignore[arg-type]
                    existing_tracks=all_db_tracks,
                    reference_date=run_date,
                )
                if discovered_tracks:
                    if not dry_run and db_client is not None:
                        _upsert_tracks_safe(db_client, discovered_tracks)
                    for row in discovered_tracks:
                        tracks.append(row)
                        track_names[row["spotify_track_id"]] = row.get(
                            "song_name", row["spotify_track_id"]
                        )
                    report.total_tracks = len(tracks)
                    logger.info(
                        "Auto-discovered %d new track(s)%s: %s",
                        len(discovered_tracks),
                        " (dry-run; skipped Supabase upsert)" if dry_run else "",
                        ", ".join(
                            f"{r['song_name']} ({r['spotify_track_id']})"
                            for r in discovered_tracks
                        ),
                    )

            for idx, track in enumerate(tracks):
                track_id = track["spotify_track_id"]
                song_name = track_names[track_id]

                try:
                    if track_id in prefetched_errors:
                        raise RuntimeError(prefetched_errors[track_id])

                    if track_id in prefetched_quotes:
                        quote = prefetched_quotes[track_id]
                    else:
                        quote = fetch_track_with_failover(
                            track_id=track_id,
                            providers=active_providers,
                            max_retries=max_retries,
                            sleep_fn=sleep_fn,
                        )

                    prev_streams = previous_map.get(track_id)
                    delta = compute_daily_delta(
                        quote.stream_count,
                        prev_streams,
                        below_threshold=quote.below_threshold,
                    )

                    snapshots.append(
                        {
                            "spotify_track_id": track_id,
                            "recorded_date": run_date,
                            "stream_count": quote.stream_count,
                            "daily_delta": delta,
                            "below_threshold": quote.below_threshold,
                            "provider": quote.provider,
                            "fetched_at": fetched_timestamp,
                        }
                    )
                    report.succeeded += 1
                    report.provider_summary[quote.provider] = (
                        report.provider_summary.get(quote.provider, 0) + 1
                    )
                    logger.info(
                        "[%d/%d] %s (%s): streams=%s, delta=%+d, below_1k=%s [%s]",
                        idx + 1,
                        len(tracks),
                        song_name,
                        track_id,
                        "<1000 (0)" if quote.below_threshold else quote.stream_count,
                        delta,
                        quote.below_threshold,
                        quote.provider,
                    )
                except Exception as exc:  # noqa: BLE001
                    report.failed += 1
                    report.error_details.append(
                        {
                            "spotify_track_id": track_id,
                            "song_name": song_name,
                            "error": str(exc),
                        }
                    )
                    logger.error(
                        "[%d/%d] FAILED %s (%s): %s",
                        idx + 1,
                        len(tracks),
                        song_name,
                        track_id,
                        exc,
                    )

                if (
                    idx < len(tracks) - 1
                    and max_delay > 0
                    and track_id not in prefetched_quotes
                    and track_id not in prefetched_errors
                ):
                    sleep_fn(random.uniform(min_delay, max_delay))

            # End-of-run safeguard: re-check established >=3K tracks that returned delta=0
            # in case Spotify edge caches lagged a few minutes behind canary tracks.
            stale_recheck_candidates = [
                snap
                for snap in snapshots
                if not snap.get("below_threshold")
                and int(snap.get("daily_delta") or 0) == 0
                and previous_map.get(snap["spotify_track_id"], 0) >= 3_000
            ][:12]
            if stale_recheck_candidates and not mock and limit is None:
                logger.info(
                    "Re-checking %d high-volume track(s) that reported delta == 0 during initial pass...",
                    len(stale_recheck_candidates),
                )
                for snap in stale_recheck_candidates:
                    tid = snap["spotify_track_id"]
                    cname = track_names.get(tid, tid)
                    if max_delay > 0:
                        sleep_fn(random.uniform(min_delay, max_delay))
                    try:
                        fresh_quote = fetch_track_with_failover(
                            track_id=tid,
                            providers=active_providers,
                            max_retries=1,
                            sleep_fn=sleep_fn,
                        )
                    except Exception as exc:  # noqa: BLE001
                        logger.warning("End-of-run recheck skipped for %s (%s): %s", cname, tid, exc)
                        continue

                    prev_streams = previous_map.get(tid)
                    fresh_delta = compute_daily_delta(
                        fresh_quote.stream_count,
                        prev_streams,
                        below_threshold=fresh_quote.below_threshold,
                    )
                    if (
                        not fresh_quote.below_threshold
                        and fresh_quote.stream_count is not None
                        and prev_streams is not None
                        and fresh_quote.stream_count > prev_streams
                    ):
                        old_provider = snap.get("provider")
                        if old_provider and old_provider in report.provider_summary:
                            report.provider_summary[old_provider] = max(
                                0, report.provider_summary[old_provider] - 1
                            )
                        report.provider_summary[fresh_quote.provider] = (
                            report.provider_summary.get(fresh_quote.provider, 0) + 1
                        )
                        snap["stream_count"] = fresh_quote.stream_count
                        snap["daily_delta"] = fresh_delta
                        snap["provider"] = fresh_quote.provider
                        snap["fetched_at"] = datetime.now(timezone.utc).isoformat()
                        logger.info(
                            "End-of-run recheck updated %s (%s): streams=%s, delta=%+d",
                            cname,
                            tid,
                            fresh_quote.stream_count,
                            fresh_delta,
                        )
    finally:
        for provider in active_providers:
            provider.close()

    report.duration_seconds = round(time.monotonic() - started_at, 2)
    if report.duration_seconds >= 900:
        logger.warning(
            "Scrape duration %.1fs exceeded 15 minutes (workflow timeout is 20m); consider sharding with --batch-index / --total-batches.",
            report.duration_seconds,
        )

    if not canary_aborted_stale:
        if report.total_tracks > 0 and report.succeeded == 0:
            report.sync_status = "failed"
        elif not previous_map:
            report.sync_status = "baseline"
        elif report.failed > 0:
            report.sync_status = "partial"
        else:
            report.sync_status = "updated"

    if not dry_run and db_client is not None:
        if snapshots:
            db_client.upsert(
                table="daily_streams",
                rows=snapshots,
                on_conflict="spotify_track_id,recorded_date",
                batch_size=100,
            )
        _insert_fetch_log(
            db_client,
            {
                "run_date": report.run_date,
                "total_tracks": report.total_tracks,
                "succeeded": report.succeeded,
                "failed": report.failed,
                "sync_status": report.sync_status,
                "attempt_number": report.attempt_number,
                "provider_summary": report.provider_summary,
                "error_details": report.error_details,
                "duration_seconds": report.duration_seconds,
            },
        )
        logger.info(
            "Saved %d stream snapshots and 1 fetch_logs entry (%s) for %s in %.1fs.",
            len(snapshots),
            report.sync_status,
            report.run_date,
            report.duration_seconds,
        )

        # Optional Phone Notifications (including FAILED runs!)
        if report.sync_status == "failed":
            notifier(
                format_failed_message(
                    run_date=report.run_date,
                    total_tracks=report.total_tracks,
                    attempt_number=report.attempt_number,
                    error_details=report.error_details,
                )
            )
        elif report.sync_status == "stale":
            if should_notify_stale(
                attempt_number=report.attempt_number,
                now_local_hour=local_now.hour,
                is_first_stale_today=(not has_stale_today),
            ):
                is_final = local_now.hour >= 21 or report.attempt_number >= 9
                notifier(
                    format_stale_message(
                        run_date=report.run_date,
                        attempt_number=report.attempt_number,
                        is_final=is_final,
                    )
                )
        elif report.sync_status in ("updated", "partial") and snapshots:
            total_gain = sum(int(s.get("daily_delta") or 0) for s in snapshots)
            top_gainers = sorted(
                [
                    (track_names.get(s["spotify_track_id"], s["spotify_track_id"]), int(s["daily_delta"]))
                    for s in snapshots
                    if int(s.get("daily_delta") or 0) > 0
                ],
                key=lambda item: item[1],
                reverse=True,
            )[:3]
            hits = detect_major_milestone_hits(snapshots, previous_map, track_names)
            approaching = detect_approaching_major_milestones(
                snapshots, track_names, max_remaining=2500
            )
            notifier(
                format_updated_message(
                    run_date=report.run_date,
                    total_gain=total_gain,
                    top_gainers=top_gainers,
                    milestone_hits=hits,
                    approaching_major=approaching,
                )
            )

            digest_weekday = int(os.getenv("WEEKLY_DIGEST_WEEKDAY", "6"))
            should_auto_digest = (
                (weekly_digest or local_now.weekday() == digest_weekday)
                and report.sync_status == "updated"
                and not is_already_updated_for_date(todays_logs)
                and not mock
            )
            if should_auto_digest:
                try:
                    run_weekly_digest(
                        run_date=report.run_date,
                        client=db_client,
                        notifier=notifier,
                        dry_run=False,
                    )
                except Exception as exc:  # noqa: BLE001
                    logger.warning("Weekly digest dispatch skipped: %s", exc)
    else:
        logger.info(
            "Dry-run complete (%s): %d/%d succeeded, %d failed in %.2fs.",
            report.sync_status,
            report.succeeded,
            report.total_tracks,
            report.failed,
            report.duration_seconds,
        )

    return report


def run_weekly_digest(
    run_date: Optional[str] = None,
    client: Optional[SupabaseRestClient] = None,
    notifier: Callable[[str], Dict[str, bool]] = dispatch_notification,
    dry_run: bool = False,
) -> Dict[str, Any]:
    """Compute and optionally dispatch the 7-day catalog digest via notify.py."""
    local_now = _get_local_now()
    effective_date = run_date or local_now.date().isoformat()
    db_client = client if client is not None else build_supabase_client_from_env()
    start_window = (date.fromisoformat(effective_date) - timedelta(days=14)).isoformat()

    db_tracks = db_client.select(
        table="tracks",
        columns="spotify_track_id,song_name,artist,is_active",
        order="created_at.asc,spotify_track_id.asc",
    )
    daily_rows = db_client.select(
        table="daily_streams",
        columns="spotify_track_id,recorded_date,daily_delta",
        filters={
            "recorded_date": f"gte.{start_window}",
        },
        order="recorded_date.asc,id.asc",
    )
    digest = compute_weekly_digest(db_tracks, daily_rows, effective_date)
    message = format_weekly_digest_message(digest)
    logger.info("Weekly digest preview:\n%s", message)
    if not dry_run:
        notifier(message)
    return digest


def main() -> int:
    load_local_env()
    parser = argparse.ArgumentParser(
        description="Fetch daily Spotify stream counts across active catalog tracks."
    )
    parser.add_argument(
        "--date",
        dest="target_date",
        default=None,
        help="Override recorded_date (YYYY-MM-DD, defaults to today in SYNC_TIMEZONE / Asia/Kolkata).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run fetcher without writing snapshots or logs to Supabase.",
    )
    parser.add_argument(
        "--mock",
        action="store_true",
        help="Use deterministic offline mock stream provider without launching Chromium.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Optional max number of tracks to process (useful for live --dry-run spot checks).",
    )
    parser.add_argument(
        "--smart-retry",
        action="store_true",
        help="Skip if today is already updated; probe top 3 canary tracks to detect stale Spotify data.",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Override --smart-retry skip/canary checks and force a full catalog scrape.",
    )
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Only check Supabase fetch_logs for today and write GITHUB_OUTPUT if already updated.",
    )
    parser.add_argument(
        "--batch-index",
        type=int,
        default=None,
        help="Optional 0-based shard index when splitting large catalogs with --total-batches.",
    )
    parser.add_argument(
        "--total-batches",
        type=int,
        default=None,
        help="Optional total shards to split active tracks across multiple jobs.",
    )
    parser.add_argument(
        "--weekly-digest",
        action="store_true",
        help="Send (or preview with --dry-run) the 7-day weekly digest alert now.",
    )
    parser.add_argument(
        "--export-backup",
        default=None,
        help="Export CSV backups of Supabase tables into the given directory and exit.",
    )
    args = parser.parse_args()

    if args.target_date:
        date.fromisoformat(args.target_date)

    if args.export_backup:
        counts = export_supabase_backup(build_supabase_client_from_env(), Path(args.export_backup))
        logger.info("Exported Supabase backup CSVs to %s: %s", args.export_backup, counts)
        return 0

    if args.check_only:
        if args.force:
            already_updated = False
            run_date = args.target_date or _get_local_now().date().isoformat()
        else:
            run_date, already_updated = check_today_updated(target_date=args.target_date)
        logger.info("Pre-check for %s: already_updated=%s", run_date, already_updated)
        gh_output = os.getenv("GITHUB_OUTPUT", "").strip()
        if gh_output:
            with open(gh_output, "a", encoding="utf-8") as fh:
                fh.write(f"already_updated={'true' if already_updated else 'false'}\n")
        return 0

    if args.weekly_digest:
        run_weekly_digest(run_date=args.target_date, dry_run=args.dry_run)
        return 0

    report = run_daily_fetch(
        target_date=args.target_date,
        dry_run=args.dry_run,
        mock=args.mock,
        limit=args.limit,
        smart_retry=args.smart_retry,
        force=args.force,
        batch_index=args.batch_index,
        total_batches=args.total_batches,
        weekly_digest=args.weekly_digest,
    )
    if report.sync_status in ("stale", "skipped"):
        return 0
    return 1 if report.total_tracks > 0 and report.succeeded == 0 else 0


if __name__ == "__main__":
    raise SystemExit(main())
