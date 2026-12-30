export interface TrackRecord {
  spotify_track_id: string;
  song_name: string;
  title_mr?: string | null;
  work_id?: string | null;
  language?: string | null;
  artist: string;
  album: string | null;
  album_date: string | null;
  duration: string | null;
  isrc: string | null;
  initial_popularity: number | null;
  is_active: boolean;
  created_at?: string;
}

export type EventCategory = "playlist" | "video" | "festival" | "release" | "other";

export interface CatalogEventRecord {
  id?: number;
  event_date: string;
  title: string;
  category: EventCategory;
  spotify_track_id?: string | null;
  notes?: string | null;
  created_at?: string;
}

export type DeltaAnomalyKind = "spike" | "lag" | "catchup" | null;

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
  median14d: number;
  anomalyKind: DeltaAnomalyKind;
  anomalyRatio: number | null;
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
export type DashboardTab = "overview" | "comparisons";

export interface VersionFamilyVersion {
  trackId: string;
  songName: string;
  artist: string;
  language: string;
  albumDate: string | null;
  latestStreams: number | null;
  belowThreshold: boolean;
  gain24h: number;
  velocity7d: number;
}

export interface VersionFamilySummary {
  workId: string;
  workTitle: string;
  totalStreams: number;
  totalGain24h: number;
  totalVelocity7d: number;
  versions: VersionFamilyVersion[];
}

export interface WeeklyArtistShare {
  artist: string;
  gain7d: number;
  sharePct: number;
  trackCount: number;
}

export interface WeeklyMover {
  trackId: string;
  songName: string;
  artist: string;
  gain7d: number;
  priorGain7d: number;
  wowDiff: number;
}

export interface WeeklyDigestSummary {
  windowStart: string;
  windowEnd: string;
  totalGain7d: number;
  priorGain7d: number;
  wowPct: number | null;
  artistShares: WeeklyArtistShare[];
  topRisers: WeeklyMover[];
  biggestSlowdowns: WeeklyMover[];
}

export interface ReleaseCohortTrack {
  trackId: string;
  songName: string;
  artist: string;
  language: string;
  albumDate: string | null;
  daysTracked: number;
  day7Streams: number | null;
  day30Streams: number | null;
  latestStreams: number | null;
  belowThreshold: boolean;
  velocity7d: number;
  peakDayGain: number;
  /** Streams keyed by day offset from first observation (0..29) */
  cohortByDay: Array<{ dayIndex: number; streams: number | null }>;
}
