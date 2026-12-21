import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Info } from "lucide-react";
import { buildDemoDataset } from "./lib/demoData";
import { computeCatalogAnalytics } from "./lib/analytics";
import { exportFullHistoryCsv, exportLeaderboardCsv } from "./lib/csv";
import {
  applyDisplayLanguage,
  DISPLAY_LANG_STORAGE_KEY,
  matchesTrackSearch,
} from "./lib/localization";
import {
  DEFAULT_URL_STATE,
  parseInitialDashboardUrlState,
  syncDashboardUrlState,
} from "./lib/urlState";
import {
  fetchAllCatalogData,
  getAdminSession,
  isSupabaseConfigured,
  signInAdmin,
  signOutAdmin,
  upsertTracksInSupabase,
} from "./lib/supabase";
import {
  DailyStreamRecord,
  DataSourceMode,
  DisplayLanguage,
  FetchLogRecord,
  RecentUploadEvent,
  TrackAnalytics,
  TrackRecord,
} from "./types/catalog";
import { Header } from "./components/Header";
import { MilestoneCelebrationBanner } from "./components/MilestoneCelebrationBanner";
import {
  getRecentUploadKey,
  loadSeenUploadKeys,
  NewUploadsBanner,
  saveSeenUploadKeys,
} from "./components/NewUploadsBanner";
import { KpiCards } from "./components/KpiCards";
import { CatalogGrowthChart } from "./components/CatalogGrowthChart";
import { MilestoneTracker } from "./components/MilestoneTracker";
import {
  ActiveFilter,
  SortDirection,
  SortKey,
  TierFilter,
  TrackLeaderboard,
} from "./components/TrackLeaderboard";
import { TrackDetailModal } from "./components/TrackDetailModal";
import { TrackManagementModal } from "./components/TrackManagementModal";
import { SyncLogsModal } from "./components/SyncLogsModal";
import { SetupGuideModal } from "./components/SetupGuideModal";

const DEMO_STORAGE_KEY = "spotify_tracker_demo_tracks_v1";

function loadDemoWithLocalEdits(): {
  tracks: TrackRecord[];
  streams: DailyStreamRecord[];
  fetchLogs: FetchLogRecord[];
} {
  const base = buildDemoDataset();
  try {
    const saved = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!saved) return base;
    const customTracks = JSON.parse(saved) as TrackRecord[];
    if (Array.isArray(customTracks) && customTracks.length > 0) {
      return { ...base, tracks: customTracks };
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
  return base;
}

export function App() {
  const [initialUrlState] = useState(() => parseInitialDashboardUrlState());

  const [dataMode, setDataMode] = useState<DataSourceMode>(
    isSupabaseConfigured ? "supabase" : "demo"
  );
  const [tracks, setTracks] = useState<TrackRecord[]>([]);
  const [streams, setStreams] = useState<DailyStreamRecord[]>([]);
  const [fetchLogs, setFetchLogs] = useState<FetchLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin Supabase auth state
  const [isAdminSignedIn, setIsAdminSignedIn] = useState(false);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);

  // Display language (EN / MR) & URL-synced leaderboard filter/sort state
  const [displayLanguage, setDisplayLanguage] = useState<DisplayLanguage>(
    initialUrlState.displayLanguage
  );
  const [searchQuery, setSearchQuery] = useState(initialUrlState.searchQuery);
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>(
    initialUrlState.activeFilter
  );
  const [tierFilter, setTierFilter] = useState<TierFilter>(
    initialUrlState.tierFilter
  );
  const [sortKey, setSortKey] = useState<SortKey>(initialUrlState.sortKey);
  const [sortDirection, setSortDirection] = useState<SortDirection>(
    initialUrlState.sortDirection
  );

  // Modal state
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(
    initialUrlState.selectedTrackId
  );
  const [seenUploadKeys, setSeenUploadKeys] = useState<Set<string>>(() =>
    loadSeenUploadKeys()
  );
  const [manageOpen, setManageOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

  const loadData = useCallback(async (mode: DataSourceMode) => {
    setErrorMsg(null);
    if (mode === "demo") {
      const demo = loadDemoWithLocalEdits();
      setTracks(demo.tracks);
      setStreams(demo.streams);
      setFetchLogs(demo.fetchLogs);
      return;
    }

    setLoading(true);
    try {
      const payload = await fetchAllCatalogData();
      setTracks(payload.tracks);
      setStreams(payload.streams);
      setFetchLogs(payload.fetchLogs);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to load catalog data from Supabase."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(dataMode);
  }, [dataMode, loadData]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    getAdminSession().then((session) => {
      setIsAdminSignedIn(Boolean(session));
      setAdminEmail(session?.user?.email ?? null);
    });
  }, []);

  useEffect(() => {
    syncDashboardUrlState({
      searchQuery,
      activeFilter,
      tierFilter,
      sortKey,
      sortDirection,
      displayLanguage,
      selectedTrackId,
    });
  }, [
    searchQuery,
    activeFilter,
    tierFilter,
    sortKey,
    sortDirection,
    displayLanguage,
    selectedTrackId,
  ]);

  const handleChangeDisplayLanguage = (lang: DisplayLanguage) => {
    setDisplayLanguage(lang);
    try {
      localStorage.setItem(DISPLAY_LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  };

  const localizedTracks = useMemo(
    () => applyDisplayLanguage(tracks, displayLanguage),
    [tracks, displayLanguage]
  );

  const analytics = useMemo(
    () => computeCatalogAnalytics(localizedTracks, streams),
    [localizedTracks, streams]
  );

  const unseenRecentUploads = useMemo(
    () =>
      analytics.recentUploads.filter(
        (evt) => !seenUploadKeys.has(getRecentUploadKey(evt))
      ),
    [analytics.recentUploads, seenUploadKeys]
  );

  const handleMarkUploadsSeen = useCallback((events: RecentUploadEvent[]) => {
    if (events.length === 0) return;
    setSeenUploadKeys((prev) => {
      const next = new Set(prev);
      for (const evt of events) {
        next.add(getRecentUploadKey(evt));
      }
      saveSeenUploadKeys(next);
      return next;
    });
  }, []);

  const handleSelectTrack = useCallback(
    (trackId: string) => {
      setSelectedTrackId(trackId);
      const matchingUpload = analytics.recentUploads.find(
        (evt) => evt.trackId === trackId
      );
      if (matchingUpload) {
        handleMarkUploadsSeen([matchingUpload]);
      }
    },
    [analytics.recentUploads, handleMarkUploadsSeen]
  );

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = analytics.trackAnalytics.filter((item) => {
      const t = item.track;
      if (activeFilter === "active" && !t.is_active) return false;
      if (activeFilter === "inactive" && t.is_active) return false;

      if (tierFilter === "below_1k") {
        if (!item.belowThreshold && (item.latestStreams ?? 0) >= 1000) return false;
      } else if (tierFilter !== "all") {
        const minTier = Number(tierFilter);
        if ((item.latestStreams ?? 0) < minTier) return false;
      }

      return matchesTrackSearch(t, q);
    });

    const getVal = (row: TrackAnalytics): string | number => {
      switch (sortKey) {
        case "song_name":
          return row.track.song_name.toLowerCase();
        case "artist":
          return row.track.artist.toLowerCase();
        case "album_date":
          return row.track.album_date ?? "";
        case "latestStreams":
          return row.latestStreams ?? -1;
        case "gain24h":
          return row.gain24h;
        case "velocity7d":
          return row.velocity7d;
        case "velocity30d":
          return row.velocity30d;
      }
    };

    return [...filtered].sort((a, b) => {
      const av = getVal(a);
      const bv = getVal(b);
      let cmp = 0;
      if (typeof av === "number" && typeof bv === "number") {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv));
      }
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [analytics.trackAnalytics, searchQuery, activeFilter, tierFilter, sortKey, sortDirection]);

  const handleSortChange = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection(key === "song_name" || key === "artist" ? "asc" : "desc");
    }
  };

  const handleToggleSortDirection = () => {
    setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
  };

  const handleResetFilters = () => {
    setSearchQuery(DEFAULT_URL_STATE.searchQuery);
    setActiveFilter(DEFAULT_URL_STATE.activeFilter);
    setTierFilter(DEFAULT_URL_STATE.tierFilter);
    setSortKey(DEFAULT_URL_STATE.sortKey);
    setSortDirection(DEFAULT_URL_STATE.sortDirection);
  };

  const hasCustomFilters =
    searchQuery.trim() !== DEFAULT_URL_STATE.searchQuery ||
    activeFilter !== DEFAULT_URL_STATE.activeFilter ||
    tierFilter !== DEFAULT_URL_STATE.tierFilter ||
    sortKey !== DEFAULT_URL_STATE.sortKey ||
    sortDirection !== DEFAULT_URL_STATE.sortDirection;

  const selectedTrackItem = useMemo(
    () =>
      selectedTrackId
        ? analytics.trackAnalytics.find(
            (t) => t.track.spotify_track_id === selectedTrackId
          ) ?? null
        : null,
    [analytics.trackAnalytics, selectedTrackId]
  );

  const handleAddOrUpsertTracks = async (incoming: TrackRecord[]) => {
    if (dataMode === "supabase") {
      await upsertTracksInSupabase(incoming);
      await loadData("supabase");
      return;
    }

    setTracks((prev) => {
      const byId = new Map(prev.map((t) => [t.spotify_track_id, t]));
      for (const item of incoming) {
        const existing = byId.get(item.spotify_track_id);
        byId.set(item.spotify_track_id, existing ? { ...existing, ...item } : item);
      }
      const merged = Array.from(byId.values());
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(merged));
      return merged;
    });
  };

  const handleAdminSignIn = async (email: string, password: string) => {
    const session = await signInAdmin(email, password);
    setIsAdminSignedIn(true);
    setAdminEmail(session.user?.email ?? email);
  };

  const handleAdminSignOut = async () => {
    await signOutAdmin();
    setIsAdminSignedIn(false);
    setAdminEmail(null);
  };

  const latestLog = fetchLogs.length > 0 ? fetchLogs[0] : null;

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100">
      <Header
        totalTracks={localizedTracks.length}
        activeTracks={analytics.summary.activeTracksCount}
        dataMode={dataMode}
        supabaseConfigured={isSupabaseConfigured}
        onToggleDataMode={() =>
          setDataMode((m) => (m === "supabase" ? "demo" : "supabase"))
        }
        displayLanguage={displayLanguage}
        onChangeDisplayLanguage={handleChangeDisplayLanguage}
        latestLog={latestLog}
        approachingMajorMilestones={analytics.approachingMajorMilestones}
        recentUploads={analytics.recentUploads}
        seenUploadKeys={seenUploadKeys}
        onMarkUploadsSeen={handleMarkUploadsSeen}
        onSelectTrack={handleSelectTrack}
        loading={loading}
        onRefresh={() => void loadData(dataMode)}
        onOpenManageTracks={() => setManageOpen(true)}
        onOpenSyncLogs={() => setLogsOpen(true)}
        onOpenSetupGuide={() => setSetupOpen(true)}
        onExportLeaderboard={() => exportLeaderboardCsv(filteredAndSortedRows)}
        onExportFullHistory={() => exportFullHistoryCsv(localizedTracks, streams)}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Contextual Info / Error Banner */}
        {dataMode === "demo" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/25 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0 text-sky-400" />
              <span>
                <strong>Local Preview Mode:</strong> Displaying deterministic 90-day analytics for all{" "}
                <strong>{localizedTracks.length} unique tracks</strong> in your catalog seed.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="rounded-lg bg-sky-500/20 px-2.5 py-1 font-semibold text-sky-100 transition hover:bg-sky-500/30"
            >
              Setup Live Supabase →
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setDataMode("demo")}
              className="rounded-lg bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-100 hover:bg-rose-500/30"
            >
              Switch to Demo Mode
            </button>
          </div>
        )}

        {/* Notification Banner for Recently Uploaded/Discovered Tracks */}
        <NewUploadsBanner
          unseenUploads={unseenRecentUploads}
          onSelectTrack={handleSelectTrack}
          onDismissAll={handleMarkUploadsSeen}
        />

        {/* Celebratory Hero Banner for 100K–1M Milestones Crossed Today */}
        <MilestoneCelebrationBanner
          crossings={analytics.todayMajorCrossings}
          onSelectTrack={handleSelectTrack}
        />

        {/* Top KPI Cards */}
        <KpiCards
          summary={analytics.summary}
          latestLog={latestLog}
          onOpenSyncLogs={() => setLogsOpen(true)}
        />

        {/* Sortable Track Leaderboard (Immediately visible below KPIs) */}
        <TrackLeaderboard
          rows={filteredAndSortedRows}
          totalCatalogCount={localizedTracks.length}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          activeFilter={activeFilter}
          onActiveFilterChange={setActiveFilter}
          tierFilter={tierFilter}
          onTierFilterChange={setTierFilter}
          sortKey={sortKey}
          sortDirection={sortDirection}
          onSortChange={handleSortChange}
          onToggleSortDirection={handleToggleSortDirection}
          onResetFilters={handleResetFilters}
          hasCustomFilters={hasCustomFilters}
          recentUploadIds={analytics.recentUploadIds}
          onSelectTrack={handleSelectTrack}
        />

        {/* Catalog Growth Chart (Below Leaderboard) */}
        <CatalogGrowthChart series={analytics.summary.dailySeries} />

        {/* Milestone Tracker & Alerts (Below Chart) */}
        <MilestoneTracker
          recentCrossings={analytics.recentCrossings}
          approachingMilestones={analytics.approachingMilestones}
          onSelectTrack={handleSelectTrack}
        />
      </main>

      {/* Modals */}
      <TrackDetailModal
        item={selectedTrackItem}
        onClose={() => setSelectedTrackId(null)}
      />

      <TrackManagementModal
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        dataMode={dataMode}
        isAdminSignedIn={isAdminSignedIn}
        adminEmail={adminEmail}
        onAdminSignIn={handleAdminSignIn}
        onAdminSignOut={handleAdminSignOut}
        onAddOrUpsertTracks={handleAddOrUpsertTracks}
      />

      <SyncLogsModal
        open={logsOpen}
        onClose={() => setLogsOpen(false)}
        logs={fetchLogs}
      />

      <SetupGuideModal open={setupOpen} onClose={() => setSetupOpen(false)} />
    </div>
  );
}

export default App;
