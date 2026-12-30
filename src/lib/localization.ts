import { CATALOG_EN_MAP, CATALOG_MR_MAP } from "../data/catalogLocalizations";
import { DisplayLanguage, TrackRecord } from "../types/catalog";

export const DISPLAY_LANG_STORAGE_KEY = "spotify_display_lang_v1";

const DEVANAGARI_ARTIST_MAP: Record<string, string> = {
  "गुरू प्रसाद": "Guru Prasad",
  "स्वामी मौन लहरी": "Swami Maun Lahari",
  "जगदीश भालेराव": "Jagdish Bhalerao",
  "स्वामी अमन सार": "Swami Aman Saar",
};

export function normalizePrimaryArtistName(artistRaw: string | null | undefined): string {
  const first = (artistRaw ?? "Guru Prasad").split(",")[0].trim();
  if (!first) return "Guru Prasad";
  for (const [mr, en] of Object.entries(DEVANAGARI_ARTIST_MAP)) {
    if (first.includes(mr)) return en;
  }
  return first;
}

export function normalizeCreditedArtists(artistRaw: string | null | undefined): string[] {
  const parts = (artistRaw ?? "Guru Prasad")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return ["Guru Prasad"];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    let normalized = part;
    for (const [mr, en] of Object.entries(DEVANAGARI_ARTIST_MAP)) {
      if (part.includes(mr)) {
        normalized = en;
        break;
      }
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

export function applyDisplayLanguage(
  tracks: TrackRecord[],
  language: DisplayLanguage
): TrackRecord[] {
  return tracks.map((track) => {
    const en = CATALOG_EN_MAP[track.spotify_track_id];
    const mr = CATALOG_MR_MAP[track.spotify_track_id];

    if (language === "mr") {
      const dbTitleMr = track.title_mr?.trim();
      const resolvedSongName = dbTitleMr || mr?.song_name || track.song_name;
      return {
        ...track,
        song_name: resolvedSongName,
        artist: mr?.artist ?? track.artist,
        album: mr?.album ?? track.album,
      };
    }

    if (en) {
      return {
        ...track,
        song_name: en.song_name,
        artist: en.artist,
        album: en.album,
      };
    }

    return track;
  });
}

export function matchesTrackSearch(track: TrackRecord, queryLower: string): boolean {
  if (!queryLower) return true;
  if (
    track.song_name.toLowerCase().includes(queryLower) ||
    (track.title_mr ?? "").toLowerCase().includes(queryLower) ||
    (track.work_id ?? "").toLowerCase().includes(queryLower) ||
    (track.language ?? "").toLowerCase().includes(queryLower) ||
    track.artist.toLowerCase().includes(queryLower) ||
    (track.album ?? "").toLowerCase().includes(queryLower) ||
    (track.isrc ?? "").toLowerCase().includes(queryLower) ||
    track.spotify_track_id.toLowerCase().includes(queryLower)
  ) {
    return true;
  }

  // Also search across both EN and MR titles so queries work regardless of active toggle
  const en = CATALOG_EN_MAP[track.spotify_track_id];
  const mr = CATALOG_MR_MAP[track.spotify_track_id];
  for (const variant of [en, mr]) {
    if (!variant) continue;
    if (
      variant.song_name.toLowerCase().includes(queryLower) ||
      variant.artist.toLowerCase().includes(queryLower) ||
      (variant.album ?? "").toLowerCase().includes(queryLower)
    ) {
      return true;
    }
  }
  return false;
}
