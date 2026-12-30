"""Unit and integration tests for seeding deduplication, Playwright Pathfinder, and fallback."""

from __future__ import annotations

import os
import unittest
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional
from unittest.mock import MagicMock, patch
from zoneinfo import ZoneInfo

from scripts.artist_discovery import (
    DiscoveredRelease,
    discover_new_releases,
    infer_track_language,
    parse_album_tracks_payload,
    parse_artist_discography_releases,
    select_candidate_releases_to_inspect,
)
from scripts.fetch_streams import (
    RapidAPIStreamProvider,
    SpotifyPlaywrightProvider,
    StreamProvider,
    StreamQuote,
    check_today_updated,
    compute_daily_delta,
    extract_pathfinder_playcount,
    extract_stream_quote,
    fetch_track_with_failover,
    parse_dom_playcount_text,
    run_daily_fetch,
)
from scripts.notify import (
    NotificationConfig,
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
from scripts.supabase_client import SupabaseRestClient
from scripts.seed_tracks import parse_and_deduplicate_csv

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
CSV_PATH = REPO_ROOT / "Swami Maun Lahari (1).csv"


class FakeResponse:
    """Minimal HTTP response stub for testing RapidAPI fallback."""

    def __init__(self, status_code: int, json_data: Any = None, text: str = "") -> None:
        self.status_code = status_code
        self._json_data = json_data
        self.text = text

    @property
    def ok(self) -> bool:
        return 200 <= self.status_code < 300

    def json(self) -> Any:
        if isinstance(self._json_data, Exception):
            raise self._json_data
        return self._json_data


class FakeSupabaseClient:
    """In-memory Supabase client stub recording upserts and audit logs."""

    def __init__(
        self,
        tracks: List[Dict[str, Any]],
        previous_streams: Optional[List[Dict[str, Any]]] = None,
        todays_logs: Optional[List[Dict[str, Any]]] = None,
    ) -> None:
        self.tracks = tracks
        self.previous_streams = previous_streams or []
        self.todays_logs = todays_logs or []
        self.upserted_tracks: List[Dict[str, Any]] = []
        self.upserted_snapshots: List[Dict[str, Any]] = []
        self.inserted_logs: List[Dict[str, Any]] = []

    def select(self, table: str, **kwargs: Any) -> List[Dict[str, Any]]:
        if table == "tracks":
            return self.tracks
        if table == "daily_streams":
            return self.previous_streams
        if table == "fetch_logs":
            return self.todays_logs
        return []

    def upsert(self, table: str, rows: List[Dict[str, Any]], **kwargs: Any) -> List[Dict[str, Any]]:
        if table == "tracks":
            self.upserted_tracks.extend(rows)
        elif table == "daily_streams":
            self.upserted_snapshots.extend(rows)
        return rows

    def insert(self, table: str, rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        if table == "fetch_logs":
            self.inserted_logs.extend(rows)
        return rows


class FakePlaywrightResponse:
    """Stub for Playwright network Response fired during page.goto."""

    def __init__(self, url: str, status: int, json_payload: Any) -> None:
        self.url = url
        self.status = status
        self._payload = json_payload

    def json(self) -> Any:
        return self._payload


class FakeLocator:
    """Stub for Playwright Locator."""

    def __init__(self, text: Optional[str], in_list: bool = False) -> None:
        self._text = text
        self._in_list = in_list
        self.first = self

    def count(self) -> int:
        return 1 if self._text is not None else 0

    def inner_text(self, timeout: int = 1500) -> str:
        return self._text or ""

    def evaluate(self, script: str) -> bool:
        return self._in_list


class FakePage:
    """Stub for Playwright Page emitting configured responses and DOM elements."""

    def __init__(self, script_for_url: Callable[[str], Dict[str, Any]]) -> None:
        self._script_for_url = script_for_url
        self._listeners: Dict[str, List[Callable[[Any], None]]] = {}
        self._dom: Dict[str, Any] = {}
        self._delayed_responses: List[Any] = []
        self._polls = 0
        self.closed = False

    def on(self, event: str, callback: Callable[[Any], None]) -> None:
        self._listeners.setdefault(event, []).append(callback)

    def goto(self, url: str, **kwargs: Any) -> None:
        scenario = self._script_for_url(url)
        if scenario.get("raise_goto"):
            raise RuntimeError(scenario["raise_goto"])
        self._dom = scenario.get("dom", {})
        self._delayed_responses = list(scenario.get("delayed_responses", []))
        for resp in scenario.get("responses", []):
            for cb in self._listeners.get("response", []):
                cb(resp)

    def wait_for_timeout(self, ms: int) -> None:
        self._polls += 1
        if self._polls == 1 and self._delayed_responses:
            for resp in self._delayed_responses:
                for cb in self._listeners.get("response", []):
                    cb(resp)
            self._delayed_responses.clear()
        return None

    def locator(self, selector: str) -> FakeLocator:
        entry = self._dom.get(selector)
        if isinstance(entry, dict):
            return FakeLocator(entry.get("text"), in_list=bool(entry.get("in_list", False)))
        return FakeLocator(entry)

    def close(self) -> None:
        self.closed = True


class FakeBrowserContext:
    """Tracks page creation inside a single shared browser context."""

    def __init__(self, script_for_url: Callable[[str], Dict[str, Any]]) -> None:
        self._script_for_url = script_for_url
        self.pages_created = 0
        self.routes_registered = 0
        self.closed = False

    def route(self, pattern: str, handler: Any) -> None:
        self.routes_registered += 1

    def new_page(self) -> FakePage:
        self.pages_created += 1
        return FakePage(self._script_for_url)

    def close(self) -> None:
        self.closed = True


class FakePlaywrightFactory:
    """Mock sync_playwright context manager verifying single browser/context reuse."""

    def __init__(self, script_for_url: Callable[[str], Dict[str, Any]]) -> None:
        self.context = FakeBrowserContext(script_for_url)
        self.browser = MagicMock()
        self.browser.new_context.return_value = self.context
        self.chromium = MagicMock()
        self.chromium.launch.return_value = self.browser
        self.pw_instance = MagicMock(chromium=self.chromium)

    def __call__(self) -> "FakePlaywrightFactory":
        return self

    def __enter__(self) -> MagicMock:
        return self.pw_instance

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        return None


class TestSeedDeduplication(unittest.TestCase):
    def test_csv_deduplicates_strictly_by_track_id(self) -> None:
        report = parse_and_deduplicate_csv(CSV_PATH)
        self.assertEqual(report.total_rows, 56)
        self.assertEqual(len(report.unique_tracks), 55)
        self.assertEqual(len(report.skipped_duplicates), 1)
        row_num, song_name, track_id = report.skipped_duplicates[0]
        self.assertEqual(row_num, "38")
        self.assertEqual(song_name, "Swami Swayam Prakash")
        self.assertEqual(track_id, "6tbWnRVfyxfwrqRzVImDiQ")

        jay_durge_tracks = [
            t for t in report.unique_tracks if "Jay Jay Durge" in t["song_name"]
        ]
        self.assertEqual(len(jay_durge_tracks), 4)
        self.assertEqual(len({t["spotify_track_id"] for t in jay_durge_tracks}), 4)


class TestPlaywrightAndFallback(unittest.TestCase):
    def test_pathfinder_json_parsing_get_track_and_get_album(self) -> None:
        # 1. getTrack response
        seen, quote = extract_pathfinder_playcount(
            {
                "data": {
                    "trackUnion": {
                        "uri": "spotify:track:4bvo00jLfhaATYjeNJhTA0",
                        "playcount": "24915",
                    }
                }
            },
            "4bvo00jLfhaATYjeNJhTA0",
        )
        self.assertTrue(seen)
        assert quote is not None
        self.assertEqual(quote.stream_count, 24915)
        self.assertFalse(quote.below_threshold)

        # 2. getAlbum response with multiple tracks — must match target track URI
        album_payload = {
            "data": {
                "albumUnion": {
                    "tracksV2": {
                        "items": [
                            {"track": {"uri": "spotify:track:OTHER_ID", "playcount": "99999"}},
                            {
                                "track": {
                                    "uri": "spotify:track:1t7U1g4y238jrKZ8eJURGH",
                                    "playcount": "12450",
                                }
                            },
                        ]
                    }
                }
            }
        }
        seen2, quote2 = extract_pathfinder_playcount(album_payload, "1t7U1g4y238jrKZ8eJURGH")
        self.assertTrue(seen2)
        assert quote2 is not None
        self.assertEqual(quote2.stream_count, 12450)

        # 3. Under 1,000 streams in pathfinder returns stream_count=0, below_threshold=True
        seen3, quote3 = extract_pathfinder_playcount(
            {
                "data": {
                    "trackUnion": {
                        "uri": "spotify:track:0Jnw92aXfnA4S4aniiS3HU",
                        "playcount": "0",
                    }
                }
            },
            "0Jnw92aXfnA4S4aniiS3HU",
        )
        self.assertTrue(seen3)
        assert quote3 is not None
        self.assertEqual(quote3.stream_count, 0)
        self.assertTrue(quote3.below_threshold)

    def test_dom_playcount_text_parser(self) -> None:
        q_ok = parse_dom_playcount_text("18,432")
        assert q_ok is not None
        self.assertEqual(q_ok.stream_count, 18432)
        self.assertFalse(q_ok.below_threshold)

        q_low = parse_dom_playcount_text("< 1,000")
        assert q_low is not None
        self.assertEqual(q_low.stream_count, 0)
        self.assertTrue(q_low.below_threshold)

    def test_playwright_provider_reuses_single_browser_handles_dom_and_below_1k(self) -> None:
        def scenario_router(url: str) -> Dict[str, Any]:
            if "TRACK_GRAPHQL" in url:
                return {
                    "responses": [
                        FakePlaywrightResponse(
                            "https://api-partner.spotify.com/pathfinder/v1/query?operationName=getTrack",
                            200,
                            {
                                "data": {
                                    "trackUnion": {
                                        "uri": "spotify:track:TRACK_GRAPHQL",
                                        "playcount": "41250",
                                    }
                                }
                            },
                        )
                    ]
                }
            if "TRACK_DOM" in url:
                return {
                    "responses": [
                        FakePlaywrightResponse(
                            "https://api-partner.spotify.com/pathfinder/v1/query?operationName=getTrack",
                            200,
                            {"data": {"trackUnion": {"uri": "spotify:track:TRACK_DOM"}}},
                        )
                    ],
                    "dom": {'[data-testid="playcount"]': "7,840"},
                }
            if "TRACK_LOW" in url:
                return {
                    "responses": [
                        FakePlaywrightResponse(
                            "https://api-partner.spotify.com/pathfinder/v1/query?operationName=getTrack",
                            200,
                            {"data": {"trackUnion": {"uri": "spotify:track:TRACK_LOW"}}},
                        )
                    ],
                    "dom": {'[data-testid="entityTitle"]': "Oadh Lagli"},
                }
            return {}

        factory = FakePlaywrightFactory(scenario_router)
        provider = SpotifyPlaywrightProvider(playwright_factory=factory, timeout_ms=80)

        try:
            q1 = provider.fetch_track_streams("TRACK_GRAPHQL")
            q2 = provider.fetch_track_streams("TRACK_DOM")
            q3 = provider.fetch_track_streams("TRACK_LOW")
        finally:
            provider.close()

        self.assertEqual(q1, StreamQuote(41250, False, "spotify_playwright"))
        self.assertEqual(q2, StreamQuote(7840, False, "spotify_playwright"))
        self.assertEqual(q3, StreamQuote(0, True, "spotify_playwright"))

        # Must launch Chromium once and reuse a single BrowserContext across all tracks
        self.assertEqual(factory.chromium.launch.call_count, 1)
        self.assertEqual(factory.browser.new_context.call_count, 1)
        self.assertEqual(factory.context.pages_created, 3)
        self.assertTrue(factory.context.closed)

    def test_decoy_pathfinder_responses_ignored_until_target_track_arrives(self) -> None:
        target_id = "2uOBPEUNJS7NV0fVNcqBv7"

        def decoy_first_router(url: str) -> Dict[str, Any]:
            return {
                # Decoy responses arrive immediately during page.goto:
                # 1) Popular artist track with a different URI and playcount 89591
                # 2) Unrelated trackUnion with a different URI
                # 3) A reference mentioning target_id without playcount
                "responses": [
                    FakePlaywrightResponse(
                        "https://api-partner.spotify.com/pathfinder/v1/query?operationName=queryArtistOverview",
                        200,
                        {
                            "data": {
                                "artistUnion": {
                                    "discography": {
                                        "topTracks": {
                                            "items": [
                                                {
                                                    "track": {
                                                        "uri": "spotify:track:OTHER_POPULAR_TRACK",
                                                        "playcount": "89591",
                                                    }
                                                }
                                            ]
                                        }
                                    }
                                }
                            }
                        },
                    ),
                    FakePlaywrightResponse(
                        "https://api-partner.spotify.com/pathfinder/v1/query?operationName=getTrack",
                        200,
                        {
                            "data": {
                                "trackUnion": {
                                    "uri": "spotify:track:DECOY_TRACK_ID",
                                    "playcount": "89591",
                                }
                            }
                        },
                    ),
                    FakePlaywrightResponse(
                        "https://api-partner.spotify.com/pathfinder/v1/query?operationName=getTrackCredits",
                        200,
                        {"data": {"track": {"uri": f"spotify:track:{target_id}"}}},
                    ),
                ],
                # Real target getTrack arrives asynchronously on first poll:
                "delayed_responses": [
                    FakePlaywrightResponse(
                        "https://api-partner.spotify.com/pathfinder/v1/query?operationName=getTrack",
                        200,
                        {
                            "data": {
                                "trackUnion": {
                                    "uri": f"spotify:track:{target_id}",
                                    "playcount": "401992",
                                }
                            }
                        },
                    )
                ],
                # Track list DOM also contains a decoy playcount that must be ignored
                "dom": {
                    '[data-testid="playcount"]': {"text": "89,591", "in_list": True},
                    '[data-testid="entityTitle"]': "Bhiu Nakos Re",
                },
            }

        factory = FakePlaywrightFactory(decoy_first_router)
        provider = SpotifyPlaywrightProvider(playwright_factory=factory, timeout_ms=400)
        try:
            quote = provider.fetch_track_streams(target_id)
        finally:
            provider.close()

        self.assertEqual(quote, StreamQuote(401992, False, "spotify_playwright"))

    def test_extract_pathfinder_rejects_mismatched_uri_and_ignores_bare_playcount(self) -> None:
        # Payload has playcount without matching target track URI -> must NOT match
        seen, quote = extract_pathfinder_playcount(
            {"data": {"recommendations": {"items": [{"playcount": "89591"}]}}},
            "2uOBPEUNJS7NV0fVNcqBv7",
        )
        self.assertFalse(seen)
        self.assertIsNone(quote)

        # Payload has trackUnion for a DIFFERENT track -> must NOT match
        seen2, quote2 = extract_pathfinder_playcount(
            {
                "data": {
                    "trackUnion": {
                        "uri": "spotify:track:DIFFERENT_TRACK",
                        "playcount": "89591",
                    }
                }
            },
            "2uOBPEUNJS7NV0fVNcqBv7",
        )
        self.assertFalse(seen2)
        self.assertIsNone(quote2)

    def test_playwright_failure_falls_back_to_optional_rapidapi_when_configured(self) -> None:
        def failing_router(url: str) -> Dict[str, Any]:
            return {"raise_goto": "Navigation timeout"}

        pw_provider = SpotifyPlaywrightProvider(
            playwright_factory=FakePlaywrightFactory(failing_router),
            timeout_ms=200,
        )

        # Without RAPIDAPI_KEYS configured, RapidAPI is skipped
        with patch.dict(os.environ, {"RAPIDAPI_KEYS": ""}, clear=False):
            unconfigured_rapid = RapidAPIStreamProvider()
            self.assertFalse(unconfigured_rapid.is_configured())

        # With RAPIDAPI_KEYS configured, failed Playwright falls back and rotates keys on 429
        session = MagicMock()
        session.get.side_effect = [
            FakeResponse(429, text="Rate limit"),
            FakeResponse(200, json_data={"streams": 9821}),
        ]
        rapid_fallback = RapidAPIStreamProvider(
            keys=["key_1", "key_2"],
            endpoint_url="https://rapid.example/track",
            host="rapid.example",
            session=session,
        )

        try:
            quote = fetch_track_with_failover(
                track_id="1t7U1g4y238jrKZ8eJURGH",
                providers=[pw_provider, rapid_fallback],
                max_retries=2,
                sleep_fn=lambda _: None,
            )
        finally:
            pw_provider.close()

        self.assertEqual(quote.provider, "rapidapi_fallback")
        self.assertEqual(quote.stream_count, 9821)
        self.assertEqual(session.get.call_count, 2)

    def test_extract_stream_quote_handles_formats_and_threshold(self) -> None:
        q1 = extract_stream_quote({"data": {"playcount": "18,432"}}, "rapidapi_fallback")
        assert q1 is not None
        self.assertEqual(q1.stream_count, 18432)
        self.assertFalse(q1.below_threshold)

        q2 = extract_stream_quote({"streams": "<1,000"}, "rapidapi_fallback")
        assert q2 is not None
        self.assertEqual(q2.stream_count, 0)
        self.assertTrue(q2.below_threshold)

    def test_per_track_error_isolation_limit_and_delta_calculation(self) -> None:
        class PartialProvider(StreamProvider):
            name = "partial_mock"

            def is_configured(self) -> bool:
                return True

            def fetch_track_streams(self, track_id: str) -> StreamQuote:
                if track_id == "FAIL_ID":
                    raise RuntimeError("Simulated timeout")
                if track_id == "LOW_ID":
                    return StreamQuote(stream_count=0, below_threshold=True, provider=self.name)
                return StreamQuote(stream_count=5250, below_threshold=False, provider=self.name)

        fake_db = FakeSupabaseClient(
            tracks=[
                {"spotify_track_id": "OK_ID", "song_name": "Swaminchi Pratima", "is_active": True},
                {"spotify_track_id": "FAIL_ID", "song_name": "Broken Track", "is_active": True},
                {"spotify_track_id": "LOW_ID", "song_name": "Oadh Lagli", "is_active": True},
                {"spotify_track_id": "EXTRA_ID", "song_name": "Skipped By Limit", "is_active": True},
            ],
            previous_streams=[
                {"spotify_track_id": "OK_ID", "recorded_date": "2026-12-02", "stream_count": 5000}
            ],
        )

        report = run_daily_fetch(
            target_date="2026-12-03",
            dry_run=False,
            limit=3,
            providers=[PartialProvider()],
            client=fake_db,  # type: ignore[arg-type]
            sleep_fn=lambda _: None,
        )
        self.assertEqual(report.total_tracks, 3)
        self.assertEqual(report.succeeded, 2)
        self.assertEqual(report.failed, 1)
        self.assertEqual(len(fake_db.upserted_snapshots), 2)
        self.assertEqual(fake_db.upserted_snapshots[0]["daily_delta"], 250)
        self.assertEqual(fake_db.upserted_snapshots[1]["stream_count"], 0)
        self.assertTrue(fake_db.upserted_snapshots[1]["below_threshold"])
        self.assertEqual(len(fake_db.inserted_logs), 1)
        self.assertEqual(fake_db.inserted_logs[0]["failed"], 1)

    def test_compute_daily_delta_baseline_and_threshold(self) -> None:
        self.assertEqual(compute_daily_delta(14000, None), 0)
        self.assertEqual(compute_daily_delta(0, 500, below_threshold=True), 0)
        self.assertEqual(compute_daily_delta(14320, 14000), 320)

    def test_supabase_client_handles_secret_and_jwt_keys(self) -> None:
        secret_client = SupabaseRestClient("https://example.supabase.co", "sb_secret_abc123")
        self.assertEqual(secret_client.default_headers["apikey"], "sb_secret_abc123")
        self.assertNotIn("Authorization", secret_client.default_headers)

        jwt_client = SupabaseRestClient("https://example.supabase.co", "eyJhbGciOiJIUzI1NiJ9.payload.sig")
        self.assertEqual(jwt_client.default_headers["apikey"], "eyJhbGciOiJIUzI1NiJ9.payload.sig")
        self.assertEqual(
            jwt_client.default_headers["Authorization"],
            "Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig",
        )


class TestSmartRetryAndNotifications(unittest.TestCase):
    def _sample_catalog(self) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        tracks = [
            {"spotify_track_id": "T1", "song_name": "Bhiu Nakos Re", "is_active": True},
            {"spotify_track_id": "T2", "song_name": "Swaminchi Pratima", "is_active": True},
            {"spotify_track_id": "T3", "song_name": "Swami Maun Lahari", "is_active": True},
            {"spotify_track_id": "T4", "song_name": "Kalpvruksh Audumbar", "is_active": True},
            {"spotify_track_id": "T5", "song_name": "Swami Ki Tasveer", "is_active": True},
        ]
        prev = [
            {"spotify_track_id": "T1", "recorded_date": "2026-12-02", "stream_count": 399500},
            {"spotify_track_id": "T2", "recorded_date": "2026-12-02", "stream_count": 118000},
            {"spotify_track_id": "T3", "recorded_date": "2026-12-02", "stream_count": 111000},
            {"spotify_track_id": "T4", "recorded_date": "2026-12-02", "stream_count": 97600},
            {"spotify_track_id": "T5", "recorded_date": "2026-12-02", "stream_count": 50000},
        ]
        return tracks, prev

    def test_smart_retry_skips_early_if_already_updated_unless_forced(self) -> None:
        tracks, prev = self._sample_catalog()
        fake_db = FakeSupabaseClient(
            tracks=tracks,
            previous_streams=prev,
            todays_logs=[{"run_date": "2026-12-03", "sync_status": "updated"}],
        )
        calls: List[str] = []

        class CountingProvider(StreamProvider):
            name = "counting_mock"

            def is_configured(self) -> bool:
                return True

            def fetch_track_streams(self, track_id: str) -> StreamQuote:
                calls.append(track_id)
                return StreamQuote(400000, False, self.name)

        report = run_daily_fetch(
            target_date="2026-12-03",
            smart_retry=True,
            force=False,
            providers=[CountingProvider()],
            client=fake_db,  # type: ignore[arg-type]
            sleep_fn=lambda _: None,
        )
        self.assertEqual(report.sync_status, "skipped")
        self.assertEqual(calls, [])

        # --force overrides skip check
        forced_report = run_daily_fetch(
            target_date="2026-12-03",
            smart_retry=True,
            force=True,
            providers=[CountingProvider()],
            client=fake_db,  # type: ignore[arg-type]
            sleep_fn=lambda _: None,
            notifier=lambda _: {},
        )
        self.assertEqual(forced_report.sync_status, "updated")
        self.assertEqual(len(calls), 5)

    def test_smart_retry_canary_stale_aborts_after_top_3_and_respects_notify_window(self) -> None:
        tracks, prev = self._sample_catalog()
        fake_db = FakeSupabaseClient(tracks=tracks, previous_streams=prev)
        fetched_ids: List[str] = []
        sent_messages: List[str] = []

        class UnchangedCanaryProvider(StreamProvider):
            name = "stale_mock"

            def is_configured(self) -> bool:
                return True

            def fetch_track_streams(self, track_id: str) -> StreamQuote:
                fetched_ids.append(track_id)
                prev_val = next(p["stream_count"] for p in prev if p["spotify_track_id"] == track_id)
                return StreamQuote(prev_val, False, self.name)

        # Attempt #1 at 6:00 AM IST -> probes top 3 (T1, T2, T3), skips T4/T5, logs stale, notifies once
        ist_6am = datetime(2026, 12, 3, 6, 0, tzinfo=ZoneInfo("Asia/Kolkata"))
        report = run_daily_fetch(
            target_date="2026-12-03",
            smart_retry=True,
            providers=[UnchangedCanaryProvider()],
            client=fake_db,  # type: ignore[arg-type]
            sleep_fn=lambda _: None,
            now_local=ist_6am,
            notifier=lambda msg: sent_messages.append(msg) or {"ntfy": True},
        )
        self.assertEqual(report.sync_status, "stale")
        self.assertEqual(fetched_ids, ["T1", "T2", "T3"])
        self.assertEqual(len(fake_db.upserted_snapshots), 0)
        self.assertEqual(fake_db.inserted_logs[0]["sync_status"], "stale")
        self.assertEqual(fake_db.inserted_logs[0]["attempt_number"], 1)
        self.assertEqual(len(sent_messages), 1)
        self.assertIn("auto-retry", sent_messages[0])

        # Midday stale attempt (12:13 PM IST, attempt #6) should NOT spam phone notification
        self.assertFalse(should_notify_stale(attempt_number=6, now_local_hour=12, is_first_stale_today=False))
        # Final 9:13 PM IST stale attempt SHOULD notify
        self.assertTrue(should_notify_stale(attempt_number=9, now_local_hour=21, is_first_stale_today=False))

    def test_check_today_updated_fast_precheck(self) -> None:
        fresh_db = FakeSupabaseClient(
            tracks=[],
            todays_logs=[{"run_date": "2026-12-06", "sync_status": "updated"}],
        )
        run_date, is_updated = check_today_updated(target_date="2026-12-06", client=fresh_db)  # type: ignore[arg-type]
        self.assertEqual(run_date, "2026-12-06")
        self.assertTrue(is_updated)

        stale_db = FakeSupabaseClient(
            tracks=[],
            todays_logs=[{"run_date": "2026-12-06", "sync_status": "stale"}],
        )
        _, is_updated_stale = check_today_updated(target_date="2026-12-06", client=stale_db)  # type: ignore[arg-type]
        self.assertFalse(is_updated_stale)

    def test_smart_retry_canary_increase_fetches_rest_and_detects_100k_milestones(self) -> None:
        tracks, prev = self._sample_catalog()
        fake_db = FakeSupabaseClient(tracks=tracks, previous_streams=prev)
        fetched_ids: List[str] = []
        sent_messages: List[str] = []

        updated_counts = {
            "T1": 401200,  # Crossed 400K! (prev 399,500)
            "T2": 118450,  # +450
            "T3": 111300,  # +300
            "T4": 98200,   # Approaching 100K (1,800 remaining <= 2,500)!
            "T5": 50250,   # +250
        }

        class FreshProvider(StreamProvider):
            name = "fresh_mock"

            def is_configured(self) -> bool:
                return True

            def fetch_track_streams(self, track_id: str) -> StreamQuote:
                fetched_ids.append(track_id)
                return StreamQuote(updated_counts[track_id], False, self.name)

        report = run_daily_fetch(
            target_date="2026-12-03",
            smart_retry=True,
            providers=[FreshProvider()],
            client=fake_db,  # type: ignore[arg-type]
            sleep_fn=lambda _: None,
            notifier=lambda msg: sent_messages.append(msg) or {"telegram": True},
        )
        self.assertEqual(report.sync_status, "updated")
        self.assertEqual(report.succeeded, 5)
        # Canary tracks must NOT be scraped twice
        self.assertEqual(len(fetched_ids), 5)
        self.assertEqual(len(fake_db.upserted_snapshots), 5)
        self.assertEqual(len(sent_messages), 1)
        self.assertIn("400K", sent_messages[0])
        self.assertIn("Kalpvruksh Audumbar", sent_messages[0])
        self.assertIn("Top 3 Daily Gainers", sent_messages[0])

    def test_notify_formatting_and_optional_channel_dispatch(self) -> None:
        snapshots = [
            {"spotify_track_id": "A", "stream_count": 200350, "daily_delta": 1200, "below_threshold": False},
            {"spotify_track_id": "B", "stream_count": 98900, "daily_delta": 650, "below_threshold": False},
        ]
        prev_map = {"A": 199150, "B": 98250}
        names = {"A": "Swami Song A", "B": "Swami Song B"}

        hits = detect_major_milestone_hits(snapshots, prev_map, names)
        self.assertEqual(hits, [("Swami Song A", 200_000, 200350)])

        approaching = detect_approaching_major_milestones(snapshots, names, max_remaining=2500)
        self.assertEqual(approaching, [("Swami Song B", 100_000, 98900, 1100)])

        msg = format_updated_message("2026-12-03", 1850, [("Swami Song A", 1200), ("Swami Song B", 650)], hits, approaching)
        self.assertIn("Swami Song A hit 200K", msg)
        self.assertIn("1,100 left to 100K", msg)

        stale_msg = format_stale_message("2026-12-03", attempt_number=9, is_final=True)
        self.assertIn("final 9:13 PM IST", stale_msg)

        session = MagicMock()
        session.post.return_value = FakeResponse(200)
        cfg = NotificationConfig(
            telegram_bot_token="bot123",
            telegram_chat_id="chat456",
            ntfy_topic_url="https://ntfy.sh/test-topic",
        )
        res = dispatch_notification(msg, config=cfg, session=session)
        self.assertEqual(res, {"telegram": True, "ntfy": True})
        self.assertNotIn("callmebot", res)

    def test_partial_morning_canary_rollover_waits_and_recheck_catches_lagged_track(self) -> None:
        tracks, prev = self._sample_catalog()
        fake_db = FakeSupabaseClient(tracks=tracks, previous_streams=prev)

        # Case 1: At 03:18 AM IST, only T1 moved (+200) while T2 and T3 remain 0 -> must wait as stale!
        class PartialMorningProvider(StreamProvider):
            name = "partial_morning"

            def is_configured(self) -> bool:
                return True

            def fetch_track_streams(self, track_id: str) -> StreamQuote:
                if track_id == "T1":
                    return StreamQuote(399700, False, self.name)
                prev_val = next(p["stream_count"] for p in prev if p["spotify_track_id"] == track_id)
                return StreamQuote(prev_val, False, self.name)

        ist_3am = datetime(2026, 12, 30, 3, 18, tzinfo=ZoneInfo("Asia/Kolkata"))
        partial_report = run_daily_fetch(
            target_date="2026-12-30",
            smart_retry=True,
            providers=[PartialMorningProvider()],
            client=fake_db,  # type: ignore[arg-type]
            sleep_fn=lambda _: None,
            now_local=ist_3am,
            notifier=lambda _: {},
        )
        self.assertEqual(partial_report.sync_status, "stale")
        self.assertEqual(len(fake_db.upserted_snapshots), 0)

        # Case 2: All 3 canary tracks moved, but T4 (97,600) lagged on 1st pass then updated on end-of-run recheck
        class LaggedTrackProvider(StreamProvider):
            name = "lagged_mock"

            def __init__(self) -> None:
                self.t4_calls = 0

            def is_configured(self) -> bool:
                return True

            def fetch_track_streams(self, track_id: str) -> StreamQuote:
                if track_id == "T4":
                    self.t4_calls += 1
                    # 1st pass: stale prev (97600); 2nd pass (end-of-run recheck): updated (98120)
                    return StreamQuote(97600 if self.t4_calls == 1 else 98120, False, self.name)
                prev_val = next(p["stream_count"] for p in prev if p["spotify_track_id"] == track_id)
                return StreamQuote(prev_val + 250, False, self.name)

        fresh_db = FakeSupabaseClient(tracks=tracks, previous_streams=prev)
        lagged_prov = LaggedTrackProvider()
        updated_report = run_daily_fetch(
            target_date="2026-12-30",
            smart_retry=True,
            providers=[lagged_prov],
            client=fresh_db,  # type: ignore[arg-type]
            sleep_fn=lambda _: None,
            now_local=datetime(2026, 12, 30, 5, 36, tzinfo=ZoneInfo("Asia/Kolkata")),
            notifier=lambda _: {},
        )
        self.assertEqual(updated_report.sync_status, "updated")
        self.assertEqual(lagged_prov.t4_calls, 2)
        t4_snap = next(s for s in fresh_db.upserted_snapshots if s["spotify_track_id"] == "T4")
        self.assertEqual(t4_snap["stream_count"], 98120)
        self.assertEqual(t4_snap["daily_delta"], 520)

    def test_failed_run_dispatches_failure_alert_and_afternoon_majority_canary(self) -> None:
        tracks, prev = self._sample_catalog()
        fake_db = FakeSupabaseClient(tracks=tracks, previous_streams=prev)
        sent: List[str] = []

        class FailingProvider(StreamProvider):
            name = "broken_provider"

            def is_configured(self) -> bool:
                return True

            def fetch_track_streams(self, track_id: str) -> StreamQuote:
                raise RuntimeError("Spotify blocked test request")

        report = run_daily_fetch(
            target_date="2026-12-30",
            smart_retry=False,
            providers=[FailingProvider()],
            client=fake_db,  # type: ignore[arg-type]
            sleep_fn=lambda _: None,
            notifier=lambda msg: sent.append(msg) or {"telegram": True},
        )
        self.assertEqual(report.sync_status, "failed")
        self.assertEqual(len(sent), 1)
        self.assertIn("FAILED", sent[0])
        self.assertIn("0/5 tracks succeeded", sent[0])

        # Afternoon (13:35 IST): only 1/3 canary updated -> waits as stale; 2/3 -> proceeds
        class AfternoonOneOfThreeProvider(StreamProvider):
            name = "one_of_three"

            def is_configured(self) -> bool:
                return True

            def fetch_track_streams(self, track_id: str) -> StreamQuote:
                prev_val = next(p["stream_count"] for p in prev if p["spotify_track_id"] == track_id)
                return StreamQuote(prev_val + (300 if track_id == "T1" else 0), False, self.name)

        afternoon_db = FakeSupabaseClient(tracks=tracks, previous_streams=prev)
        stale_1pm = run_daily_fetch(
            target_date="2026-12-30",
            smart_retry=True,
            providers=[AfternoonOneOfThreeProvider()],
            client=afternoon_db,  # type: ignore[arg-type]
            sleep_fn=lambda _: None,
            now_local=datetime(2026, 12, 30, 13, 35, tzinfo=ZoneInfo("Asia/Kolkata")),
            notifier=lambda _: {},
        )
        self.assertEqual(stale_1pm.sync_status, "stale")

    def test_weekly_digest_and_language_inference_and_pagination_tiebreaker(self) -> None:
        tracks = [
            {"spotify_track_id": "A", "song_name": "Swami A", "artist": "गुरू प्रसाद", "is_active": True},
            {"spotify_track_id": "B", "song_name": "Swami B", "artist": "Swami Maun Lahari", "is_active": True},
        ]
        daily = [
            {"spotify_track_id": "A", "recorded_date": "2026-12-20", "daily_delta": 100},
            {"spotify_track_id": "A", "recorded_date": "2026-12-29", "daily_delta": 500},
            {"spotify_track_id": "B", "recorded_date": "2026-12-18", "daily_delta": 200},
            {"spotify_track_id": "B", "recorded_date": "2026-12-29", "daily_delta": 50},
        ]
        digest = compute_weekly_digest(tracks, daily, "2026-12-30")
        self.assertEqual(digest["total_gain_7d"], 550)
        self.assertEqual(digest["prior_gain_7d"], 300)
        self.assertEqual(digest["artist_shares"][0][0], "Guru Prasad")
        msg = format_weekly_digest_message(digest)
        self.assertIn("Weekly Spotify Digest", msg)
        self.assertIn("Guru Prasad: +500", msg)
        self.assertIn("Swami B", msg)

        self.assertEqual(infer_track_language("Jay Jay Durge (Gujarati)"), "gu")
        self.assertEqual(infer_track_language("Ananya Bhakt (Hindi)"), "hi")
        self.assertEqual(infer_track_language("स्वामी मौन लहरी"), "mr")

        # Verify SupabaseRestClient appends tiebreaker id on daily_streams pagination
        session = MagicMock()
        session.get.return_value = FakeResponse(200, json_data=[])
        client = SupabaseRestClient("https://example.supabase.co", "sb_secret_123", session=session)
        client.select("daily_streams", order="recorded_date.desc")
        called_params = session.get.call_args.kwargs["params"]
        self.assertEqual(called_params["order"], "recorded_date.desc,id.desc")


class TestArtistAutoDiscovery(unittest.TestCase):
    def test_parse_artist_discography_and_album_tracks(self) -> None:
        artist_payloads = [
            {
                "data": {
                    "artistUnion": {
                        "discography": {
                            "all": {
                                "totalCount": 2,
                                "items": [
                                    {
                                        "releases": {
                                            "items": [
                                                {
                                                    "uri": "spotify:album:ALB_NEW",
                                                    "name": "Swami Krupa",
                                                    "type": "SINGLE",
                                                    "date": {"isoString": "2026-12-22T00:00:00Z"},
                                                    "tracks": {"totalCount": 1},
                                                },
                                                {
                                                    "uri": "spotify:album:ALB_OLD",
                                                    "name": "Swamina Naman",
                                                    "type": "SINGLE",
                                                    "date": {"isoString": "2026-12-18T00:00:00Z"},
                                                    "tracks": {"totalCount": 1},
                                                },
                                            ]
                                        }
                                    }
                                ],
                            }
                        }
                    }
                }
            }
        ]
        releases, total = parse_artist_discography_releases(artist_payloads)
        self.assertEqual(total, 2)
        self.assertEqual(len(releases), 2)
        self.assertEqual(releases[0].album_id, "ALB_NEW")
        self.assertEqual(releases[0].album_date, "2026-12-22")

        album_payloads = [
            {
                "data": {
                    "albumUnion": {
                        "uri": "spotify:album:ALB_NEW",
                        "name": "Swami Krupa",
                        "date": {"isoString": "2026-12-22T00:00:00Z"},
                        "tracksV2": {
                            "items": [
                                {
                                    "track": {
                                        "uri": "spotify:track:TRK_NEW_1",
                                        "name": "Swami Krupa",
                                        "duration": {"totalMilliseconds": 245000},
                                        "artists": {
                                            "items": [
                                                {"profile": {"name": "Guru Prasad"}},
                                                {"profile": {"name": "Swami Maun Lahari"}},
                                            ]
                                        },
                                    }
                                }
                            ]
                        },
                    }
                }
            }
        ]
        tracks = parse_album_tracks_payload(album_payloads, expected_album_id="ALB_NEW")
        self.assertEqual(len(tracks), 1)
        self.assertEqual(tracks[0]["spotify_track_id"], "TRK_NEW_1")
        self.assertEqual(tracks[0]["artist"], "Guru Prasad,Swami Maun Lahari")
        self.assertEqual(tracks[0]["duration"], "04:05")
        self.assertEqual(tracks[0]["album_date"], "2026-12-22")

    def test_select_candidates_skips_synced_localized_dates_and_catches_new(self) -> None:
        existing_db = [
            {
                "spotify_track_id": "EXISTING_1",
                "song_name": "स्वामींना नमन",
                "album": "स्वामींना नमन",
                "album_date": "2026-12-18",
                "is_active": True,
            }
        ]
        releases = [
            # Localized in DB, count 1 == 1 -> must NOT inspect!
            DiscoveredRelease("ALB_18", "Swamina Naman", "2026-12-18", "SINGLE", 1),
            # Too old (>30d) -> ignored
            DiscoveredRelease("ALB_OLD", "Old Track", "2026-10-01", "SINGLE", 1),
            # Brand-new release -> inspected!
            DiscoveredRelease("ALB_22", "Nava Abhang", "2026-12-22", "SINGLE", 1),
        ]
        candidates = select_candidate_releases_to_inspect(
            releases=releases,
            existing_tracks=existing_db,
            reference_date="2026-12-22",
            lookback_days=30,
        )
        self.assertEqual([c.album_id for c in candidates], ["ALB_22"])

    def test_discovery_end_to_end_adds_and_scrapes_in_same_run(self) -> None:
        existing = [
            {
                "spotify_track_id": "T1",
                "song_name": "Existing Hit",
                "album": "Existing Hit",
                "album_date": "2026-12-18",
                "is_active": True,
            }
        ]
        prev = [{"spotify_track_id": "T1", "stream_count": 50000}]
        fake_db = FakeSupabaseClient(tracks=list(existing), previous_streams=prev)

        class DiscoveryAndStreamProvider(StreamProvider):
            name = "discovery_mock"

            def __init__(self) -> None:
                self.inspected_albums: List[str] = []

            def is_configured(self) -> bool:
                return True

            def fetch_artist_releases(self, artist_id: str) -> List[DiscoveredRelease]:
                if artist_id == "ART_BROKEN":
                    raise RuntimeError("Transient artist timeout")
                return [
                    DiscoveredRelease("ALB_EX", "Existing Hit", "2026-12-18", "SINGLE", 1),
                    DiscoveredRelease("ALB_NEW_1", "New Upload Song", "2026-12-18", "SINGLE", 1),
                    DiscoveredRelease("ALB_NEW_2", "Brand New Single", "2026-12-22", "SINGLE", 1),
                ]

            def fetch_album_tracks(self, album_id: str) -> List[Dict[str, Any]]:
                self.inspected_albums.append(album_id)
                if album_id == "ALB_NEW_1":
                    return [
                        {
                            "spotify_track_id": "T_NEW_1",
                            "song_name": "New Upload Song",
                            "artist": "Guru Prasad",
                            "album": "New Upload Song",
                            "album_date": "2026-12-18",
                            "duration": "04:12",
                            "isrc": None,
                            "initial_popularity": None,
                            "is_active": True,
                        }
                    ]
                if album_id == "ALB_NEW_2":
                    return [
                        {
                            "spotify_track_id": "T_NEW_2",
                            "song_name": "Brand New Single",
                            "artist": "Guru Prasad",
                            "album": "Brand New Single",
                            "album_date": "2026-12-22",
                            "duration": "03:50",
                            "isrc": None,
                            "initial_popularity": None,
                            "is_active": True,
                        }
                    ]
                return []

            def fetch_track_streams(self, track_id: str) -> StreamQuote:
                if track_id == "T1":
                    return StreamQuote(stream_count=50250, below_threshold=False, provider=self.name)
                return StreamQuote(stream_count=0, below_threshold=True, provider=self.name)

        provider_inst = DiscoveryAndStreamProvider()
        with patch.dict(os.environ, {"SPOTIFY_MONITORED_ARTIST_IDS": "ART_BROKEN,ART_OK"}):
            report = run_daily_fetch(
                target_date="2026-12-22",
                smart_retry=True,
                providers=[provider_inst],
                client=fake_db,  # type: ignore[arg-type]
                sleep_fn=lambda _: None,
                notifier=lambda _: {},
            )

        self.assertEqual(report.sync_status, "updated")
        self.assertEqual(report.total_tracks, 3)
        self.assertEqual(report.succeeded, 3)
        # ALB_EX on 2026-12-18 must be skipped once missing quota (1) on 2026-12-18 is filled
        self.assertEqual(sorted(provider_inst.inspected_albums), ["ALB_NEW_1", "ALB_NEW_2"])
        self.assertEqual([t["spotify_track_id"] for t in fake_db.upserted_tracks], ["T_NEW_2", "T_NEW_1"])
        snap_ids = [s["spotify_track_id"] for s in fake_db.upserted_snapshots]
        self.assertEqual(snap_ids, ["T1", "T_NEW_2", "T_NEW_1"])
        self.assertTrue(fake_db.upserted_snapshots[1]["below_threshold"])


if __name__ == "__main__":
    unittest.main()
