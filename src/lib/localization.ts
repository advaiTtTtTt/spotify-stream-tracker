import { CATALOG_EN_MAP, CATALOG_MR_MAP } from "../data/catalogLocalizations";
import { DisplayLanguage, TrackRecord } from "../types/catalog";

export const DISPLAY_LANG_STORAGE_KEY = "spotify_display_lang_v1";

export function applyDisplayLanguage(
  tracks: TrackRecord[],
  language: DisplayLanguage
): TrackRecord[] {
  const map = language === "mr" ? CATALOG_MR_MAP : CATALOG_EN_MAP;
  return tracks.map((track) => {
    const localized = map[track.spotify_track_id];
    if (!localized) return track;
    return {
      ...track,
      song_name: localized.song_name,
      artist: localized.artist,
      album: localized.album,
    };
  });
}

export function matchesTrackSearch(track: TrackRecord, queryLower: string): boolean {
  if (!queryLower) return true;
  if (
    track.song_name.toLowerCase().includes(queryLower) ||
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
