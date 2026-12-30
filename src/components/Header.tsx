import React, { useState, useRef, useEffect } from "react";
import {
  ChevronDown,
  Database,
  Download,
  FileSpreadsheet,
  FolderPlus,
  History,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import {
  ApproachingMilestoneEvent,
  DataSourceMode,
  DisplayLanguage,
  FetchLogRecord,
  MilestoneCrossingEvent,
  RecentUploadEvent,
  TrackAnalytics,
} from "../types/catalog";
import { NotificationPanel } from "./NotificationPanel";

interface HeaderProps {
  totalTracks: number;
  activeTracks: number;
  dataMode: DataSourceMode;
  supabaseConfigured: boolean;
  onToggleDataMode: () => void;
  displayLanguage: DisplayLanguage;
  onChangeDisplayLanguage: (lang: DisplayLanguage) => void;
  latestLog: FetchLogRecord | null;
  todayMajorCrossings: MilestoneCrossingEvent[];
  approachingMajorMilestones: ApproachingMilestoneEvent[];
  recentUploads: RecentUploadEvent[];
  seenUploadKeys: Set<string>;
  trackAnalytics: TrackAnalytics[];
  onMarkUploadsSeen: (events: RecentUploadEvent[]) => void;
  onSelectTrack: (trackId: string) => void;
  loading: boolean;
  onRefresh: () => void;
  onOpenManageTracks: () => void;
  onOpenSyncLogs: () => void;
  onOpenSetupGuide: () => void;
  onExportLeaderboard: () => void;
  onExportFullHistory: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  totalTracks,
  activeTracks,
  dataMode,
  supabaseConfigured,
  onToggleDataMode,
  displayLanguage,
  onChangeDisplayLanguage,
  latestLog,
  todayMajorCrossings,
  approachingMajorMilestones,
  recentUploads,
  seenUploadKeys,
  trackAnalytics,
  onMarkUploadsSeen,
  onSelectTrack,
  loading,
  onRefresh,
  onOpenManageTracks,
  onOpenSyncLogs,
  onOpenSetupGuide,
  onExportLeaderboard,
  onExportFullHistory,
}) => {
  const [exportOpen, setExportOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const hasSyncErrors = (latestLog?.failed ?? 0) > 0;

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07090E]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Brand & Catalog Title */}
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-black ring-1 ring-white/15 shadow-md">
            <img
              src="/logo.png"
              alt="Swami Maun Lahari Logo"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                Spotify Stream Tracker
              </h1>
              <span className="inline-flex items-center rounded-full bg-white/5 px-2.5 py-0.5 text-xs font-medium text-slate-300 ring-1 ring-white/10 tabular-nums">
                {activeTracks}/{totalTracks} Tracks
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Swami Maun Lahari &amp; Guru Prasad Catalog • Daily Automated Analytics
            </p>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Pill */}
          {supabaseConfigured ? (
            <button
              onClick={onToggleDataMode}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#111724] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:bg-[#161E2E]"
              title="Switch between Live Supabase and Local Demo Preview"
            >
              <Database
                className={`h-3.5 w-3.5 ${
                  dataMode === "supabase" ? "text-[#1ED760]" : "text-amber-400"
                }`}
              />
              <span>{dataMode === "supabase" ? "Live Supabase" : "Demo Preview"}</span>
            </button>
          ) : (
            <button
              onClick={onOpenSetupGuide}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Demo Mode • Connect Supabase</span>
            </button>
          )}

          {/* Sync Logs */}
          <button
            onClick={onOpenSyncLogs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#111724] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-white/20 hover:bg-[#161E2E]"
          >
            <History className="h-3.5 w-3.5 text-sky-400" />
            <span>Sync Logs</span>
            {hasSyncErrors && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-semibold text-amber-300">
                {latestLog?.failed}
              </span>
            )}
          </button>

          {/* Track Management */}
          <button
            onClick={onOpenManageTracks}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#111724] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-white/20 hover:bg-[#161E2E]"
          >
            <FolderPlus className="h-3.5 w-3.5 text-emerald-400" />
            <span>Manage Tracks</span>
          </button>

          {/* Export Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setExportOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-[#1ED760] transition hover:bg-emerald-500/25"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-75" />
            </button>

            {exportOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-xl border border-white/10 bg-[#111724] p-1.5 shadow-2xl">
                <button
                  onClick={() => {
                    onExportLeaderboard();
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-white/5"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                  <div>
                    <div className="font-medium">Current Analytics Table</div>
                    <div className="text-[11px] text-slate-400">
                      Totals, 24h gain, 7D/30D velocity
                    </div>
                  </div>
                </button>
                <button
                  onClick={() => {
                    onExportFullHistory();
                    setExportOpen(false);
                  }}
                  className="mt-0.5 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-white/5"
                >
                  <History className="h-4 w-4 text-sky-400" />
                  <div>
                    <div className="font-medium">Full Historical Snapshots</div>
                    <div className="text-[11px] text-slate-400">
                      Every daily row across all tracks
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {dataMode === "supabase" && (
            <button
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#111724] p-1.5 text-slate-300 transition hover:border-white/20 hover:text-white disabled:opacity-50"
              title="Refresh from Supabase"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-emerald-400" : ""}`} />
            </button>
          )}

          {/* 1-Click EN / MR Title Toggle */}
          <div
            className="inline-flex items-center rounded-lg border border-white/10 bg-[#0B0F17] p-0.5 text-xs"
            role="group"
            aria-label="Track title display language"
            title="Switch track titles between English (CSV) and Marathi (Devanagari)"
          >
            <button
              type="button"
              onClick={() => onChangeDisplayLanguage("en")}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                displayLanguage === "en"
                  ? "bg-[#1ED760] text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onChangeDisplayLanguage("mr")}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                displayLanguage === "mr"
                  ? "bg-[#1ED760] text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              MR
            </button>
          </div>

          {/* Unified Notification Panel */}
          <NotificationPanel
            latestLog={latestLog}
            todayMajorCrossings={todayMajorCrossings}
            approachingMajorMilestones={approachingMajorMilestones}
            recentUploads={recentUploads}
            seenUploadKeys={seenUploadKeys}
            trackAnalytics={trackAnalytics}
            onMarkUploadsSeen={onMarkUploadsSeen}
            onSelectTrack={onSelectTrack}
            onOpenSyncLogs={onOpenSyncLogs}
          />
        </div>
      </div>
    </header>
  );
};
