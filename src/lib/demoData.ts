import { CATALOG_SEED_TRACKS } from "../data/catalogSeed";
import {
  CatalogEventRecord,
  DailyStreamRecord,
  FetchLogRecord,
  TrackRecord,
} from "../types/catalog";

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function addDays(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface DemoDataset {
  tracks: TrackRecord[];
  streams: DailyStreamRecord[];
  fetchLogs: FetchLogRecord[];
  events: CatalogEventRecord[];
}

/**
 * Generates a deterministic 90-day analytics dataset grounded in the catalog seeds
 * so the full dashboard works immediately before connecting live Supabase credentials.
 */
export function buildDemoDataset(): DemoDataset {
  const tracks: TrackRecord[] = CATALOG_SEED_TRACKS.map((t) => ({
    ...t,
    created_at: `${t.album_date ?? "2026-01-01"}T06:00:00Z`,
  }));

  const todayIso = new Date().toISOString().slice(0, 10);
  const windowDays = 90;
  const startWindow = addDays(todayIso, -(windowDays - 1));
  const streams: DailyStreamRecord[] = [];

  // Hand-curate realistic targets aligned with observed catalog counts so major 100K+
  // celebrations, 100K approaching alerts, and lower milestone tiers all showcase cleanly.
  const curatedTargets: Record<string, { endStreams: number; dailyPace: number }> = {
    "2uOBPEUNJS7NV0fVNcqBv7": { endStreams: 401992, dailyPace: 2350 }, // Bhiu Nakos Re (crossed 400K today!)
    "5oIQM9L7wJWVgBi2e3QQCv": { endStreams: 123787, dailyPace: 680 },  // Main Gaya Nahi Jinda Hoon
    "4bvo00jLfhaATYjeNJhTA0": { endStreams: 118488, dailyPace: 610 },  // Swaminchi Pratima
    "1t7U1g4y238jrKZ8eJURGH": { endStreams: 111724, dailyPace: 540 },  // Swami Maun Lahari
    "4tvgOoEocgmCWrYVPRl8hs": { endStreams: 109797, dailyPace: 520 },  // Ant Lagena Re Samartha
    "6RiRwQa4U9jOWPsjlX7lzn": { endStreams: 97840, dailyPace: 490 },   // Kalpvruksh Audumbar (approaching 100K!)
    "660wjWRWVVRLQ6P7XsarcT": { endStreams: 196850, dailyPace: 620 },  // Swami Ki Tasveer (approaching 200K!)
    "7ky6hHaGs9Uml6HLf4E6Sc": { endStreams: 4780, dailyPace: 62 },    // Swami Saranam Ayyappa (approaching 5K)
    "10LkURglvEtAHBz1CeQkZ8": { endStreams: 5320, dailyPace: 74 },    // સ્વામી મૌન લહરી (crossed 5K recently)
    "41OcrLrkJeJPFusZlcaPMG": { endStreams: 1185, dailyPace: 75 },    // Lagan Lagi Hai Swami (crossed 1K recently)
    "0vaJD6NRtkG6PYo57vktiw": { endStreams: 955, dailyPace: 38 },     // Ant Mile Na Re Samartha (approaching 1K)
  };

  for (const track of tracks) {
    const seed = hashString(track.spotify_track_id);
    const pop = track.initial_popularity ?? 0;
    const releaseIso = track.album_date ?? startWindow;
    const effectiveStart = releaseIso > startWindow ? releaseIso : startWindow;

    const totalDays = Math.max(
      1,
      Math.round(
        (Date.parse(`${todayIso}T00:00:00Z`) - Date.parse(`${effectiveStart}T00:00:00Z`)) /
          86_400_000
      ) + 1
    );

    const curated = curatedTargets[track.spotify_track_id];

    // Very new / low-popularity tracks (< 10 pop) stay below 1,000 threshold realistically
    const isLowThresholdTrack = !curated && pop <= 6;

    let endStreams = 0;
    let avgDailyGain = 0;

    if (curated) {
      endStreams = curated.endStreams;
      avgDailyGain = curated.dailyPace;
    } else if (isLowThresholdTrack) {
      endStreams = 280 + (seed % 580);
      avgDailyGain = 8 + (seed % 14);
    } else if (pop >= 29) {
      endStreams = 2400 + (seed % 18500);
      avgDailyGain = 24 + (seed % 115);
    } else {
      endStreams = 1050 + (seed % 2600);
      avgDailyGain = 35 + (seed % 55);
    }

    // Reconstruct day-by-day deltas backwards from endStreams so final total matches cleanly
    const deltas: number[] = [];
    for (let d = 0; d < totalDays; d++) {
      if (d === 0) {
        deltas.push(0);
        continue;
      }
      const wave = Math.sin((d + (seed % 17)) * 0.45) * 0.25 + 1;
      const jitter = 0.8 + (((seed + d * 73) % 45) / 100);
      const val = Math.max(1, Math.round(avgDailyGain * wave * jitter));
      deltas.push(val);
    }

    const totalGained = deltas.reduce((a, b) => a + b, 0);
    let runningStreams = Math.max(120, endStreams - totalGained);

    for (let d = 0; d < totalDays; d++) {
      const dateIso = addDays(effectiveStart, d);
      const delta = deltas[d];
      runningStreams += delta;
      const below = runningStreams < 1000;

      streams.push({
        spotify_track_id: track.spotify_track_id,
        recorded_date: dateIso,
        stream_count: below && isLowThresholdTrack ? 0 : runningStreams,
        daily_delta: d === 0 || (below && isLowThresholdTrack) ? 0 : delta,
        below_threshold: below,
        provider: "spotify_playwright",
        fetched_at: `${dateIso}T00:31:18Z`,
      });
    }
  }

  // Generate 14 realistic daily fetch_logs entries
  const totalCatalogCount = tracks.length;
  const fetchLogs: FetchLogRecord[] = [];
  for (let offset = 0; offset < 14; offset++) {
    const runDate = addDays(todayIso, -offset);
    const partialIssue = offset === 3;
    const primaryCount = partialIssue ? totalCatalogCount - 1 : totalCatalogCount;

    fetchLogs.push({
      id: 14 - offset,
      run_date: runDate,
      total_tracks: totalCatalogCount,
      succeeded: partialIssue ? totalCatalogCount - 1 : totalCatalogCount,
      failed: partialIssue ? 1 : 0,
      sync_status: partialIssue ? "partial" : "updated",
      attempt_number: offset === 0 ? 2 : 1,
      provider_summary: {
        spotify_playwright: primaryCount,
      },
      error_details: partialIssue
        ? [
            {
              spotify_track_id: "0Jnw92aXfnA4S4aniiS3HU",
              song_name: "Oadh Lagli",
              error: "[spotify_playwright] Navigation timeout after 2 retries",
            },
          ]
        : [],
      duration_seconds: 178.4 + (offset % 5) * 3.1,
      created_at: `${runDate}T00:33:05Z`,
    });
  }

  const events: CatalogEventRecord[] = [
    {
      id: 1,
      event_date: addDays(todayIso, -22),
      title: "Datta Jayanti Special Reel & Campaign",
      category: "festival",
      spotify_track_id: null,
      notes: "Catalog-wide devotional festival surge",
    },
    {
      id: 2,
      event_date: addDays(todayIso, -9),
      title: "Marathi Devotional Editorial Playlist Add",
      category: "playlist",
      spotify_track_id: "2uOBPEUNJS7NV0fVNcqBv7",
      notes: "Bhiu Nakos Re featured in morning devotional mix",
    },
    {
      id: 3,
      event_date: addDays(todayIso, -4),
      title: "YouTube Lyric Video Drop",
      category: "video",
      spotify_track_id: "1t7U1g4y238jrKZ8eJURGH",
      notes: "Swami Maun Lahari lyric visual published",
    },
  ];

  return { tracks, streams, fetchLogs, events };
}
