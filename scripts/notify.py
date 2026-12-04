"""Optional zero-cost phone notifications for daily Spotify stream updates.

Supports three card-free channels via environment variables (silently skips any
unconfigured channel):
  1. CallMeBot WhatsApp: CALLMEBOT_PHONE + CALLMEBOT_APIKEY
  2. Telegram Bot:       TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID
  3. ntfy.sh Push:       NTFY_TOPIC_URL
"""

from __future__ import annotations

import logging
import os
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
    """Format a stale-check alert for the initial 5:47 AM IST or final 8:47 PM IST attempt."""
    if is_final:
        return (
            f"⚠️ Spotify stream counts still unchanged for {run_date} "
            f"after final 8:47 PM IST check (Attempt #{attempt_number}). "
            "Will resume tomorrow at 5:47 AM IST."
        )
    return (
        f"⏳ Spotify hasn't refreshed today's counts yet ({run_date}, "
        f"Attempt #{attempt_number}) — will auto-retry at 8:47 AM, 11:47 AM, 2:47 PM, 5:47 PM, 8:47 PM IST."
    )


def should_notify_stale(
    attempt_number: int,
    now_local_hour: int,
    is_first_stale_today: bool,
) -> bool:
    """Only notify on the first stale attempt (5:47 AM IST) or the final 8:47 PM IST window."""
    if is_first_stale_today or attempt_number == 1:
        return True
    if now_local_hour >= 20 or attempt_number >= 6:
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
