import { createClient, Session, SupabaseClient } from "@supabase/supabase-js";
import {
  CatalogEventRecord,
  CatalogSeriesPoint,
  DailyStreamRecord,
  FetchLogRecord,
  TrackRecord,
} from "../types/catalog";

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? "").trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? "").trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export interface CatalogFetchPayload {
  tracks: TrackRecord[];
  streams: DailyStreamRecord[];
  fetchLogs: FetchLogRecord[];
  events: CatalogEventRecord[];
  precomputedSeries?: CatalogSeriesPoint[];
  loadedFullHistory: boolean;
}

const RECENT_HISTORY_WINDOW_DAYS = 45;

function addDaysUtcIso(baseIso: string, deltaDays: number): string {
  const dt = new Date(`${baseIso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

async function fetchTracksWithFallback(client: SupabaseClient): Promise<TrackRecord[]> {
  const res = await client
    .from("tracks")
    .select("*")
    .order("album_date", { ascending: false, nullsFirst: false })
    .order("spotify_track_id", { ascending: true });

  if (res.error) throw res.error;
  return (res.data ?? []) as TrackRecord[];
}

async function fetchCatalogEventsSafe(
  client: SupabaseClient
): Promise<CatalogEventRecord[]> {
  const res = await client
    .from("catalog_events")
    .select("id,event_date,title,category,spotify_track_id,notes,created_at")
    .order("event_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(200);

  if (!res.error) {
    return (res.data ?? []) as CatalogEventRecord[];
  }

  // Graceful fallback before supabase_migration.sql creates catalog_events
  if (
    res.error.code === "42P01" ||
    res.error.code === "PGRST205" ||
    /catalog_events/i.test(res.error.message)
  ) {
    return [];
  }
  return [];
}

async function fetchPrecomputedDailySeriesSafe(
  client: SupabaseClient
): Promise<CatalogSeriesPoint[] | undefined> {
  const res = await client
    .from("catalog_daily_totals")
    .select("date,total_streams,daily_new_streams,tracks_reporting")
    .order("date", { ascending: true })
    .limit(2000);

  if (res.error || !res.data || res.data.length === 0) {
    return undefined;
  }

  return res.data.map((row) => ({
    date: String(row.date),
    totalStreams: Number(row.total_streams ?? 0),
    dailyNewStreams: Number(row.daily_new_streams ?? 0),
    tracksReporting: Number(row.tracks_reporting ?? 0),
  }));
}

async function fetchPaginatedDailyStreams(
  client: SupabaseClient,
  minDate?: string
): Promise<DailyStreamRecord[]> {
  const allStreams: DailyStreamRecord[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    let query = client
      .from("daily_streams")
      .select(
        "id,spotify_track_id,recorded_date,stream_count,daily_delta,below_threshold,provider,fetched_at"
      )
      .order("recorded_date", { ascending: true })
      .order("id", { ascending: true });

    if (minDate) {
      query = query.gte("recorded_date", minDate);
    }

    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allStreams.push(...(data as DailyStreamRecord[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return allStreams;
}

export async function fetchAllCatalogData(): Promise<CatalogFetchPayload> {
  if (!supabase) {
    throw new Error("Supabase environment variables are not configured.");
  }

  const [tracks, logsRes, events, precomputedSeries] = await Promise.all([
    fetchTracksWithFallback(supabase),
    supabase
      .from("fetch_logs")
      .select("*")
      .order("run_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(30),
    fetchCatalogEventsSafe(supabase),
    fetchPrecomputedDailySeriesSafe(supabase),
  ]);

  if (logsRes.error) throw logsRes.error;

  const useWindowedLoad = Boolean(precomputedSeries && precomputedSeries.length > 0);
  const cutoffDate = useWindowedLoad
    ? addDaysUtcIso(
        precomputedSeries![precomputedSeries!.length - 1].date,
        -RECENT_HISTORY_WINDOW_DAYS
      )
    : undefined;

  const streams = await fetchPaginatedDailyStreams(supabase, cutoffDate);

  return {
    tracks,
    streams,
    fetchLogs: (logsRes.data ?? []) as FetchLogRecord[],
    events,
    precomputedSeries,
    loadedFullHistory: !useWindowedLoad,
  };
}

export async function fetchAllDailyStreams(): Promise<DailyStreamRecord[]> {
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }
  return fetchPaginatedDailyStreams(supabase);
}

export async function fetchTrackFullHistory(
  trackId: string
): Promise<DailyStreamRecord[]> {
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }
  const { data, error } = await supabase
    .from("daily_streams")
    .select(
      "id,spotify_track_id,recorded_date,stream_count,daily_delta,below_threshold,provider,fetched_at"
    )
    .eq("spotify_track_id", trackId)
    .order("recorded_date", { ascending: true })
    .order("id", { ascending: true })
    .limit(2000);

  if (error) throw error;
  return (data ?? []) as DailyStreamRecord[];
}

export async function getAdminSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}

export async function signInAdmin(email: string, password: string): Promise<Session> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    throw new Error(error?.message ?? "Sign in failed.");
  }
  return data.session;
}

export async function signOutAdmin(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function upsertTracksInSupabase(tracks: TrackRecord[]): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("tracks")
    .upsert(tracks, { onConflict: "spotify_track_id" });

  if (!error) return;

  if (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /title_mr|work_id|language/i.test(error.message)
  ) {
    const legacyTracks = tracks.map(({ title_mr: _tm, work_id: _w, language: _l, ...rest }) => rest);
    const retry = await supabase
      .from("tracks")
      .upsert(legacyTracks, { onConflict: "spotify_track_id" });
    if (retry.error) throw retry.error;
    return;
  }

  throw error;
}

export async function createCatalogEventInSupabase(
  event: Omit<CatalogEventRecord, "id" | "created_at">
): Promise<CatalogEventRecord> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase
    .from("catalog_events")
    .insert([event])
    .select("id,event_date,title,category,spotify_track_id,notes,created_at")
    .single();
  if (error) throw error;
  return data as CatalogEventRecord;
}

export async function deleteCatalogEventInSupabase(eventId: number): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.from("catalog_events").delete().eq("id", eventId);
  if (error) throw error;
}
