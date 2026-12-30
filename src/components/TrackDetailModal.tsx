import React, { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Calendar,
  Clock,
  Disc3,
  ExternalLink,
  Pencil,
  TrendingUp,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import {
  CatalogEventRecord,
  DataSourceMode,
  TimeRange,
  TrackAnalytics,
  TrackRecord,
} from "../types/catalog";
import {
  filterSeriesByRange,
  formatCompactNumber,
  formatDisplayDate,
  formatMilestoneLabel,
  formatNumber,
  formatShortDate,
  formatSigned,
} from "../lib/analytics";
import {
  LANGUAGE_LABELS,
  resolveTrackLanguage,
  resolveTrackWorkFamily,
} from "../data/catalogFamilies";

interface TrackDetailModalProps {
  item: TrackAnalytics | null;
  rawTrack?: TrackRecord | null;
  events?: CatalogEventRecord[];
  dataMode: DataSourceMode;
  isAdminSignedIn: boolean;
  loadedFullHistory: boolean;
  onLoadTrackHistory?: (trackId: string) => Promise<void>;
  onSaveTrackMetadata?: (updated: TrackRecord) => Promise<void>;
  onClose: () => void;
}

const RANGES: TimeRange[] = ["7D", "30D", "90D", "ALL"];

export const TrackDetailModal: React.FC<TrackDetailModalProps> = ({
  item,
  rawTrack,
  events = [],
  dataMode,
  isAdminSignedIn,
  loadedFullHistory,
  onLoadTrackHistory,
  onSaveTrackMetadata,
  onClose,
}) => {
  const [range, setRange] = useState<TimeRange>("30D");
  const [editOpen, setEditOpen] = useState(false);
  const [titleMrInput, setTitleMrInput] = useState("");
  const [workIdInput, setWorkIdInput] = useState("");
  const [langInput, setLangInput] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaMsg, setMetaMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setEditOpen(false);
    setMetaMsg(null);
    const source = rawTrack ?? item.track;
    setTitleMrInput(source.title_mr ?? "");
    setWorkIdInput(source.work_id ?? resolveTrackWorkFamily(source)?.workId ?? "");
    setLangInput(source.language ?? resolveTrackLanguage(source));

    if (!loadedFullHistory && onLoadTrackHistory) {
      void onLoadTrackHistory(item.track.spotify_track_id);
    }
  }, [item?.track.spotify_track_id, rawTrack, loadedFullHistory, onLoadTrackHistory]);

  const filteredHistory = useMemo(
    () => (item ? filterSeriesByRange(item.history, range) : []),
    [item, range]
  );

  const visiblePinDates = useMemo(() => {
    if (!item || filteredHistory.length === 0) return [];
    const dates = new Set(filteredHistory.map((p) => p.recorded_date));
    return events.filter(
      (e) =>
        dates.has(e.event_date) &&
        (!e.spotify_track_id || e.spotify_track_id === item.track.spotify_track_id)
    );
  }, [item, events, filteredHistory]);

  if (!item) return null;
  const { track } = item;
  const langCode = resolveTrackLanguage(rawTrack ?? track);
  const family = resolveTrackWorkFamily(rawTrack ?? track);
  const canEditMeta = dataMode === "demo" || isAdminSignedIn;

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveTrackMetadata || !rawTrack) return;
    setSavingMeta(true);
    setMetaMsg(null);
    try {
      await onSaveTrackMetadata({
        ...rawTrack,
        title_mr: titleMrInput.trim() || null,
        work_id: workIdInput.trim() || null,
        language: langInput.trim().toLowerCase() || null,
      });
      setMetaMsg("Saved track metadata.");
      setEditOpen(false);
    } catch (err) {
      setMetaMsg(err instanceof Error ? err.message : "Failed to save metadata.");
    } finally {
      setSavingMeta(false);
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
                  {formatDisplayDate(track.album_date, { includeYear: true })}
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
              <span className="rounded-lg bg-white/5 px-2.5 py-1 uppercase">
                Lang: {LANGUAGE_LABELS[langCode] ?? langCode}
              </span>
              {family && (
                <span className="rounded-lg bg-white/5 px-2.5 py-1 font-mono">
                  Family: {family.workId}
                </span>
              )}
              {item.anomalyKind === "spike" && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 font-semibold text-[#1ED760]">
                  <Zap className="h-3 w-3" />
                  Spike {item.anomalyRatio}x (vs 14D med {item.median14d}/d)
                </span>
              )}
              {item.anomalyKind === "lag" && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-300">
                  <Clock className="h-3 w-3" />
                  Possible Lag (+0 vs ~{item.median14d}/d med)
                </span>
              )}
              {item.anomalyKind === "catchup" && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-300">
                  Catch-up Day ({item.anomalyRatio}x vs 14D med)
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {canEditMeta && onSaveTrackMetadata && rawTrack && (
              <button
                type="button"
                onClick={() => setEditOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#111724] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit Meta</span>
              </button>
            )}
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

        {editOpen && (
          <form
            onSubmit={handleSaveMeta}
            className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-[#111724] p-4 sm:grid-cols-4"
          >
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Marathi Title (title_mr)
              </label>
              <input
                type="text"
                value={titleMrInput}
                onChange={(e) => setTitleMrInput(e.target.value)}
                placeholder="स्वामी..."
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Work Family ID
              </label>
              <input
                type="text"
                value={workIdInput}
                onChange={(e) => setWorkIdInput(e.target.value)}
                placeholder="swami-maun-lahari"
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#07090E] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-emerald-500/50"
              />
            </div>
            <div className="flex flex-col justify-between gap-2">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Language
                </label>
                <select
                  value={langInput}
                  onChange={(e) => setLangInput(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#07090E] px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
                >
                  <option value="mr">Marathi (mr)</option>
                  <option value="hi">Hindi (hi)</option>
                  <option value="gu">Gujarati (gu)</option>
                  <option value="bn">Bengali (bn)</option>
                  <option value="en">English (en)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={savingMeta}
                className="rounded-lg bg-[#1ED760] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {savingMeta ? "Saving..." : "Save"}
              </button>
            </div>
            {metaMsg && (
              <div className="sm:col-span-4 text-xs text-emerald-300">{metaMsg}</div>
            )}
          </form>
        )}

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
              {item.peakDayDelta
                ? formatDisplayDate(item.peakDayDelta.date)
                : "No delta data"}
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
            <div className="mt-0.5 text-xs text-slate-400 tabular-nums">
              14D med: {item.median14d > 0 ? `+${item.median14d}/d` : "—"}
            </div>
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
                      tickFormatter={(v: string) => formatShortDate(v)}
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
                      labelFormatter={(label) => formatDisplayDate(String(label))}
                      formatter={(value: unknown) => [
                        value !== null ? formatNumber(Number(value)) : "< 1,000",
                        "Streams",
                      ]}
                    />
                    {visiblePinDates.map((evt, idx) => (
                      <ReferenceLine
                        key={evt.id ?? `${evt.event_date}-${idx}`}
                        x={evt.event_date}
                        stroke="#F59E0B"
                        strokeDasharray="3 3"
                      />
                    ))}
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
                      tickFormatter={(v: string) => formatShortDate(v)}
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
                      labelFormatter={(label) => formatDisplayDate(String(label))}
                      formatter={(value: unknown) => [
                        formatSigned(Number(value)),
                        "Daily Gain",
                      ]}
                    />
                    {visiblePinDates.map((evt, idx) => (
                      <ReferenceLine
                        key={evt.id ?? `${evt.event_date}-${idx}`}
                        x={evt.event_date}
                        stroke="#F59E0B"
                        strokeDasharray="3 3"
                      />
                    ))}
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
                        <td className="px-3 py-2 text-slate-300">
                          {formatDisplayDate(snap.recorded_date)}
                        </td>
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
