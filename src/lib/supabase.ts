import { createClient, Session, SupabaseClient } from "@supabase/supabase-js";
import { DailyStreamRecord, FetchLogRecord, TrackRecord } from "../types/catalog";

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
}

export async function fetchAllCatalogData(): Promise<CatalogFetchPayload> {
  if (!supabase) {
    throw new Error("Supabase environment variables are not configured.");
  }

  const [tracksRes, logsRes] = await Promise.all([
    supabase
      .from("tracks")
      .select(
        "spotify_track_id,song_name,artist,album,album_date,duration,isrc,initial_popularity,is_active,created_at"
      )
      .order("album_date", { ascending: false, nullsFirst: false }),
    supabase
      .from("fetch_logs")
      .select("*")
      .order("run_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (tracksRes.error) throw tracksRes.error;
  if (logsRes.error) throw logsRes.error;

  // Paginate daily_streams in 1,000-row batches so long-running catalogs never truncate
  const allStreams: DailyStreamRecord[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from("daily_streams")
      .select(
        "id,spotify_track_id,recorded_date,stream_count,daily_delta,below_threshold,provider,fetched_at"
      )
      .order("recorded_date", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;
    allStreams.push(...(data as DailyStreamRecord[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return {
    tracks: (tracksRes.data ?? []) as TrackRecord[],
    streams: allStreams,
    fetchLogs: (logsRes.data ?? []) as FetchLogRecord[],
  };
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
  if (error) throw error;
}

export async function toggleTrackActiveInSupabase(
  spotifyTrackId: string,
  isActive: boolean
): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("tracks")
    .update({ is_active: isActive })
    .eq("spotify_track_id", spotifyTrackId);
  if (error) throw error;
}
