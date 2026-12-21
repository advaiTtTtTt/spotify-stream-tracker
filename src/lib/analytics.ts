import {
  ApproachingMilestoneEvent,
  CatalogSeriesPoint,
  CatalogSummary,
  DailyStreamRecord,
  MAJOR_MILESTONE_TIERS,
  MILESTONE_TIERS,
  MilestoneCrossingEvent,
  MilestoneTier,
  RecentUploadEvent,
  TimeRange,
  TrackAnalytics,
  TrackRecord,
} from "../types/catalog";

const RECENT_UPLOAD_WINDOW_DAYS = 7;

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(Math.round(value));
}

export function formatSigned(value: number): string {
  const rounded = Math.round(value);
  const formatted = new Intl.NumberFormat("en-US").format(Math.abs(rounded));
  if (rounded > 0) return `+${formatted}`;
  if (rounded < 0) return `-${formatted}`;
  return "0";
}

export function formatPct(value: number): string {
  if (!Number.isFinite(value)) return "0.0%";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function formatMilestoneLabel(tier: MilestoneTier | 0): string {
  if (!tier) return "< 1K";
  if (tier >= 1_000_000) {
    const millions = tier / 1_000_000;
    return Number.isInteger(millions) ? `${millions}M` : `${millions.toFixed(1)}M`;
  }
  return `${tier / 1000}K`;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

interface ParsedDateParts {
  year: number;
  monthIndex: number | null;
  day: number | null;
}

function parseDateParts(raw: string): ParsedDateParts | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Parse calendar dates directly so YYYY-MM-DD never shifts backward across negative UTC offsets
  if (!/[T\s]\d{2}:\d{2}/.test(trimmed)) {
    const match = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(trimmed);
    if (match) {
      const year = Number(match[1]);
      const monthNum = match[2] ? Number(match[2]) : null;
      const dayNum = match[3] ? Number(match[3]) : null;
      if (monthNum !== null && (monthNum < 1 || monthNum > 12)) return null;
      if (dayNum !== null && (dayNum < 1 || dayNum > 31)) return null;
      return {
        year,
        monthIndex: monthNum !== null ? monthNum - 1 : null,
        day: dayNum,
      };
    }
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    year: parsed.getFullYear(),
    monthIndex: parsed.getMonth(),
    day: parsed.getDate(),
  };
}

/** Format a date strictly as "14 Dec" (never numeric months). */
export function formatShortDate(raw: string | null | undefined): string {
  if (!raw) return "—";
  const parts = parseDateParts(raw);
  if (!parts) return raw;
  if (parts.monthIndex === null) return String(parts.year);
  const month = SHORT_MONTHS[parts.monthIndex];
  if (parts.day === null) return `${month} ${parts.year}`;
  return `${parts.day} ${month}`;
}

/**
 * Format a date as "14 Dec" (or "14 Dec 2025" when includeYear is requested
 * or when the date is in a different calendar year).
 */
export function formatDisplayDate(
  raw: string | null | undefined,
  options?: { includeYear?: boolean }
): string {
  if (!raw) return "—";
  const parts = parseDateParts(raw);
  if (!parts) return raw;
  if (parts.monthIndex === null) return String(parts.year);

  const month = SHORT_MONTHS[parts.monthIndex];
  if (parts.day === null) return `${month} ${parts.year}`;

  const currentYear = new Date().getFullYear();
  const showYear = Boolean(options?.includeYear) || parts.year !== currentYear;
  return showYear
    ? `${parts.day} ${month} ${parts.year}`
    : `${parts.day} ${month}`;
}

/** Format an ISO sync timestamp in local time as "14 Dec, 06:28 AM". */
export function formatSyncTimestamp(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return "";
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return isoTimestamp;
  const datePart = `${dt.getDate()} ${SHORT_MONTHS[dt.getMonth()]}`;
  const timePart = dt.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${datePart}, ${timePart}`;
}

export function isMajorMilestoneTier(tier: MilestoneTier): boolean {
  return (MAJOR_MILESTONE_TIERS as readonly number[]).includes(tier);
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function toLocalIsoCalendarDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return null;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function computeWindowVelocity(
  history: DailyStreamRecord[],
  latestDate: string,
  windowDays: number
): number {
  if (history.length <= 1) return 0;
  const cutoff = addDaysIso(latestDate, -(windowDays - 1));
  const baselineDate = history[0].recorded_date;

  // Exclude the very first baseline snapshot when its delta is 0 and newer days exist
  const relevant = history.filter(
    (row) =>
      row.recorded_date >= cutoff &&
      !(row.recorded_date === baselineDate && row.daily_delta === 0)
  );
  if (relevant.length === 0) return 0;

  const totalDelta = relevant.reduce((sum, row) => sum + (row.daily_delta || 0), 0);
  return Number((totalDelta / relevant.length).toFixed(1));
}

export function getMilestoneBounds(streams: number | null): {
  currentMilestone: MilestoneTier | 0;
  nextMilestone: MilestoneTier | null;
  progressToNextPct: number;
  streamsToNext: number | null;
} {
  if (streams === null) {
    return {
      currentMilestone: 0,
      nextMilestone: 1000,
      progressToNextPct: 0,
      streamsToNext: null,
    };
  }

  let currentMilestone: MilestoneTier | 0 = 0;
  let nextMilestone: MilestoneTier | null = null;

  for (const tier of MILESTONE_TIERS) {
    if (streams >= tier) {
      currentMilestone = tier;
    } else {
      nextMilestone = tier;
      break;
    }
  }

  if (nextMilestone === null) {
    return {
      currentMilestone,
      nextMilestone: null,
      progressToNextPct: 100,
      streamsToNext: 0,
    };
  }

  const progressToNextPct = Math.min(100, Math.max(0, (streams / nextMilestone) * 100));
  return {
    currentMilestone,
    nextMilestone,
    progressToNextPct: Number(progressToNextPct.toFixed(1)),
    streamsToNext: nextMilestone - streams,
  };
}

export interface ComputedCatalogAnalytics {
  summary: CatalogSummary;
  trackAnalytics: TrackAnalytics[];
  recentCrossings: MilestoneCrossingEvent[];
  todayMajorCrossings: MilestoneCrossingEvent[];
  approachingMilestones: ApproachingMilestoneEvent[];
  approachingMajorMilestones: ApproachingMilestoneEvent[];
  recentUploads: RecentUploadEvent[];
  recentUploadIds: Set<string>;
}

export function computeCatalogAnalytics(
  tracks: TrackRecord[],
  streams: DailyStreamRecord[],
  nowDate: Date = new Date()
): ComputedCatalogAnalytics {
  const historyByTrack = new Map<string, DailyStreamRecord[]>();
  const allDatesSet = new Set<string>();

  for (const row of streams) {
    allDatesSet.add(row.recorded_date);
    const list = historyByTrack.get(row.spotify_track_id) ?? [];
    list.push(row);
    historyByTrack.set(row.spotify_track_id, list);
  }

  const sortedDates = Array.from(allDatesSet).sort();
  const latestCatalogDate =
    sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : null;

  // Build daily catalog series using carry-forward for isolated missing fetches
  const trackMap = new Map(tracks.map((t) => [t.spotify_track_id, t]));
  const streamsByDate = new Map<string, DailyStreamRecord[]>();
  for (const row of streams) {
    const arr = streamsByDate.get(row.recorded_date) ?? [];
    arr.push(row);
    streamsByDate.set(row.recorded_date, arr);
  }

  const carryForwardStreams = new Map<string, number>();
  const dailySeries: CatalogSeriesPoint[] = [];

  for (const date of sortedDates) {
    const dayRows = streamsByDate.get(date) ?? [];
    let dailyNewStreams = 0;

    for (const row of dayRows) {
      if (!trackMap.has(row.spotify_track_id)) continue;
      if (row.stream_count !== null && row.stream_count !== undefined) {
        carryForwardStreams.set(row.spotify_track_id, row.stream_count);
      }
      dailyNewStreams += row.daily_delta || 0;
    }

    let totalStreams = 0;
    for (const val of carryForwardStreams.values()) {
      totalStreams += val;
    }

    dailySeries.push({
      date,
      totalStreams,
      dailyNewStreams,
      tracksReporting: dayRows.length,
    });
  }

  // Per-track analytics + milestone crossings
  const recentCrossings: MilestoneCrossingEvent[] = [];
  const todayMajorCrossings: MilestoneCrossingEvent[] = [];
  const approachingMilestones: ApproachingMilestoneEvent[] = [];
  const approachingMajorMilestones: ApproachingMilestoneEvent[] = [];
  const recentCrossingCutoff = latestCatalogDate
    ? addDaysIso(latestCatalogDate, -14)
    : null;

  const trackAnalytics: TrackAnalytics[] = tracks.map((track) => {
    const history = (historyByTrack.get(track.spotify_track_id) ?? []).sort((a, b) =>
      a.recorded_date.localeCompare(b.recorded_date)
    );

    const latestSnapshot = history.length > 0 ? history[history.length - 1] : null;
    const latestStreams = latestSnapshot?.stream_count ?? null;
    const belowThreshold =
      latestSnapshot?.below_threshold ?? (latestStreams !== null && latestStreams < 1000);
    const latestDate = latestSnapshot?.recorded_date ?? null;
    const gain24h = latestSnapshot?.daily_delta ?? 0;

    const velocity7d = latestDate
      ? computeWindowVelocity(history, latestDate, 7)
      : 0;
    const velocity30d = latestDate
      ? computeWindowVelocity(history, latestDate, 30)
      : 0;

    let peakDayDelta: { date: string; delta: number } | null = null;
    for (const point of history) {
      if (
        point.daily_delta > 0 &&
        (!peakDayDelta || point.daily_delta > peakDayDelta.delta)
      ) {
        peakDayDelta = { date: point.recorded_date, delta: point.daily_delta };
      }
    }

    // Build 14-point sparkline using stream_count (or 0 for below_threshold)
    const sparkSlice = history.slice(-14);
    const sparkline = sparkSlice.map((s) => s.stream_count ?? 0);

    const { currentMilestone, nextMilestone, progressToNextPct, streamsToNext } =
      getMilestoneBounds(latestStreams);

    const estDaysToNext =
      streamsToNext !== null && streamsToNext > 0 && velocity7d > 0
        ? Math.ceil(streamsToNext / velocity7d)
        : null;

    // Detect milestone crossings within recent lookback window & major 100K+ crossings today
    if (recentCrossingCutoff && history.length >= 2) {
      for (let i = 1; i < history.length; i++) {
        const prevCount = history[i - 1].stream_count ?? 0;
        const currCount = history[i].stream_count;
        const currDate = history[i].recorded_date;
        if (currCount === null) continue;

        for (const tier of MILESTONE_TIERS) {
          if (prevCount < tier && currCount >= tier) {
            const event: MilestoneCrossingEvent = {
              trackId: track.spotify_track_id,
              songName: track.song_name,
              artist: track.artist,
              tier,
              crossedDate: currDate,
              currentStreams: latestStreams ?? currCount,
            };
            if (currDate >= recentCrossingCutoff) {
              recentCrossings.push(event);
            }
            if (
              latestCatalogDate &&
              currDate === latestCatalogDate &&
              isMajorMilestoneTier(tier)
            ) {
              todayMajorCrossings.push(event);
            }
          }
        }
      }
    }

    // Approaching milestone: within 10% of next tier (90% <= progress < 100%)
    if (
      latestStreams !== null &&
      nextMilestone !== null &&
      streamsToNext !== null &&
      streamsToNext > 0
    ) {
      const approachingItem: ApproachingMilestoneEvent = {
        trackId: track.spotify_track_id,
        songName: track.song_name,
        artist: track.artist,
        currentStreams: latestStreams,
        targetTier: nextMilestone,
        progressPct: progressToNextPct,
        streamsRemaining: streamsToNext,
        velocity7d,
        estDays: estDaysToNext,
      };

      if (latestStreams >= nextMilestone * 0.9) {
        approachingMilestones.push(approachingItem);
      }

      // Top-right alert bell: tracks approaching a 100K multiple (within 5% or 5,000 streams)
      if (
        isMajorMilestoneTier(nextMilestone) &&
        (latestStreams >= nextMilestone * 0.95 || streamsToNext <= 5000)
      ) {
        approachingMajorMilestones.push(approachingItem);
      }
    }

    return {
      track,
      latestStreams,
      belowThreshold,
      latestDate,
      gain24h,
      velocity7d,
      velocity30d,
      peakDayDelta,
      sparkline,
      history,
      currentMilestone,
      nextMilestone,
      progressToNextPct,
      streamsToNext,
      estDaysToNext,
    };
  });

  // Sort milestone lists most-relevant first
  recentCrossings.sort(
    (a, b) =>
      b.crossedDate.localeCompare(a.crossedDate) || b.tier - a.tier
  );
  todayMajorCrossings.sort((a, b) => b.tier - a.tier || b.currentStreams - a.currentStreams);
  approachingMilestones.sort((a, b) => b.progressPct - a.progressPct);
  approachingMajorMilestones.sort((a, b) => a.streamsRemaining - b.streamsRemaining);

  // Catalog KPI calculations
  const latestPoint =
    dailySeries.length > 0 ? dailySeries[dailySeries.length - 1] : null;
  const prevPoint =
    dailySeries.length > 1 ? dailySeries[dailySeries.length - 2] : null;

  const totalStreams = latestPoint?.totalStreams ?? 0;
  const todayGain = latestPoint?.dailyNewStreams ?? 0;
  const yesterdayTotal = prevPoint?.totalStreams ?? 0;
  const todayGainPct =
    yesterdayTotal > 0 ? (todayGain / yesterdayTotal) * 100 : 0;

  const computePeriodGrowth = (days: number): { streams: number; pct: number } => {
    if (!latestCatalogDate || dailySeries.length === 0) {
      return { streams: 0, pct: 0 };
    }
    const startDate = addDaysIso(latestCatalogDate, -(days - 1));
    const windowPoints = dailySeries.filter((p) => p.date >= startDate);
    const gained = windowPoints.reduce((acc, p) => acc + p.dailyNewStreams, 0);

    const priorIndex = dailySeries.findIndex((p) => p.date >= startDate) - 1;
    const baseTotal =
      priorIndex >= 0
        ? dailySeries[priorIndex].totalStreams
        : Math.max(0, totalStreams - gained);

    const pct = baseTotal > 0 ? (gained / baseTotal) * 100 : 0;
    return { streams: gained, pct };
  };

  const g7 = computePeriodGrowth(7);
  const g30 = computePeriodGrowth(30);

  const activeTracksCount = tracks.filter((t) => t.is_active).length;
  const inactiveTracksCount = tracks.length - activeTracksCount;
  const belowThresholdCount = trackAnalytics.filter((t) => t.belowThreshold).length;

  const todayLocalIso = toLocalIsoCalendarDate(nowDate.toISOString()) ?? new Date().toISOString().slice(0, 10);
  const recentUploadCutoff = addDaysIso(todayLocalIso, -RECENT_UPLOAD_WINDOW_DAYS);
  const recentUploads: RecentUploadEvent[] = [];
  const recentUploadIds = new Set<string>();

  for (const item of trackAnalytics) {
    if (!item.track.is_active) continue;
    const addedDate =
      toLocalIsoCalendarDate(item.track.created_at) ??
      toLocalIsoCalendarDate(item.track.album_date);
    if (!addedDate || addedDate < recentUploadCutoff) continue;

    recentUploadIds.add(item.track.spotify_track_id);
    recentUploads.push({
      trackId: item.track.spotify_track_id,
      songName: item.track.song_name,
      artist: item.track.artist,
      album: item.track.album,
      albumDate: item.track.album_date,
      addedDate,
      currentStreams: item.latestStreams,
      belowThreshold: item.belowThreshold,
    });
  }

  recentUploads.sort(
    (a, b) =>
      b.addedDate.localeCompare(a.addedDate) ||
      (b.albumDate ?? "").localeCompare(a.albumDate ?? "") ||
      a.songName.localeCompare(b.songName)
  );

  return {
    summary: {
      totalStreams,
      todayGain,
      todayGainPct,
      growth7dStreams: g7.streams,
      growth7dPct: g7.pct,
      growth30dStreams: g30.streams,
      growth30dPct: g30.pct,
      activeTracksCount,
      inactiveTracksCount,
      belowThresholdCount,
      latestSyncDate: latestCatalogDate,
      dailySeries,
    },
    trackAnalytics,
    recentCrossings,
    todayMajorCrossings,
    approachingMilestones,
    approachingMajorMilestones,
    recentUploads,
    recentUploadIds,
  };
}

export function filterSeriesByRange<T extends { date?: string; recorded_date?: string }>(
  points: T[],
  range: TimeRange
): T[] {
  if (range === "ALL" || points.length === 0) return points;
  const getDate = (p: T) => p.date ?? p.recorded_date ?? "";
  const latest = getDate(points[points.length - 1]);
  if (!latest) return points;

  const daysMap: Record<Exclude<TimeRange, "ALL">, number> = {
    "7D": 7,
    "30D": 30,
    "90D": 90,
  };
  const cutoff = addDaysIso(latest, -(daysMap[range] - 1));
  return points.filter((p) => getDate(p) >= cutoff);
}
