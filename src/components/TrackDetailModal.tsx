import React, { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Calendar,
  Disc3,
  ExternalLink,
  PauseCircle,
  PlayCircle,
  TrendingUp,
  Trophy,
  X,
} from "lucide-react";
import { TimeRange, TrackAnalytics } from "../types/catalog";
import {
  filterSeriesByRange,
  formatCompactNumber,
  formatMilestoneLabel,
  formatNumber,
  formatSigned,
} from "../lib/analytics";

interface TrackDetailModalProps {
  item: TrackAnalytics | null;
  onClose: () => void;
  onToggleActive: (trackId: string, nextActive: boolean) => Promise<void>;
}

const RANGES: TimeRange[] = ["7D", "30D", "90D", "ALL"];

export const TrackDetailModal: React.FC<TrackDetailModalProps> = ({
  item,
  onClose,
  onToggleActive,
}) => {
  const [range, setRange] = useState<TimeRange>("30D");
  const [toggling, setToggling] = useState(false);

  const filteredHistory = useMemo(
    () => (item ? filterSeriesByRange(item.history, range) : []),
    [item, range]
  );

  if (!item) return null;
  const { track } = item;

  const handleToggle = async () => {
    setToggling(true);
    try {
      await onToggleActive(track.spotify_track_id, !track.is_active);
    } finally {
      setToggling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0B0F17] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-white">{track.song_name}</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  track.is_active
                    ? "bg-emerald-500/15 text-[#1ED760]"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {track.is_active ? "Active" : "Paused"}
              </span>
              {item.belowThreshold && (
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                  &lt; 1K Threshold
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-300">
              {track.artist}
              {track.album ? ` • ${track.album}` : ""}
            </p>

            {/* Metadata Pills */}
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-400">
              <span className="rounded-lg bg-white/5 px-2.5 py-1 font-mono">
                ID: {track.spotify_track_id}
              </span>
              {track.isrc && (
                <span className="rounded-lg bg-white/5 px-2.5 py-1 font-mono">
                  ISRC: {track.isrc}
                </span>
              )}
              {track.album_date && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1 tabular-nums">
                  <Calendar className="h-3.5 w-3.5 text-slate-500" />
                  {track.album_date}
                </span>
              )}
              {track.duration && (
                <span className="rounded-lg bg-white/5 px-2.5 py-1 tabular-nums">
                  Duration: {track.duration}
                </span>
              )}
              {track.initial_popularity !== null && (
                <span className="rounded-lg bg-white/5 px-2.5 py-1 tabular-nums">
                  Seed Popularity: {track.initial_popularity}
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleToggle}
              disabled={toggling}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#111724] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-white/20 disabled:opacity-50"
            >
              {track.is_active ? (
                <>
                  <PauseCircle className="h-3.5 w-3.5 text-amber-400" />
                  <span>Deactivate</span>
                </>
              ) : (
                <>
                  <PlayCircle className="h-3.5 w-3.5 text-[#1ED760]" />
                  <span>Reactivate</span>
                </>
              )}
            </button>
            <a
              href={`https://open.spotify.com/track/${track.spotify_track_id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1ED760] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <span>Spotify</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Summary Metric Cards */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-[#111724] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Disc3 className="h-3.5 w-3.5 text-[#1ED760]" />
              <span>Total Streams</span>
            </div>
            <div className="mt-1.5 text-xl font-bold text-white tabular-nums">
              {!item.belowThreshold && item.latestStreams !== null
                ? formatNumber(item.latestStreams)
                : item.latestStreams && item.latestStreams > 0
                ? `${formatNumber(item.latestStreams)} (<1K)`
                : "< 1,000"}
            </div>
            <div className="mt-0.5 text-xs text-emerald-400 tabular-nums">
              {formatSigned(item.gain24h)} last 24h
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#111724] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              <span>Peak Day Gain</span>
            </div>
            <div className="mt-1.5 text-xl font-bold text-white tabular-nums">
              {item.peakDayDelta ? formatSigned(item.peakDayDelta.delta) : "—"}
            </div>
            <div className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {item.peakDayDelta ? item.peakDayDelta.date : "No delta data"}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#111724] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
              <span>7D Velocity</span>
            </div>
            <div className="mt-1.5 text-xl font-bold text-white tabular-nums">
              +{item.velocity7d}/day
            </div>
            <div className="mt-0.5 text-xs text-slate-400">7-day average</div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#111724] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <TrendingUp className="h-3.5 w-3.5 text-violet-400" />
              <span>30D Velocity</span>
            </div>
            <div className="mt-1.5 text-xl font-bold text-white tabular-nums">
              +{item.velocity30d}/day
            </div>
            <div className="mt-0.5 text-xs text-slate-400">30-day average</div>
          </div>
        </div>

        {/* Milestone Progress Strip */}
        {item.nextMilestone && (
          <div className="mt-4 rounded-xl border border-white/10 bg-[#111724] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-300">
                Milestone Progress:{" "}
                <strong className="text-white">
                  {formatMilestoneLabel(item.currentMilestone)}
                </strong>{" "}
                →{" "}
                <strong className="text-[#1ED760]">
                  {formatMilestoneLabel(item.nextMilestone)}
                </strong>
              </span>
              <span className="text-slate-400 tabular-nums">
                {item.belowThreshold && !item.latestStreams
                  ? "Track below 1,000 visibility threshold"
                  : item.streamsToNext !== null
                  ? `${formatNumber(item.streamsToNext)} streams remaining`
                  : "Track below 1,000 visibility threshold"}
                {item.estDaysToNext !== null &&
                  !(item.belowThreshold && !item.latestStreams) &&
                  ` • ~${item.estDaysToNext} days at 7D pace`}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-[#1ED760]"
                style={{ width: `${item.progressToNextPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Range Switcher for Charts */}
        <div className="mt-5 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Historical Performance</h3>
          <div className="inline-flex rounded-xl border border-white/10 bg-[#07090E] p-1">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  range === r
                    ? "bg-white/15 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {/* Charts */}
        {filteredHistory.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-white/10 bg-[#07090E]/50 p-8 text-center text-xs text-slate-500">
            No historical snapshots recorded for this track yet.
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Cumulative Stream Chart */}
            <div className="rounded-xl border border-white/10 bg-[#111724] p-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Total Stream Count
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={filteredHistory}>
                    <defs>
                      <linearGradient id="trackModalGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1ED760" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#1ED760" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                    <XAxis
                      dataKey="recorded_date"
                      stroke="#64748B"
                      fontSize={10}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v: string) => v.slice(5)}
                    />
                    <YAxis
                      stroke="#64748B"
                      fontSize={10}
                      tickLine={false}
                      axisLine={false}
                      width={44}
                      domain={["auto", "auto"]}
                      tickFormatter={(v: number) => formatCompactNumber(v)}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0B0F17",
                        borderColor: "rgba(255,255,255,0.1)",
                        borderRadius: "10px",
                        fontSize: "12px",
                      }}
                      formatter={(value: unknown) => [
                        value !== null ? formatNumber(Number(value)) : "< 1,000",
                        "Streams",
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="stream_count"
                      stroke="#1ED760"
                      strokeWidth={2}
                      fill="url(#trackModalGrad)"
                      connectNulls
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Daily Gain Bar Chart */}
            <div className="rounded-xl border border-white/10 bg-[#111724] p-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Daily New Streams
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={filteredHistory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                    <XAxis
                      dataKey="recorded_date"
                      stroke="#64748B"
                      fontSize={10}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v: string) => v.slice(5)}
                    />
                    <YAxis
                      stroke="#64748B"
                      fontSize={10}
                      tickLine={false}
                      axisLine={false}
                      width={40}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(255,255,255,0.04)" }}
                      contentStyle={{
                        backgroundColor: "#0B0F17",
                        borderColor: "rgba(255,255,255,0.1)",
                        borderRadius: "10px",
                        fontSize: "12px",
                      }}
                      formatter={(value: unknown) => [
                        formatSigned(Number(value)),
                        "Daily Gain",
                      ]}
                    />
                    <Bar
                      dataKey="daily_delta"
                      fill="#38BDF8"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={24}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* Recent Snapshot Ledger */}
        {item.history.length > 0 && (
          <div className="mt-5">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Recent Daily Snapshots (Latest 10)
            </h4>
            <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#111724]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2 text-right">Total Streams</th>
                    <th className="px-3 py-2 text-right">Daily Gain</th>
                    <th className="px-3 py-2 text-right">Provider</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {[...item.history]
                    .reverse()
                    .slice(0, 10)
                    .map((snap) => (
                      <tr key={snap.recorded_date}>
                        <td className="px-3 py-2 text-slate-300">{snap.recorded_date}</td>
                        <td className="px-3 py-2 text-right font-medium text-white">
                          {!snap.below_threshold && snap.stream_count !== null
                            ? formatNumber(snap.stream_count)
                            : snap.stream_count && snap.stream_count > 0
                            ? `${formatNumber(snap.stream_count)} (<1K)`
                            : "< 1,000"}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-medium ${
                            snap.daily_delta > 0 ? "text-[#1ED760]" : "text-slate-400"
                          }`}
                        >
                          {formatSigned(snap.daily_delta)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-slate-400">
                          {snap.provider}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
