"""Optional zero-cost phone notifications for daily Spotify stream updates.

Supports three card-free channels via environment variables (silently skips any
unconfigured channel):
  1. CallMeBot WhatsApp: CALLMEBOT_PHONE + CALLMEBOT_APIKEY
  2. Telegram Bot:       TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID
  3. ntfy.sh Push:       NTFY_TOPIC_URL
"""

from __future__ import annotations

from datetime import date, timedelta
import logging
import os
import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Sequence, Tuple
import requests

logger = logging.getLogger("notify")

MAJOR_MILESTONE_TIERS: Tuple[int, ...] = (
    100_000,
    200_000,
    300_000,
    400_000,
    500_000,
    600_000,
    700_000,
    800_000,
    900_000,
    1_000_000,
)


@dataclass
class NotificationConfig:
    """Environment configuration for optional phone notification channels."""

    callmebot_phone: str = ""
    callmebot_apikey: str = ""
    telegram_bot_token: str = ""
    telegram_chat_id: str = ""
    ntfy_topic_url: str = ""

    @classmethod
    def from_env(cls) -> "NotificationConfig":
        return cls(
            callmebot_phone=os.getenv("CALLMEBOT_PHONE", "").strip(),
            callmebot_apikey=os.getenv("CALLMEBOT_APIKEY", "").strip(),
            telegram_bot_token=os.getenv("TELEGRAM_BOT_TOKEN", "").strip(),
            telegram_chat_id=os.getenv("TELEGRAM_CHAT_ID", "").strip(),
            ntfy_topic_url=os.getenv("NTFY_TOPIC_URL", "").strip(),
        )

    def has_any_channel(self) -> bool:
        return bool(
            (self.callmebot_phone and self.callmebot_apikey)
            or (self.telegram_bot_token and self.telegram_chat_id)
            or self.ntfy_topic_url
        )


def format_milestone_label(tier: int) -> str:
    """Format milestone integer (100000 -> 100K, 1000000 -> 1M)."""
    if tier >= 1_000_000:
        millions = tier / 1_000_000
        return f"{int(millions)}M" if millions.is_integer() else f"{millions:.1f}M"
    return f"{tier // 1000}K"


def detect_major_milestone_hits(
    snapshots: Sequence[Dict[str, Any]],
    previous_map: Dict[str, int],
    track_names: Dict[str, str],
) -> List[Tuple[str, int, int]]:
    """Return [(song_name, tier, current_streams)] for 100K+ tiers crossed today."""
    hits: List[Tuple[str, int, int]] = []
    for snap in snapshots:
        tid = snap["spotify_track_id"]
        curr = snap.get("stream_count")
        prev = previous_map.get(tid)
        if curr is None or prev is None:
            continue
        for tier in MAJOR_MILESTONE_TIERS:
            if prev < tier <= curr:
                hits.append((track_names.get(tid, tid), tier, int(curr)))
    hits.sort(key=lambda item: (-item[1], -item[2]))
    return hits


def detect_approaching_major_milestones(
    snapshots: Sequence[Dict[str, Any]],
    track_names: Dict[str, str],
    max_remaining: int = 2500,
) -> List[Tuple[str, int, int, int]]:
    """Return [(song_name, target_tier, current_streams, remaining)] within max_remaining of a 100K tier."""
    approaching: List[Tuple[str, int, int, int]] = []
    for snap in snapshots:
        tid = snap["spotify_track_id"]
        curr = snap.get("stream_count")
        if curr is None or snap.get("below_threshold"):
            continue
        for tier in MAJOR_MILESTONE_TIERS:
            if curr < tier:
                remaining = tier - int(curr)
                if 0 < remaining <= max_remaining:
                    approaching.append((track_names.get(tid, tid), tier, int(curr), remaining))
                break
    approaching.sort(key=lambda item: item[3])
    return approaching


def format_updated_message(
    run_date: str,
    total_gain: int,
    top_gainers: Sequence[Tuple[str, int]],
    milestone_hits: Sequence[Tuple[str, int, int]],
    approaching_major: Sequence[Tuple[str, int, int, int]],
) -> str:
    """Format a concise daily stream summary for WhatsApp / Telegram / ntfy."""
    lines: List[str] = [
        f"Spotify Streams Updated ({run_date})",
        f"Catalog Gain Today: {total_gain:+,} streams",
    ]

    if milestone_hits:
        lines.append("")
        lines.append("🎉 Milestone Hits:")
        for song_name, tier, streams in milestone_hits:
            lines.append(
                f"• {song_name} hit {format_milestone_label(tier)} ({streams:,})"
            )

    if approaching_major:
        lines.append("")
        lines.append("🎯 Approaching 100K Tier:")
        for song_name, tier, streams, remaining in approaching_major:
            lines.append(
                f"• {song_name}: {streams:,} ({remaining:,} left to {format_milestone_label(tier)})"
            )

    if top_gainers:
        lines.append("")
        lines.append("Top 3 Daily Gainers:")
        for idx, (song_name, delta) in enumerate(top_gainers[:3], start=1):
            lines.append(f"{idx}. {song_name} ({delta:+,})")

    return "\n".join(lines)


def format_stale_message(run_date: str, attempt_number: int, is_final: bool) -> str:
    """Format a stale-check alert for the initial morning or final 9:13 PM IST attempt."""
    if is_final:
        return (
            f"⚠️ Spotify stream counts still unchanged for {run_date} "
            f"after final 9:13 PM IST check (Attempt #{attempt_number}). "
            "Will resume tomorrow at 5:13 AM IST."
        )
    return (
        f"⏳ Spotify hasn't refreshed today's counts yet ({run_date}, "
        f"Attempt #{attempt_number}) — will auto-retry across morning and evening IST checkpoints."
    )


def format_failed_message(
    run_date: str,
    total_tracks: int,
    attempt_number: int,
    error_details: Sequence[Dict[str, Any]],
) -> str:
    """Format an immediate failure alert when a scrape ends with 0 tracks updated."""
    lines: List[str] = [
        f"🚨 Spotify Sync FAILED ({run_date}, Attempt #{attempt_number})",
        f"0/{total_tracks} tracks succeeded.",
    ]
    seen_errors: List[str] = []
    for err in error_details[:3]:
        song = str(err.get("song_name") or err.get("spotify_track_id") or "Track").strip()
        msg = str(err.get("error") or "Unknown error").strip()
        if len(msg) > 120:
            msg = msg[:117] + "..."
        seen_errors.append(f"• {song}: {msg}")
    if seen_errors:
        lines.append("")
        lines.append("Sample errors:")
        lines.extend(seen_errors)
    lines.append("")
    lines.append("Check GitHub Actions logs & Supabase Sync Logs.")
    return "\n".join(lines)


_DEVANAGARI_ARTIST_MAP: Dict[str, str] = {
    "गुरू प्रसाद": "Guru Prasad",
    "स्वामी मौन लहरी": "Swami Maun Lahari",
    "जगदीश भालेराव": "Jagdish Bhalerao",
    "स्वामी अमन सार": "Swami Aman Saar",
}


def normalize_credited_artists(artist_raw: str) -> List[str]:
    """Return deduplicated canonical artist names so collaborations share credit fairly."""
    parts = [p.strip() for p in (artist_raw or "Guru Prasad").split(",") if p.strip()]
    if not parts:
        return ["Guru Prasad"]
    normalized: List[str] = []
    seen = set()
    for part in parts:
        resolved = part
        for mr_name, en_name in _DEVANAGARI_ARTIST_MAP.items():
            if mr_name in part:
                resolved = en_name
                break
        if resolved not in seen:
            seen.add(resolved)
            normalized.append(resolved)
    return normalized


def normalize_primary_artist(artist_raw: str) -> str:
    """Return canonical primary artist name so EN/MR variants aggregate together."""
    return normalize_credited_artists(artist_raw)[0]


def compute_weekly_digest(
    tracks: Sequence[Dict[str, Any]],
    daily_rows: Sequence[Dict[str, Any]],
    run_date: str,
) -> Dict[str, Any]:
    """Compute 7-day catalog gain, artist share, top risers, and biggest slowdowns."""
    end_dt = date.fromisoformat(run_date)
    curr_start = (end_dt - timedelta(days=6)).isoformat()
    prev_end = (end_dt - timedelta(days=7)).isoformat()
    prev_start = (end_dt - timedelta(days=13)).isoformat()

    track_lookup: Dict[str, Dict[str, Any]] = {
        str(t["spotify_track_id"]): t for t in tracks if t.get("spotify_track_id")
    }

    curr_by_track: Dict[str, int] = {}
    prev_by_track: Dict[str, int] = {}
    first_date_by_track: Dict[str, str] = {}

    for row in daily_rows:
        tid = str(row.get("spotify_track_id") or "")
        if not tid or tid not in track_lookup:
            continue
        rec_date = str(row.get("recorded_date") or "")[:10]
        if not rec_date:
            continue
        if tid not in first_date_by_track or rec_date < first_date_by_track[tid]:
            first_date_by_track[tid] = rec_date
        delta = int(row.get("daily_delta") or 0)
        if curr_start <= rec_date <= run_date:
            curr_by_track[tid] = curr_by_track.get(tid, 0) + delta
        elif prev_start <= rec_date <= prev_end:
            prev_by_track[tid] = prev_by_track.get(tid, 0) + delta

    total_gain_7d = sum(curr_by_track.values())
    prior_gain_7d = sum(prev_by_track.values())

    artist_totals: Dict[str, int] = {}
    risers: List[Tuple[str, int]] = []
    fallers: List[Tuple[str, int, int, int]] = []

    for tid, track in track_lookup.items():
        if not track.get("is_active", True):
            continue
        g7 = curr_by_track.get(tid, 0)
        p7 = prev_by_track.get(tid, 0)
        song = str(track.get("song_name") or tid)
        credited = normalize_credited_artists(str(track.get("artist") or "Guru Prasad"))
        per_artist_gain = g7 / len(credited)
        for artist in credited:
            artist_totals[artist] = artist_totals.get(artist, 0.0) + per_artist_gain
        if g7 > 0:
            risers.append((song, g7))
        if p7 >= 35 and g7 < p7:
            fallers.append((song, g7, p7, g7 - p7))

    artist_shares = sorted(
        [
            (
                artist,
                round(gain),
                round((gain / total_gain_7d) * 100, 1) if total_gain_7d > 0 else 0.0,
            )
            for artist, gain in artist_totals.items()
            if gain > 0
        ],
        key=lambda x: x[1],
        reverse=True,
    )
    risers.sort(key=lambda x: x[1], reverse=True)
    fallers.sort(key=lambda x: x[3])

    return {
        "run_date": run_date,
        "window_start": curr_start,
        "total_gain_7d": total_gain_7d,
        "prior_gain_7d": prior_gain_7d,
        "artist_shares": artist_shares,
        "top_risers": risers[:3],
        "biggest_fallers": fallers[:3],
    }


def format_weekly_digest_message(digest: Dict[str, Any]) -> str:
    """Format the weekly catalog digest for WhatsApp / Telegram / ntfy."""
    total_7d = int(digest.get("total_gain_7d") or 0)
    prior_7d = int(digest.get("prior_gain_7d") or 0)
    wow_suffix = ""
    if prior_7d > 0:
        wow_pct = ((total_7d - prior_7d) / prior_7d) * 100
        wow_suffix = f" ({wow_pct:+.1f}% vs prior 7d)"

    lines: List[str] = [
        f"📊 Weekly Spotify Digest ({digest['window_start']} → {digest['run_date']})",
        f"7-Day Catalog Gain: {total_7d:+,} streams{wow_suffix}",
    ]

    shares = digest.get("artist_shares") or []
    if shares:
        lines.append("")
        lines.append("Artist Share (7D):")
        for artist, gain, pct in shares:
            lines.append(f"• {artist}: {gain:+,} ({pct:.1f}%)")

    risers = digest.get("top_risers") or []
    if risers:
        lines.append("")
        lines.append("🔥 Top 3 Weekly Risers:")
        for idx, (song, gain) in enumerate(risers, start=1):
            lines.append(f"{idx}. {song} ({gain:+,})")

    fallers = digest.get("biggest_fallers") or []
    if fallers:
        lines.append("")
        lines.append("📉 Biggest Slowdowns (vs prior 7D):")
        for song, curr, prev, diff in fallers:
            lines.append(f"• {song}: {curr:,} vs {prev:,} ({diff:+,})")

    return "\n".join(lines)


def should_notify_stale(
    attempt_number: int,
    now_local_hour: int,
    is_first_stale_today: bool,
) -> bool:
    """Only notify on the first stale attempt or the final 9:13 PM IST window."""
    if is_first_stale_today or attempt_number == 1:
        return True
    if now_local_hour >= 21 or attempt_number >= 9:
        return True
    return False


def dispatch_notification(
    message: str,
    config: Optional[NotificationConfig] = None,
    session: Optional[requests.Session] = None,
    timeout_sec: int = 12,
) -> Dict[str, bool]:
    """Send message to all configured phone notification channels with error isolation."""
    cfg = config or NotificationConfig.from_env()
    if not cfg.has_any_channel():
        return {}

    http = session or requests.Session()
    results: Dict[str, bool] = {}

    # 1. CallMeBot WhatsApp
    if cfg.callmebot_phone and cfg.callmebot_apikey:
        try:
            resp = http.get(
                "https://api.callmebot.com/whatsapp.php",
                params={
                    "phone": cfg.callmebot_phone,
                    "text": message,
                    "apikey": cfg.callmebot_apikey,
                },
                timeout=timeout_sec,
            )
            results["callmebot"] = resp.ok
            if not resp.ok:
                logger.warning("CallMeBot notification returned HTTP %s", resp.status_code)
        except Exception as exc:  # noqa: BLE001
            logger.warning("CallMeBot notification failed: %s", exc)
            results["callmebot"] = False

    # 2. Telegram Bot
    if cfg.telegram_bot_token and cfg.telegram_chat_id:
        try:
            resp = http.post(
                f"https://api.telegram.org/bot{cfg.telegram_bot_token}/sendMessage",
                json={
                    "chat_id": cfg.telegram_chat_id,
                    "text": message,
                    "disable_web_page_preview": True,
                },
                timeout=timeout_sec,
            )
            results["telegram"] = resp.ok
            if not resp.ok:
                logger.warning("Telegram notification returned HTTP %s", resp.status_code)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Telegram notification failed: %s", exc)
            results["telegram"] = False

    # 3. ntfy.sh Push
    if cfg.ntfy_topic_url:
        try:
            resp = http.post(
                cfg.ntfy_topic_url,
                data=message.encode("utf-8"),
                headers={"Title": "Spotify Stream Tracker"},
                timeout=timeout_sec,
            )
            results["ntfy"] = resp.ok
            if not resp.ok:
                logger.warning("ntfy notification returned HTTP %s", resp.status_code)
        except Exception as exc:  # noqa: BLE001
            logger.warning("ntfy notification failed: %s", exc)
            results["ntfy"] = False

    return results
