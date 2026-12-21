export interface TrackRecord {
  spotify_track_id: string;
  song_name: string;
  artist: string;
  album: string | null;
  album_date: string | null;
  duration: string | null;
  isrc: string | null;
  initial_popularity: number | null;
  is_active: boolean;
  created_at?: string;
}

export interface DailyStreamRecord {
  id?: number;
  spotify_track_id: string;
  recorded_date: string;
  stream_count: number | null;
  daily_delta: number;
  below_threshold: boolean;
  provider: string;
  fetched_at?: string;
}

export interface FetchErrorDetail {
  spotify_track_id: string;
  song_name?: string;
  error: string;
}

export type SyncStatus = "updated" | "stale" | "baseline" | "partial" | "failed";

export interface FetchLogRecord {
  id?: number;
  run_date: string;
  total_tracks: number;
  succeeded: number;
  failed: number;
  sync_status?: SyncStatus | null;
  attempt_number?: number | null;
  provider_summary: Record<string, number>;
  error_details: FetchErrorDetail[];
  duration_seconds?: number | null;
  created_at: string;
}

export const MILESTONE_TIERS = [
  1000,
  5000,
  10000,
  25000,
  50000,
  100000,
  200000,
  300000,
  400000,
  500000,
  600000,
  700000,
  800000,
  900000,
  1000000,
] as const;

export const MAJOR_MILESTONE_TIERS = [
  100000,
  200000,
  300000,
  400000,
  500000,
  600000,
  700000,
  800000,
  900000,
  1000000,
] as const;

export type MilestoneTier = (typeof MILESTONE_TIERS)[number];

export interface TrackAnalytics {
  track: TrackRecord;
  latestStreams: number | null;
  belowThreshold: boolean;
  latestDate: string | null;
  gain24h: number;
  velocity7d: number;
  velocity30d: number;
  peakDayDelta: { date: string; delta: number } | null;
  sparkline: number[];
  history: DailyStreamRecord[];
  currentMilestone: MilestoneTier | 0;
  nextMilestone: MilestoneTier | null;
  progressToNextPct: number;
  streamsToNext: number | null;
  estDaysToNext: number | null;
}

export interface MilestoneCrossingEvent {
  trackId: string;
  songName: string;
  artist: string;
  tier: MilestoneTier;
  crossedDate: string;
  currentStreams: number;
}

export interface ApproachingMilestoneEvent {
  trackId: string;
  songName: string;
  artist: string;
  currentStreams: number;
  targetTier: MilestoneTier;
  progressPct: number;
  streamsRemaining: number;
  velocity7d: number;
  estDays: number | null;
}

export interface RecentUploadEvent {
  trackId: string;
  songName: string;
  artist: string;
  album: string | null;
  albumDate: string | null;
  addedDate: string;
  currentStreams: number | null;
  belowThreshold: boolean;
}

export interface CatalogSeriesPoint {
  date: string;
  totalStreams: number;
  dailyNewStreams: number;
  tracksReporting: number;
}

export interface CatalogSummary {
  totalStreams: number;
  todayGain: number;
  todayGainPct: number;
  growth7dStreams: number;
  growth7dPct: number;
  growth30dStreams: number;
  growth30dPct: number;
  activeTracksCount: number;
  inactiveTracksCount: number;
  belowThresholdCount: number;
  latestSyncDate: string | null;
  dailySeries: CatalogSeriesPoint[];
}

export type TimeRange = "7D" | "30D" | "90D" | "ALL";
export type ChartMetricMode = "cumulative" | "daily";
export type DataSourceMode = "supabase" | "demo";
export type DisplayLanguage = "en" | "mr";
