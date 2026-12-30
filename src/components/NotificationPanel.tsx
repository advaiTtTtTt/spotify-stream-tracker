import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ChevronRight,
  Disc3,
  PartyPopper,
  Sparkles,
  Target,
  Zap,
} from "lucide-react";
import {
  ApproachingMilestoneEvent,
  FetchLogRecord,
  MilestoneCrossingEvent,
  RecentUploadEvent,
  TrackAnalytics,
} from "../types/catalog";
import {
  formatDisplayDate,
  formatMilestoneLabel,
  formatNumber,
  formatSigned,
} from "../lib/analytics";

export const SEEN_UPLOADS_STORAGE_KEY = "spotify_new_uploads_seen_v1";
const DISMISSED_MILESTONES_KEY = "spotify_milestone_banner_dismissed_v1";

export function getRecentUploadKey(evt: RecentUploadEvent): string {
  return `${evt.addedDate}:${evt.trackId}`;
}

export function getMilestoneEventKey(evt: MilestoneCrossingEvent): string {
  return `${evt.crossedDate}:${evt.trackId}:${evt.tier}`;
}

export function loadSeenUploadKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_UPLOADS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveSeenUploadKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(SEEN_UPLOADS_STORAGE_KEY, JSON.stringify(Array.from(keys)));
  } catch {
    // Ignore storage quota errors
  }
}

function loadDismissedMilestoneKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_MILESTONES_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

interface NotificationPanelProps {
  latestLog: FetchLogRecord | null;
  todayMajorCrossings: MilestoneCrossingEvent[];
  approachingMajorMilestones: ApproachingMilestoneEvent[];
  recentUploads: RecentUploadEvent[];
  seenUploadKeys: Set<string>;
  trackAnalytics: TrackAnalytics[];
  onMarkUploadsSeen: (events: RecentUploadEvent[]) => void;
  onSelectTrack: (trackId: string) => void;
  onOpenSyncLogs: () => void;
}

export const NotificationPanel: React.FC<NotificationPanelProps> = ({
  latestLog,
  todayMajorCrossings,
  approachingMajorMilestones,
  recentUploads,
  seenUploadKeys,
  trackAnalytics,
  onMarkUploadsSeen,
  onSelectTrack,
  onOpenSyncLogs,
}) => {
  const [open, setOpen] = useState(false);
  const [dismissedMilestones, setDismissedMilestones] = useState<Set<string>>(() =>
    loadDismissedMilestoneKeys()
  );
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const syncIssue = useMemo(() => {
    if (!latestLog) return null;
    if (latestLog.sync_status === "failed" || (latestLog.succeeded === 0 && latestLog.sync_status !== "stale")) {
      return {
        kind: "failed" as const,
        label: `Sync failed (${formatDisplayDate(latestLog.run_date)}): 0/${latestLog.total_tracks} tracks updated`,
      };
    }
    if (latestLog.sync_status === "partial" || latestLog.failed > 0) {
      return {
        kind: "partial" as const,
        label: `Partial sync (${formatDisplayDate(latestLog.run_date)}): ${latestLog.failed} track(s) failed`,
      };
    }
    return null;
  }, [latestLog]);

  const unseenUploads = useMemo(
    () => recentUploads.filter((u) => !seenUploadKeys.has(getRecentUploadKey(u))),
    [recentUploads, seenUploadKeys]
  );

  const unseenMilestones = useMemo(
    () =>
      todayMajorCrossings.filter(
        (evt) => !dismissedMilestones.has(getMilestoneEventKey(evt))
      ),
    [todayMajorCrossings, dismissedMilestones]
  );

  const flaggedTracks = useMemo(
    () =>
      trackAnalytics
        .filter((t) => t.anomalyKind === "spike" || t.anomalyKind === "lag")
        .sort((a, b) => (b.anomalyRatio ?? 0) - (a.anomalyRatio ?? 0))
        .slice(0, 6),
    [trackAnalytics]
  );

  const badgeCount =
    (syncIssue ? 1 : 0) +
    unseenMilestones.length +
    unseenUploads.length +
    approachingMajorMilestones.length;

  const hasUrgentAlert =
    syncIssue !== null || unseenMilestones.length > 0 || unseenUploads.length > 0;

  const handleMarkAllRead = () => {
    if (recentUploads.length > 0) {
      onMarkUploadsSeen(recentUploads);
    }
    if (todayMajorCrossings.length > 0) {
      const next = new Set(dismissedMilestones);
      for (const evt of todayMajorCrossings) {
        next.add(getMilestoneEventKey(evt));
      }
      setDismissedMilestones(next);
      try {
        localStorage.setItem(DISMISSED_MILESTONES_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage errors
      }
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`relative inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
          syncIssue?.kind === "failed"
            ? "border-rose-400/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
            : hasUrgentAlert
            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
            : "border-white/10 bg-[#111724] text-slate-300 hover:border-white/20 hover:text-white"
        }`}
        aria-label="Catalog alerts and notifications"
        title="Unified Alerts: Milestones, New Uploads, Sync Issues & Spikes"
      >
        <Bell
          className={`h-3.5 w-3.5 ${
            syncIssue?.kind === "failed"
              ? "text-rose-300"
              : hasUrgentAlert
              ? "text-[#1ED760]"
              : "text-slate-400"
          }`}
        />
        <span className="hidden sm:inline">Alerts</span>
        <span
          className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
            syncIssue?.kind === "failed"
              ? "bg-rose-400 text-slate-950"
              : badgeCount > 0
              ? "bg-[#1ED760] text-slate-950"
              : "bg-white/10 text-slate-400"
          }`}
        >
          {badgeCount}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 pt-2">
          <div className="w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-[#0E1420] p-3.5 shadow-2xl ring-1 ring-black/50">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#1ED760]" />
                <span className="text-xs font-bold uppercase tracking-wider text-white">
                  Catalog Notifications
                </span>
              </div>
              {(unseenUploads.length > 0 || unseenMilestones.length > 0) && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/15"
                >
                  <CheckCheck className="h-3 w-3" />
                  <span>Mark read</span>
                </button>
              )}
            </div>

            <div className="mt-2.5 max-h-[70vh] space-y-3 overflow-y-auto pr-0.5">
              {/* 1. Sync Failure / Partial Warning */}
              {syncIssue && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenSyncLogs();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                    syncIssue.kind === "failed"
                      ? "border-rose-500/40 bg-rose-950/50 text-rose-200 hover:bg-rose-950/75"
                      : "border-amber-500/40 bg-amber-950/40 text-amber-200 hover:bg-amber-950/65"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span className="truncate font-medium">{syncIssue.label}</span>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-75" />
                </button>
              )}

              {/* 2. Today's 100K+ Milestone Crossings */}
              {todayMajorCrossings.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    <PartyPopper className="h-3.5 w-3.5" />
                    <span>Milestones Crossed Today ({todayMajorCrossings.length})</span>
                  </div>
                  <div className="space-y-1.5">
                    {todayMajorCrossings.map((evt) => {
                      const unseen = !dismissedMilestones.has(getMilestoneEventKey(evt));
                      return (
                        <button
                          key={getMilestoneEventKey(evt)}
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onSelectTrack(evt.trackId);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                            unseen
                              ? "border-emerald-400/35 bg-emerald-950/35 hover:bg-emerald-950/60"
                              : "border-white/5 bg-[#141B2B] hover:border-white/20"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              {evt.songName}
                            </div>
                            <div className="text-[11px] text-emerald-300 tabular-nums">
                              Hit {formatMilestoneLabel(evt.tier)} ({formatNumber(evt.currentStreams)})
                            </div>
                          </div>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 3. Recent Uploads (7d) */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Disc3 className="h-3.5 w-3.5" />
                    <span>Recent Uploads (7d)</span>
                  </span>
                  <span className="text-slate-400 tabular-nums">{recentUploads.length}</span>
                </div>
                {recentUploads.length === 0 ? (
                  <p className="rounded-xl border border-white/5 bg-[#141B2B]/60 py-2.5 text-center text-[11px] text-slate-500">
                    No new songs discovered in the last 7 days.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {recentUploads.slice(0, 6).map((item) => {
                      const isUnseen = !seenUploadKeys.has(getRecentUploadKey(item));
                      return (
                        <button
                          key={item.trackId}
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onSelectTrack(item.trackId);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                            isUnseen
                              ? "border-sky-400/30 bg-sky-950/35 hover:bg-sky-950/55"
                              : "border-white/5 bg-[#141B2B] hover:border-white/20"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {isUnseen && (
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                              )}
                              <span className="truncate text-xs font-semibold text-white">
                                {item.songName}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-slate-400 tabular-nums">
                              {item.albumDate
                                ? formatDisplayDate(item.albumDate, { includeYear: true })
                                : `Added ${formatDisplayDate(item.addedDate)}`}
                              {" • "}
                              {!item.belowThreshold && item.currentStreams !== null
                                ? formatNumber(item.currentStreams)
                                : "< 1,000"}
                            </div>
                          </div>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4. Approaching 100K+ Milestones */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Target className="h-3.5 w-3.5" />
                    <span>Approaching 100K+ Tiers</span>
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    {approachingMajorMilestones.length}
                  </span>
                </div>
                {approachingMajorMilestones.length === 0 ? (
                  <p className="rounded-xl border border-white/5 bg-[#141B2B]/60 py-2.5 text-center text-[11px] text-slate-500">
                    No tracks within 5% or 5,000 streams of a 100K tier.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {approachingMajorMilestones.map((item) => (
                      <button
                        key={`${item.trackId}-${item.targetTier}`}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onSelectTrack(item.trackId);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#141B2B] px-3 py-2 text-left transition hover:border-amber-400/35 hover:bg-[#192338]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-white">
                              {item.songName}
                            </span>
                            <span className="shrink-0 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              → {formatMilestoneLabel(item.targetTier)}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                            {formatNumber(item.streamsRemaining)} left •{" "}
                            {item.estDays !== null ? `~${item.estDays}d` : "ETA —"}
                          </div>
                        </div>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 5. Spike & Lag Signals (vs 14D Median) */}
              {flaggedTracks.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5" />
                      <span>Daily Signals (vs 14D Median)</span>
                    </span>
                    <Sparkles className="h-3 w-3 opacity-70" />
                  </div>
                  <div className="space-y-1.5">
                    {flaggedTracks.map((item) => (
                      <button
                        key={item.track.spotify_track_id}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onSelectTrack(item.track.spotify_track_id);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#141B2B] px-3 py-2 text-left transition hover:border-white/20"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                item.anomalyKind === "spike"
                                  ? "bg-emerald-500/20 text-[#1ED760]"
                                  : "bg-amber-500/20 text-amber-300"
                              }`}
                            >
                              {item.anomalyKind === "spike"
                                ? `Spike ${item.anomalyRatio}x`
                                : "Possible Lag"}
                            </span>
                            <span className="truncate text-xs font-semibold text-white">
                              {item.track.song_name}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                            Today {formatSigned(item.gain24h)} • 14D med ~{item.median14d}/d
                          </div>
                        </div>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
