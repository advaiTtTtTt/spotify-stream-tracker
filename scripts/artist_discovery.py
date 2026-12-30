"""Automatic Spotify artist discography release discovery.

Inspects Spotify Web Player Pathfinder `artistUnion` (`discography.all`) and
`albumUnion` (`getAlbum`) responses captured via Playwright so newly uploaded
tracks by monitored artists are automatically added to Supabase `tracks` and
scraped in the same daily run.
"""

from __future__ import annotations

import logging
import os
import re
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Dict, Iterable, List, Optional, Protocol, Sequence, Set, Tuple

logger = logging.getLogger("artist_discovery")

# Default Spotify artist IDs monitored daily (override with SPOTIFY_MONITORED_ARTIST_IDS)
DEFAULT_MONITORED_ARTIST_IDS: Tuple[str, ...] = (
    "6Q2GHQNUQNu0r6EWBEHkQb",  # Guru Prasad
    "5s2OMO4l8PF9Mci3SJvJZB",  # Swami Maun Lahari
    "6HKyRnR7b3Ra19KCHcjmC2",  # Jagdish Bhalerao
    "5Bm9QTocCO702Tj9LvixCO",  # Swami Aman Saar
)

DEFAULT_DISCOVERY_LOOKBACK_DAYS = 30


@dataclass(frozen=True)
class DiscoveredRelease:
    """Normalized release summary extracted from Spotify artist discography JSON."""

    album_id: str
    name: str
    album_date: Optional[str]
    release_type: Optional[str]
    track_count: int = 1


class ArtistDiscoveryProvider(Protocol):
    """Protocol implemented by Playwright providers supporting release discovery."""

    def fetch_artist_releases(self, artist_id: str) -> List[DiscoveredRelease]:
        ...

    def fetch_album_tracks(self, album_id: str) -> List[Dict[str, Any]]:
        ...


def is_discovery_enabled() -> bool:
    """Return True unless SPOTIFY_DISCOVERY_ENABLED explicitly disables discovery."""
    raw = os.getenv("SPOTIFY_DISCOVERY_ENABLED", "true").strip().lower()
    return raw not in ("false", "0", "no", "off")


def get_monitored_artist_ids(explicit_ids: Optional[Sequence[str]] = None) -> List[str]:
    """Return configured Spotify artist IDs to monitor for new releases."""
    if not is_discovery_enabled():
        return []
    if explicit_ids is not None:
        return [aid.strip() for aid in explicit_ids if aid and aid.strip()]

    raw_env = os.getenv("SPOTIFY_MONITORED_ARTIST_IDS", "").strip()
    if raw_env:
        if raw_env.lower() in ("none", "off", "false"):
            return []
        return [part.strip() for part in raw_env.split(",") if part.strip()]

    return list(DEFAULT_MONITORED_ARTIST_IDS)


def _normalize_release_date(date_obj: Any) -> Optional[str]:
    """Normalize Spotify Pathfinder date payloads into ISO YYYY-MM-DD."""
    if not isinstance(date_obj, dict):
        return None
    iso_raw = str(date_obj.get("isoString") or "").strip()
    if iso_raw:
        match = re.match(r"^(\d{4}-\d{2}-\d{2})", iso_raw)
        if match:
            return match.group(1)
        match_ym = re.match(r"^(\d{4}-\d{2})", iso_raw)
        if match_ym:
            return f"{match_ym.group(1)}-01"
    year = date_obj.get("year")
    if isinstance(year, int) and 1900 <= year <= 2100:
        month = int(date_obj.get("month") or 1)
        day = int(date_obj.get("day") or 1)
        return f"{year:04d}-{month:02d}-{day:02d}"
    return None


def _format_duration_ms(total_ms: Any) -> Optional[str]:
    """Format duration in milliseconds as zero-padded MM:SS."""
    if total_ms is None or isinstance(total_ms, bool):
        return None
    try:
        ms_val = int(total_ms)
    except (TypeError, ValueError):
        return None
    if ms_val <= 0:
        return None
    total_sec = round(ms_val / 1000)
    minutes, seconds = divmod(total_sec, 60)
    return f"{minutes:02d}:{seconds:02d}"


def _extract_id_from_uri(uri: Any, expected_prefix: str) -> Optional[str]:
    raw = str(uri or "").strip()
    if raw.startswith(expected_prefix):
        tail = raw[len(expected_prefix) :]
        return tail or None
    return None


def parse_artist_discography_releases(
    payloads: Sequence[Dict[str, Any]],
) -> Tuple[List[DiscoveredRelease], Optional[int]]:
    """Extract unique releases and optional totalCount from artistUnion responses."""
    seen: Dict[str, DiscoveredRelease] = {}
    reported_total: Optional[int] = None

    for payload in payloads:
        if not isinstance(payload, dict):
            continue
        data = payload.get("data")
        if not isinstance(data, dict):
            continue
        artist_union = data.get("artistUnion")
        if not isinstance(artist_union, dict):
            continue
        discography = artist_union.get("discography")
        if not isinstance(discography, dict):
            continue

        all_section = discography.get("all")
        if isinstance(all_section, dict) and all_section.get("totalCount") is not None:
            try:
                reported_total = int(all_section["totalCount"])
            except (TypeError, ValueError):
                pass

        for section_key in ("all", "singles", "albums", "compilations"):
            section = discography.get(section_key)
            if not isinstance(section, dict):
                continue
            for entry in section.get("items") or []:
                if not isinstance(entry, dict):
                    continue
                rel_items = ((entry.get("releases") or {}).get("items")) or []
                for rel in rel_items:
                    if not isinstance(rel, dict):
                        continue
                    album_id = _extract_id_from_uri(rel.get("uri"), "spotify:album:") or (
                        str(rel.get("id") or "").strip() or None
                    )
                    name = str(rel.get("name") or "").strip()
                    if not album_id or not name:
                        continue
                    raw_total = ((rel.get("tracks") or {}).get("totalCount"))
                    try:
                        track_count = max(1, int(raw_total)) if raw_total is not None else 1
                    except (TypeError, ValueError):
                        track_count = 1
                    candidate = DiscoveredRelease(
                        album_id=album_id,
                        name=name,
                        album_date=_normalize_release_date(rel.get("date")),
                        release_type=(str(rel.get("type") or "").strip() or None),
                        track_count=track_count,
                    )
                    existing = seen.get(album_id)
                    if existing is None or (existing.album_date is None and candidate.album_date is not None):
                        seen[album_id] = candidate

    releases = list(seen.values())
    releases.sort(key=lambda r: (r.album_date or "", r.name), reverse=True)
    return releases, reported_total


def infer_track_language(song_name: str, album_name: Optional[str] = None) -> str:
    """Infer compact ISO-like language tag ('mr', 'hi', 'gu', 'bn', 'en') for a track."""
    combined = f"{song_name} {album_name or ''}".lower()
    if "(gujarati)" in combined or "(गुजराती)" in combined or re.search(r"[\u0A80-\u0AFF]", combined):
        return "gu"
    if "(bengali)" in combined or "(bangla)" in combined or re.search(r"[\u0980-\u09FF]", combined):
        return "bn"
    if "(marathi)" in combined or "(मराठी)" in combined:
        return "mr"
    if "(hindi)" in combined or "(हिंदी)" in combined:
        return "hi"
    if re.search(r"[\u0900-\u097F]", combined):
        return "mr"
    return "en"


def parse_album_tracks_payload(
    payloads: Sequence[Dict[str, Any]],
    expected_album_id: str,
) -> List[Dict[str, Any]]:
    """Extract normalized `tracks` table rows from Spotify `albumUnion` Pathfinder JSON."""
    tracks_by_id: Dict[str, Dict[str, Any]] = {}

    for payload in payloads:
        if not isinstance(payload, dict):
            continue
        data = payload.get("data")
        if not isinstance(data, dict):
            continue
        album_union = data.get("albumUnion")
        if not isinstance(album_union, dict):
            continue

        album_uri = str(album_union.get("uri") or "")
        if album_uri and album_uri != f"spotify:album:{expected_album_id}":
            continue

        album_name = str(album_union.get("name") or "").strip() or None
        album_date = _normalize_release_date(album_union.get("date"))
        album_artist_names = [
            str(((a.get("profile") or {}).get("name")) or a.get("name") or "").strip()
            for a in ((album_union.get("artists") or {}).get("items") or [])
            if isinstance(a, dict)
        ]
        album_artist_names = [n for n in album_artist_names if n]

        tracks_container = album_union.get("tracksV2") or album_union.get("tracks") or {}
        for item in tracks_container.get("items") or []:
            if not isinstance(item, dict):
                continue
            track_node = item.get("track") if isinstance(item.get("track"), dict) else item
            track_id = _extract_id_from_uri(track_node.get("uri"), "spotify:track:") or (
                str(track_node.get("id") or "").strip() or None
            )
            song_name = str(track_node.get("name") or "").strip()
            if not track_id or not song_name:
                continue

            artist_names = [
                str(((a.get("profile") or {}).get("name")) or a.get("name") or "").strip()
                for a in ((track_node.get("artists") or {}).get("items") or [])
                if isinstance(a, dict)
            ]
            artist_names = [n for n in artist_names if n] or album_artist_names
            duration_ms = ((track_node.get("duration") or track_node.get("trackDuration") or {}).get("totalMilliseconds"))

            tracks_by_id[track_id] = {
                "spotify_track_id": track_id,
                "song_name": song_name,
                "language": infer_track_language(song_name, album_name),
                "artist": ",".join(artist_names) or "Unknown Artist",
                "album": album_name or song_name,
                "album_date": album_date,
                "duration": _format_duration_ms(duration_ms),
                "isrc": None,
                "initial_popularity": None,
                "is_active": True,
            }

    return list(tracks_by_id.values())


def select_candidate_releases_to_inspect(
    releases: Sequence[DiscoveredRelease],
    existing_tracks: Sequence[Dict[str, Any]],
    reference_date: str,
    lookback_days: int = DEFAULT_DISCOVERY_LOOKBACK_DAYS,
) -> List[DiscoveredRelease]:
    """Identify recent releases likely to contain tracks missing from Supabase.

    Compares unique Spotify release track counts per date against Supabase track
    counts per `album_date`, so already-synced days require zero extra album page
    requests even when DB rows store Marathi localized album titles.
    """
    ref_dt = date.fromisoformat(reference_date)
    cutoff_iso = (ref_dt - timedelta(days=max(1, lookback_days))).isoformat()

    db_counts_by_date: Dict[str, int] = {}
    db_albums_lower: Set[str] = set()
    for row in existing_tracks:
        adate = str(row.get("album_date") or "").strip()[:10]
        if adate:
            db_counts_by_date[adate] = db_counts_by_date.get(adate, 0) + 1
        album_name = str(row.get("album") or "").strip().lower()
        if album_name:
            db_albums_lower.add(album_name)

    recent_by_id: Dict[str, DiscoveredRelease] = {}
    for rel in releases:
        if not rel.album_date or rel.album_date < cutoff_iso:
            continue
        if rel.album_id not in recent_by_id:
            recent_by_id[rel.album_id] = rel

    by_date: Dict[str, List[DiscoveredRelease]] = {}
    for rel in recent_by_id.values():
        assert rel.album_date is not None
        by_date.setdefault(rel.album_date, []).append(rel)

    candidates: List[DiscoveredRelease] = []
    for rel_date in sorted(by_date.keys(), reverse=True):
        day_releases = by_date[rel_date]
        spotify_day_track_count = sum(max(1, r.track_count) for r in day_releases)
        db_day_track_count = db_counts_by_date.get(rel_date, 0)
        if spotify_day_track_count <= db_day_track_count:
            continue

        # Order unmatched album names first so extra single-day releases resolve quickly
        unmatched = [r for r in day_releases if r.name.strip().lower() not in db_albums_lower]
        matched = [r for r in day_releases if r.name.strip().lower() in db_albums_lower]
        candidates.extend(unmatched)
        candidates.extend(matched)

    return candidates


def discover_new_releases(
    provider: ArtistDiscoveryProvider,
    existing_tracks: Sequence[Dict[str, Any]],
    reference_date: str,
    artist_ids: Optional[Sequence[str]] = None,
    lookback_days: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Query monitored artist discographies and return newly discovered track rows."""
    monitored = get_monitored_artist_ids(artist_ids)
    if not monitored:
        return []

    effective_lookback = (
        lookback_days
        if lookback_days is not None
        else int(os.getenv("SPOTIFY_DISCOVERY_LOOKBACK_DAYS", str(DEFAULT_DISCOVERY_LOOKBACK_DAYS)))
    )

    all_releases: List[DiscoveredRelease] = []
    for artist_id in monitored:
        try:
            releases = provider.fetch_artist_releases(artist_id)
            logger.info(
                "Artist discovery checked %s: found %d releases in discography.",
                artist_id,
                len(releases),
            )
            all_releases.extend(releases)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Artist discovery failed for %s (continuing): %s", artist_id, exc)

    if not all_releases:
        return []

    candidates = select_candidate_releases_to_inspect(
        releases=all_releases,
        existing_tracks=existing_tracks,
        reference_date=reference_date,
        lookback_days=effective_lookback,
    )
    if not candidates:
        logger.info("Artist discovery: catalog is up to date across monitored artists.")
        return []

    known_track_ids = {
        str(t.get("spotify_track_id") or "").strip()
        for t in existing_tracks
        if t.get("spotify_track_id")
    }
    db_counts_by_date: Dict[str, int] = {}
    for row in existing_tracks:
        adate = str(row.get("album_date") or "").strip()[:10]
        if adate:
            db_counts_by_date[adate] = db_counts_by_date.get(adate, 0) + 1

    unique_recent_by_id = {rel.album_id: rel for rel in all_releases if rel.album_date}
    spotify_counts_by_date: Dict[str, int] = {}
    for rel in unique_recent_by_id.values():
        assert rel.album_date is not None
        spotify_counts_by_date[rel.album_date] = (
            spotify_counts_by_date.get(rel.album_date, 0) + max(1, rel.track_count)
        )
    remaining_missing: Dict[str, int] = {
        d: count - db_counts_by_date.get(d, 0)
        for d, count in spotify_counts_by_date.items()
    }

    discovered_tracks: List[Dict[str, Any]] = []
    seen_new_ids: Set[str] = set()

    for rel in candidates:
        if rel.album_date and remaining_missing.get(rel.album_date, 1) <= 0:
            continue

        try:
            album_tracks = provider.fetch_album_tracks(rel.album_id)
        except Exception as exc:  # noqa: BLE001
            logger.warning(
                "Failed reading album %s (%s) during discovery: %s",
                rel.name,
                rel.album_id,
                exc,
            )
            continue

        for row in album_tracks:
            tid = row["spotify_track_id"]
            if tid in known_track_ids or tid in seen_new_ids:
                continue
            seen_new_ids.add(tid)
            discovered_tracks.append(row)
            row_date = row.get("album_date") or rel.album_date
            if row_date and row_date in remaining_missing:
                remaining_missing[row_date] -= 1

    return discovered_tracks
