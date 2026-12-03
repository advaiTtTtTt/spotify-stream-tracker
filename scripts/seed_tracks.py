"""Seed the Supabase `tracks` table from `Swami Maun Lahari (1).csv`.

Strictly deduplicates rows by `Spotify Track Id` so accidental duplicate rows
(e.g. row #38 of Swami Swayam Prakash `6tbWnRVfyxfwrqRzVImDiQ`) are skipped while
preserving distinct regional/language versions with unique Spotify Track IDs.
"""

from __future__ import annotations

import argparse
import csv
import logging
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts.supabase_client import build_supabase_client_from_env, load_local_env

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("seed_tracks")

DEFAULT_CSV_NAME = "Swami Maun Lahari (1).csv"


@dataclass
class DeduplicationReport:
    """Summary of CSV parsing and deduplication results."""

    total_rows: int
    unique_tracks: List[Dict[str, Any]]
    skipped_duplicates: List[Tuple[str, str, str]]
    skipped_invalid: List[Tuple[str, str]]


def normalize_album_date(raw_date: str) -> Optional[str]:
    """Normalize release date strings into ISO YYYY-MM-DD for Postgres DATE."""
    cleaned = (raw_date or "").strip()
    if not cleaned:
        return None
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", cleaned):
        return cleaned
    if re.fullmatch(r"\d{4}-\d{2}", cleaned):
        return f"{cleaned}-01"
    if re.fullmatch(r"\d{4}", cleaned):
        return f"{cleaned}-01-01"
    return None


def parse_popularity(raw_value: str) -> Optional[int]:
    """Parse initial popularity integer safely."""
    cleaned = (raw_value or "").strip()
    if not cleaned:
        return None
    try:
        return int(float(cleaned))
    except ValueError:
        return None


def resolve_csv_path(explicit_path: Optional[str]) -> Path:
    """Resolve the catalog CSV path from explicit CLI arg or standard locations."""
    if explicit_path:
        path = Path(explicit_path).expanduser().resolve()
        if not path.exists():
            raise FileNotFoundError(f"CSV file not found: {path}")
        return path

    repo_root = Path(__file__).resolve().parent.parent
    candidates = [
        Path.cwd() / DEFAULT_CSV_NAME,
        repo_root / DEFAULT_CSV_NAME,
        repo_root.parent / DEFAULT_CSV_NAME,
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    raise FileNotFoundError(
        f"Could not find '{DEFAULT_CSV_NAME}' in working directory or repo root."
    )


def parse_and_deduplicate_csv(csv_path: Path) -> DeduplicationReport:
    """Read CSV and deduplicate strictly by `Spotify Track Id`."""
    seen_track_ids: set[str] = set()
    unique_tracks: List[Dict[str, Any]] = []
    skipped_duplicates: List[Tuple[str, str, str]] = []
    skipped_invalid: List[Tuple[str, str]] = []
    total_rows = 0

    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for index, row in enumerate(reader, start=1):
            total_rows += 1
            row_num = (row.get("#") or str(index)).strip()
            track_id = (row.get("Spotify Track Id") or "").strip()
            song_name = (row.get("Song") or "").strip()

            if not track_id or not song_name:
                skipped_invalid.append((row_num, song_name or "<empty>"))
                continue

            if track_id in seen_track_ids:
                skipped_duplicates.append((row_num, song_name, track_id))
                continue

            seen_track_ids.add(track_id)
            unique_tracks.append(
                {
                    "spotify_track_id": track_id,
                    "song_name": song_name,
                    "artist": (row.get("Artist") or "").strip() or "Unknown Artist",
                    "album": (row.get("Album") or "").strip() or None,
                    "album_date": normalize_album_date(row.get("Album Date") or ""),
                    "duration": (row.get("Duration") or "").strip() or None,
                    "isrc": (row.get("ISRC") or "").strip() or None,
                    "initial_popularity": parse_popularity(row.get("Popularity") or ""),
                    "is_active": True,
                }
            )

    return DeduplicationReport(
        total_rows=total_rows,
        unique_tracks=unique_tracks,
        skipped_duplicates=skipped_duplicates,
        skipped_invalid=skipped_invalid,
    )


def seed_tracks(csv_path: Path, dry_run: bool = False) -> DeduplicationReport:
    """Parse catalog CSV and upsert unique tracks into Supabase."""
    report = parse_and_deduplicate_csv(csv_path)

    logger.info("Read %d CSV rows from %s", report.total_rows, csv_path)
    logger.info("Unique tracks ready for upsert: %d", len(report.unique_tracks))

    for row_num, song_name, track_id in report.skipped_duplicates:
        logger.warning(
            "Skipped duplicate row #%s: '%s' (%s)",
            row_num,
            song_name,
            track_id,
        )

    for row_num, song_name in report.skipped_invalid:
        logger.warning("Skipped invalid row #%s: '%s'", row_num, song_name)

    if dry_run:
        logger.info("Dry-run mode enabled; skipping Supabase upsert.")
        return report

    client = build_supabase_client_from_env()
    upserted = client.upsert(
        table="tracks",
        rows=report.unique_tracks,
        on_conflict="spotify_track_id",
        batch_size=100,
    )
    logger.info("Successfully upserted %d tracks into Supabase.", len(upserted))
    return report


def main() -> int:
    load_local_env()
    parser = argparse.ArgumentParser(
        description="Seed unique Spotify catalog tracks into Supabase."
    )
    parser.add_argument(
        "--csv",
        dest="csv_path",
        default=None,
        help=f"Path to catalog CSV (defaults to '{DEFAULT_CSV_NAME}').",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate CSV parsing and deduplication without writing to Supabase.",
    )
    args = parser.parse_args()

    try:
        resolved = resolve_csv_path(args.csv_path)
        seed_tracks(resolved, dry_run=args.dry_run)
        return 0
    except Exception as exc:  # noqa: BLE001
        logger.error("Seeding failed: %s", exc)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
