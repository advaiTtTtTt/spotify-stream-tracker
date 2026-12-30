import { DailyStreamRecord, TrackAnalytics, TrackRecord } from "../types/catalog";
import { formatMilestoneLabel } from "./analytics";

export function extractSpotifyTrackId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Match open.spotify.com/track/<id> or open.spotify.com/intl-xx/track/<id>
  const urlMatch = trimmed.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{22})/i);
  if (urlMatch) return urlMatch[1];

  // Match spotify:track:<id>
  const uriMatch = trimmed.match(/spotify:track:([A-Za-z0-9]{22})/i);
  if (uriMatch) return uriMatch[1];

  // Match bare 22-character Spotify Base62 ID
  if (/^[A-Za-z0-9]{22}$/.test(trimmed)) return trimmed;

  return null;
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const cleanText = csvText.replace(/^\uFEFF/, "");

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\r") {
      if (next === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function normalizeDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}$/.test(s)) return `${s}-01`;
  if (/^\d{4}$/.test(s)) return `${s}-01-01`;
  return null;
}

export interface CsvImportPreview {
  tracks: TrackRecord[];
  skippedDuplicates: Array<{ rowNumber: number; songName: string; trackId: string }>;
  skippedInvalid: Array<{ rowNumber: number; reason: string }>;
}

export function parseCatalogCsvText(csvText: string): CsvImportPreview {
  const matrix = parseCsvRows(csvText);
  if (matrix.length < 2) {
    return { tracks: [], skippedDuplicates: [], skippedInvalid: [] };
  }

  const headers = matrix[0].map((h) => h.trim().toLowerCase());
  const colIndex = (candidates: string[]): number => {
    for (const c of candidates) {
      const idx = headers.indexOf(c);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idIdx = colIndex(["spotify track id", "spotify_track_id", "track_id", "id", "url"]);
  const songIdx = colIndex(["song", "song_name", "title", "name", "track_name"]);
  const artistIdx = colIndex(["artist", "artists", "artist_name"]);
  const albumIdx = colIndex(["album", "album_name"]);
  const dateIdx = colIndex(["album date", "album_date", "release_date"]);
  const durIdx = colIndex(["duration"]);
  const isrcIdx = colIndex(["isrc"]);
  const popIdx = colIndex(["popularity", "initial_popularity"]);
  const mrIdx = colIndex(["title_mr", "marathi title", "marathi_title"]);
  const workIdx = colIndex(["work_id", "work family", "family"]);
  const langIdx = colIndex(["language", "lang"]);
  const rowNumIdx = colIndex(["#"]);

  const seen = new Set<string>();
  const tracks: TrackRecord[] = [];
  const skippedDuplicates: CsvImportPreview["skippedDuplicates"] = [];
  const skippedInvalid: CsvImportPreview["skippedInvalid"] = [];

  for (let i = 1; i < matrix.length; i++) {
    const r = matrix[i];
    const rowNumber =
      rowNumIdx !== -1 && r[rowNumIdx] ? Number(r[rowNumIdx]) || i : i;

    const rawId = idIdx !== -1 ? r[idIdx] ?? "" : "";
    const trackId = extractSpotifyTrackId(rawId);
    const songName = (songIdx !== -1 ? r[songIdx] ?? "" : "").trim();

    if (!trackId) {
      skippedInvalid.push({ rowNumber, reason: "Missing or invalid Spotify Track ID" });
      continue;
    }
    if (!songName) {
      skippedInvalid.push({ rowNumber, reason: `Missing song name for ${trackId}` });
      continue;
    }
    if (seen.has(trackId)) {
      skippedDuplicates.push({ rowNumber, songName, trackId });
      continue;
    }
    seen.add(trackId);

    const popRaw = popIdx !== -1 ? (r[popIdx] ?? "").trim() : "";
    const parsedPop = popRaw ? Number.parseInt(popRaw, 10) : null;

    tracks.push({
      spotify_track_id: trackId,
      song_name: songName,
      title_mr: mrIdx !== -1 ? (r[mrIdx] ?? "").trim() || null : undefined,
      work_id: workIdx !== -1 ? (r[workIdx] ?? "").trim() || null : undefined,
      language: langIdx !== -1 ? (r[langIdx] ?? "").trim() || null : undefined,
      artist: (artistIdx !== -1 ? r[artistIdx] ?? "" : "").trim() || "Guru Prasad",
      album: (albumIdx !== -1 ? r[albumIdx] ?? "" : "").trim() || null,
      album_date: dateIdx !== -1 ? normalizeDate(r[dateIdx] ?? "") : null,
      duration: (durIdx !== -1 ? r[durIdx] ?? "" : "").trim() || null,
      isrc: (isrcIdx !== -1 ? r[isrcIdx] ?? "" : "").trim() || null,
      initial_popularity: Number.isFinite(parsedPop) ? parsedPop : null,
      is_active: true,
    });
  }

  return { tracks, skippedDuplicates, skippedInvalid };
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportLeaderboardCsv(rows: TrackAnalytics[]): void {
  const headers = [
    "Spotify Track Id",
    "Song Name",
    "Artist",
    "Album",
    "Release Date",
    "ISRC",
    "Active",
    "Total Streams",
    "Below 1K Threshold",
    "24h Gain",
    "7-Day Velocity (avg/day)",
    "30-Day Velocity (avg/day)",
    "14D Median",
    "Signal Flag",
    "Current Milestone",
    "Next Milestone",
    "Est Days to Next Milestone",
    "Last Snapshot Date",
  ];

  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const item of rows) {
    lines.push(
      [
        item.track.spotify_track_id,
        item.track.song_name,
        item.track.artist,
        item.track.album ?? "",
        item.track.album_date ?? "",
        item.track.isrc ?? "",
        item.track.is_active ? "Yes" : "No",
        item.latestStreams ?? "",
        item.belowThreshold ? "Yes" : "No",
        item.gain24h,
        item.velocity7d,
        item.velocity30d,
        item.median14d,
        item.anomalyKind ?? "",
        formatMilestoneLabel(item.currentMilestone),
        item.nextMilestone ? formatMilestoneLabel(item.nextMilestone) : "Maxed (100K+)",
        item.estDaysToNext ?? "",
        item.latestDate ?? "",
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(`spotify-catalog-analytics-${today}.csv`, lines.join("\n"));
}

export function exportFullHistoryCsv(
  tracks: TrackRecord[],
  streams: DailyStreamRecord[]
): void {
  const trackMap = new Map(tracks.map((t) => [t.spotify_track_id, t]));
  const sorted = [...streams].sort(
    (a, b) =>
      b.recorded_date.localeCompare(a.recorded_date) ||
      a.spotify_track_id.localeCompare(b.spotify_track_id)
  );

  const headers = [
    "Recorded Date",
    "Spotify Track Id",
    "Song Name",
    "Artist",
    "ISRC",
    "Stream Count",
    "Daily Delta",
    "Below Threshold",
    "Provider",
    "Fetched At",
  ];

  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const s of sorted) {
    const t = trackMap.get(s.spotify_track_id);
    lines.push(
      [
        s.recorded_date,
        s.spotify_track_id,
        t?.song_name ?? "",
        t?.artist ?? "",
        t?.isrc ?? "",
        s.stream_count ?? "",
        s.daily_delta,
        s.below_threshold ? "Yes" : "No",
        s.provider,
        s.fetched_at ?? "",
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(`spotify-full-stream-history-${today}.csv`, lines.join("\n"));
}
