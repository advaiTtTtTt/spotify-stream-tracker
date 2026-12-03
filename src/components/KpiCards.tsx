import React from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Disc,
  TrendingUp,
  AlertTriangle,
} from "lucide-react";
import { CatalogSummary, FetchLogRecord } from "../types/catalog";
import { formatNumber, formatPct, formatSigned } from "../lib/analytics";

interface KpiCardsProps {
  summary: CatalogSummary;
  latestLog: FetchLogRecord | null;
  onOpenSyncLogs: () => void;
}

export const KpiCards: React.FC<KpiCardsProps> = ({
  summary,
  latestLog,
  onOpenSyncLogs,
}) => {
  const syncTimestamp = latestLog?.created_at
    ? new Date(latestLog.created_at).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : summary.latestSyncDate ?? "No runs yet";

  const syncStatus = latestLog?.sync_status ?? null;
  const isStale = syncStatus === "stale";
  const isFailed =
    syncStatus === "failed" ||
    (latestLog !== null && latestLog.succeeded === 0 && !isStale);
  const syncPartial =
    !isStale &&
    !isFailed &&
    (syncStatus === "partial" || (latestLog ? latestLog.failed > 0 : false));
  const syncAllOk =
    !isStale &&
    !isFailed &&
    !syncPartial &&
    (syncStatus === "updated" ||
      syncStatus === "baseline" ||
      (latestLog ? latestLog.failed === 0 && latestLog.succeeded > 0 : false));

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {/* 1. Total Catalog Streams */}
      <div className="rounded-2xl border border-white/10 bg-[#0D121C] p-5 shadow-lg">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Total Catalog Streams
          </span>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-[#1ED760]">
            <Disc className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3 flex items-baseline gap-2">
          <span className="text-3xl font-bold tracking-tight text-white tabular-nums">
            {formatNumber(summary.totalStreams)}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span className="rounded-md bg-white/5 px-2 py-0.5 text-slate-300 tabular-nums">
            {summary.activeTracksCount} active
          </span>
          {summary.inactiveTracksCount > 0 && (
            <span className="rounded-md bg-slate-800/80 px-2 py-0.5 text-slate-400 tabular-nums">
              {summary.inactiveTracksCount} paused
            </span>
          )}
          {summary.belowThresholdCount > 0 && (
            <span className="rounded-md bg-amber-500/10 px-2 py-0.5 text-amber-300 tabular-nums">
              {summary.belowThresholdCount} &lt;1K
            </span>
          )}
        </div>
      </div>

      {/* 2. Today's Total Gain */}
      <div className="rounded-2xl border border-white/10 bg-[#0D121C] p-5 shadow-lg">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Today&apos;s Total Gain
          </span>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
            <ArrowUpRight className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3 flex items-baseline gap-2.5">
          <span
            className={`text-3xl font-bold tracking-tight tabular-nums ${
              summary.todayGain > 0
                ? "text-[#1ED760]"
                : summary.todayGain < 0
                ? "text-rose-400"
                : "text-slate-200"
            }`}
          >
            {formatSigned(summary.todayGain)}
          </span>
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
              summary.todayGain >= 0
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-rose-500/15 text-rose-300"
            }`}
          >
            {formatPct(summary.todayGainPct)} vs yesterday
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          {summary.latestSyncDate
            ? `Snapshot date: ${summary.latestSyncDate}`
            : "Awaiting first daily snapshot"}
        </p>
      </div>

      {/* 3. 7-Day & 30-Day Growth */}
      <div className="rounded-2xl border border-white/10 bg-[#0D121C] p-5 shadow-lg">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            7-Day &amp; 30-Day Growth
          </span>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-400">
            <TrendingUp className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 divide-x divide-white/10">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              7D Window
            </div>
            <div className="mt-0.5 text-xl font-bold text-white tabular-nums">
              {formatSigned(summary.growth7dStreams)}
            </div>
            <div className="text-xs font-medium text-emerald-400 tabular-nums">
              {formatPct(summary.growth7dPct)}
            </div>
          </div>
          <div className="pl-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              30D Window
            </div>
            <div className="mt-0.5 text-xl font-bold text-white tabular-nums">
              {formatSigned(summary.growth30dStreams)}
            </div>
            <div className="text-xs font-medium text-sky-400 tabular-nums">
              {formatPct(summary.growth30dPct)}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Last Sync Status */}
      <button
        type="button"
        onClick={onOpenSyncLogs}
        className="group rounded-2xl border border-white/10 bg-[#0D121C] p-5 text-left shadow-lg transition hover:border-white/20 hover:bg-[#111725]"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Last Sync Status
          </span>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-300">
            <Clock className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {isStale ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/25">
              <Clock className="h-3.5 w-3.5" />
              Waiting for Spotify refresh
            </span>
          ) : syncAllOk ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-[#1ED760]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {latestLog?.succeeded}/{latestLog?.total_tracks}{" "}
              {syncStatus === "baseline" ? "Baseline" : "Updated"}
            </span>
          ) : syncPartial ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              {latestLog?.succeeded}/{latestLog?.total_tracks} • {latestLog?.failed} Failed
            </span>
          ) : isFailed ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Sync Failed (0/{latestLog?.total_tracks})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300">
              No Sync Logs
            </span>
          )}
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
          <span className="truncate tabular-nums">
            {isStale
              ? `Next retry scheduled • ${syncTimestamp}`
              : syncTimestamp}
          </span>
          <span className="font-medium text-sky-400 group-hover:underline">
            Details →
          </span>
        </div>
      </button>
    </section>
  );
};
