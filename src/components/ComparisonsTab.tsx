import React, { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart2, Globe2, Layers, TrendingDown, TrendingUp } from "lucide-react";
import {
  ReleaseCohortTrack,
  VersionFamilySummary,
  WeeklyDigestSummary,
} from "../types/catalog";
import {
  formatCompactNumber,
  formatDisplayDate,
  formatNumber,
  formatSigned,
} from "../lib/analytics";
import { LANGUAGE_LABELS, LANGUAGE_SHORT_BADGE } from "../data/catalogFamilies";

interface ComparisonsTabProps {
  releaseCohorts: ReleaseCohortTrack[];
  versionFamilies: VersionFamilySummary[];
  weeklyDigest: WeeklyDigestSummary | null;
  loadedFullHistory: boolean;
  loadingFullHistory: boolean;
  onLoadFullHistory: () => Promise<void>;
  onSelectTrack: (trackId: string) => void;
}

const LINE_COLORS = [
  "#1ED760",
  "#38BDF8",
  "#F59E0B",
  "#A78BFA",
  "#F472B6",
  "#34D399",
];

const LANG_COLORS: Record<string, string> = {
  mr: "bg-emerald-500/15 text-[#1ED760] border-emerald-500/30",
  hi: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  gu: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  bn: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  en: "bg-slate-700/60 text-slate-200 border-white/15",
};

export const ComparisonsTab: React.FC<ComparisonsTabProps> = ({
  releaseCohorts,
  versionFamilies,
  weeklyDigest,
  loadedFullHistory,
  loadingFullHistory,
  onLoadFullHistory,
  onSelectTrack,
}) => {
  const [cohortWindow, setCohortWindow] = useState<7 | 30>(7);
  const [customSelectedIds, setCustomSelectedIds] = useState<string[] | null>(null);

  const defaultSelectedIds = useMemo(() => {
    const withDay7Data = releaseCohorts.filter(
      (r) => r.day7Streams !== null && r.day7Streams >= 1000
    );
    const measurable = releaseCohorts.filter(
      (r) => !r.belowThreshold && (r.latestStreams ?? 0) >= 1000
    );
    const source =
      withDay7Data.length >= 2
        ? withDay7Data
        : measurable.length >= 2
        ? measurable
        : releaseCohorts;
    return source.slice(0, 5).map((r) => r.trackId);
  }, [releaseCohorts]);

  const activeCohorts = useMemo(() => {
    const ids = customSelectedIds ?? defaultSelectedIds;
    const picked = releaseCohorts.filter((r) => ids.includes(r.trackId));
    return picked.length > 0 ? picked : releaseCohorts.slice(0, 5);
  }, [releaseCohorts, customSelectedIds, defaultSelectedIds]);

  const toggleCohortTrack = (trackId: string) => {
    const current = customSelectedIds ?? defaultSelectedIds;
    if (current.includes(trackId)) {
      if (current.length > 1) {
        setCustomSelectedIds(current.filter((id) => id !== trackId));
      }
      return;
    }
    setCustomSelectedIds(
      current.length >= 6 ? [...current.slice(1), trackId] : [...current, trackId]
    );
  };

  const chartData = useMemo(() => {
    const rows: Array<Record<string, number | string | null>> = [];
    for (let day = 0; day < cohortWindow; day++) {
      const point: Record<string, number | string | null> = {
        dayLabel: `D${day + 1}`,
      };
      for (const track of activeCohorts) {
        const entry = track.cohortByDay.find((d) => d.dayIndex === day);
        point[track.trackId] = entry ? entry.streams : null;
      }
      rows.push(point);
    }
    return rows;
  }, [activeCohorts, cohortWindow]);

  return (
    <div className="space-y-6">
      {/* 1. First 7 & 30 Days Release Comparison */}
      <section className="rounded-2xl border border-white/10 bg-[#0D121C] p-5 shadow-lg sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <BarChart2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white sm:text-lg">
                Release Cohort Comparison (First 7 &amp; 30 Days)
              </h2>
              <p className="text-xs text-slate-400">
                Compare recent tracks side by side normalized from Day 1 of tracking
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!loadedFullHistory && (
              <button
                type="button"
                disabled={loadingFullHistory}
                onClick={() => void onLoadFullHistory()}
                className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
              >
                {loadingFullHistory ? "Loading history..." : "Load full history"}
              </button>
            )}
            <div className="inline-flex rounded-xl border border-white/10 bg-[#07090E] p-1">
              {([7, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setCohortWindow(days)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    cohortWindow === days
                      ? "bg-[#1ED760] text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  First {days}D
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Selectable recent tracks */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {releaseCohorts.map((r) => {
            const active = activeCohorts.some((a) => a.trackId === r.trackId);
            return (
              <button
                key={r.trackId}
                type="button"
                onClick={() => toggleCohortTrack(r.trackId)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-white/10 bg-[#07090E] text-slate-400 hover:text-white"
                }`}
              >
                {r.songName}
              </button>
            );
          })}
        </div>

        {activeCohorts.length > 0 && (
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis
                  dataKey="dayLabel"
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={(v: number) => formatCompactNumber(v)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B0F17",
                    borderColor: "rgba(255,255,255,0.1)",
                    borderRadius: "10px",
                    fontSize: "12px",
                  }}
                  formatter={(value: unknown, name: string) => [
                    value !== null ? formatNumber(Number(value)) : "—",
                    releaseCohorts.find((r) => r.trackId === name)?.songName ?? name,
                  ]}
                />
                <Legend
                  formatter={(value: string) =>
                    releaseCohorts.find((r) => r.trackId === value)?.songName ?? value
                  }
                  wrapperStyle={{ fontSize: "11px" }}
                />
                {activeCohorts.map((track, idx) => (
                  <Line
                    key={track.trackId}
                    type="monotone"
                    dataKey={track.trackId}
                    stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                    strokeWidth={2}
                    dot={false}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Side-by-side table */}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Track</th>
                <th className="py-2 px-3">Release Date</th>
                <th className="py-2 px-3 text-right">Day 7 Total</th>
                <th className="py-2 px-3 text-right">Day 30 Total</th>
                <th className="py-2 px-3 text-right">7D Avg/Day</th>
                <th className="py-2 pl-3 text-right">Peak Day Gain</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 tabular-nums">
              {releaseCohorts.map((r) => (
                <tr
                  key={r.trackId}
                  onClick={() => onSelectTrack(r.trackId)}
                  className="cursor-pointer transition hover:bg-white/[0.03]"
                >
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                          LANG_COLORS[r.language] ?? LANG_COLORS.en
                        }`}
                      >
                        {LANGUAGE_SHORT_BADGE[r.language] ?? r.language.toUpperCase()}
                      </span>
                      <span className="font-medium text-white">{r.songName}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-400">
                    {r.albumDate
                      ? formatDisplayDate(r.albumDate, { includeYear: true })
                      : "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-200">
                    {r.day7Streams !== null && r.day7Streams > 0
                      ? `${formatNumber(r.day7Streams)}${r.daysTracked < 7 ? ` (${r.daysTracked}d)` : ""}`
                      : r.belowThreshold
                      ? "< 1,000"
                      : "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-200">
                    {r.day30Streams !== null && r.day30Streams > 0
                      ? formatNumber(r.day30Streams)
                      : r.daysTracked < 30
                      ? `${r.daysTracked}d tracked`
                      : "< 1,000"}
                  </td>
                  <td className="py-2.5 px-3 text-right text-sky-300">
                    {r.velocity7d > 0 ? `+${r.velocity7d}/d` : "—"}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-semibold text-[#1ED760]">
                    {r.peakDayGain > 0 ? formatSigned(r.peakDayGain) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Multi-Language Version Families */}
      <section className="rounded-2xl border border-white/10 bg-[#0D121C] p-5 shadow-lg sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-[#1ED760]">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white sm:text-lg">
                Multi-Language Version Families ({versionFamilies.length})
              </h2>
              <p className="text-xs text-slate-400">
                Compare Marathi, Hindi, Gujarati, Bengali, and English releases grouped by{" "}
                <code className="text-slate-300">work_id</code>
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {versionFamilies.map((fam) => (
            <div
              key={fam.workId}
              className="rounded-xl border border-white/10 bg-[#111724] p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 pb-2.5">
                <div>
                  <h3 className="text-sm font-bold text-white">{fam.workTitle}</h3>
                  <div className="text-[11px] font-mono text-slate-400">
                    {fam.workId} • {fam.versions.length} versions
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-sm font-bold text-white">
                    {formatNumber(fam.totalStreams)}
                  </div>
                  <div className="text-[11px] text-[#1ED760]">
                    {formatSigned(fam.totalGain24h)} today
                  </div>
                </div>
              </div>

              <div className="mt-3 space-y-2">
                {fam.versions.map((ver) => {
                  const sharePct =
                    fam.totalStreams > 0 && ver.latestStreams
                      ? Math.round((ver.latestStreams / fam.totalStreams) * 100)
                      : 0;
                  return (
                    <button
                      key={ver.trackId}
                      type="button"
                      onClick={() => onSelectTrack(ver.trackId)}
                      className="w-full rounded-lg border border-white/5 bg-[#0A0E17] px-3 py-2 text-left transition hover:border-white/20"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                              LANG_COLORS[ver.language] ?? LANG_COLORS.en
                            }`}
                          >
                            <Globe2 className="h-2.5 w-2.5" />
                            {LANGUAGE_LABELS[ver.language] ?? ver.language.toUpperCase()}
                          </span>
                          <span className="truncate text-xs font-medium text-white">
                            {ver.songName}
                          </span>
                        </div>
                        <div className="shrink-0 text-right text-xs tabular-nums">
                          <span className="font-semibold text-white">
                            {ver.belowThreshold && !ver.latestStreams
                              ? "< 1K"
                              : formatNumber(ver.latestStreams)}
                          </span>
                          <span className="ml-2 text-[#1ED760]">
                            {ver.gain24h !== 0 ? formatSigned(ver.gain24h) : ""}
                          </span>
                        </div>
                      </div>
                      {fam.totalStreams > 0 && (
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full bg-emerald-400/80"
                              style={{ width: `${Math.max(sharePct, 2)}%` }}
                            />
                          </div>
                          <span className="w-9 text-right text-[10px] text-slate-400 tabular-nums">
                            {sharePct}%
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Weekly Artist Digest Preview */}
      {weeklyDigest && (
        <section className="rounded-2xl border border-white/10 bg-[#0D121C] p-5 shadow-lg sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
            <div>
              <h2 className="text-base font-semibold text-white sm:text-lg">
                Weekly Catalog Digest
              </h2>
              <p className="text-xs text-slate-400 tabular-nums">
                {formatDisplayDate(weeklyDigest.windowStart)} →{" "}
                {formatDisplayDate(weeklyDigest.windowEnd)} • Mirrors Sunday phone alert
              </p>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-lg font-bold text-[#1ED760]">
                {formatSigned(weeklyDigest.totalGain7d)} streams
              </div>
              {weeklyDigest.wowPct !== null && (
                <div className="text-xs text-slate-400">
                  {weeklyDigest.wowPct >= 0 ? "+" : ""}
                  {weeklyDigest.wowPct}% vs prior 7D ({formatNumber(weeklyDigest.priorGain7d)})
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Artist-wise Share */}
            <div className="rounded-xl border border-white/5 bg-[#111724] p-4">
              <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Artist-Wise 7D Share
              </div>
              <div className="space-y-2.5">
                {weeklyDigest.artistShares.map((a) => (
                  <div key={a.artist} className="text-xs">
                    <div className="flex justify-between font-medium text-white tabular-nums">
                      <span className="truncate pr-2">{a.artist}</span>
                      <span>
                        {formatSigned(a.gain7d)} ({a.sharePct}%)
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-sky-400"
                        style={{ width: `${Math.min(100, Math.max(2, a.sharePct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Top Weekly Risers */}
            <div className="rounded-xl border border-white/5 bg-[#111724] p-4">
              <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#1ED760]">
                <TrendingUp className="h-3.5 w-3.5" />
                <span>Top Weekly Risers</span>
              </div>
              <div className="space-y-2">
                {weeklyDigest.topRisers.map((m) => (
                  <button
                    key={m.trackId}
                    type="button"
                    onClick={() => onSelectTrack(m.trackId)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg bg-[#0A0E17] px-3 py-2 text-left text-xs hover:bg-white/5"
                  >
                    <span className="truncate font-medium text-white">{m.songName}</span>
                    <span className="shrink-0 font-semibold text-[#1ED760] tabular-nums">
                      {formatSigned(m.gain7d)}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Biggest Slowdowns */}
            <div className="rounded-xl border border-white/5 bg-[#111724] p-4">
              <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <TrendingDown className="h-3.5 w-3.5" />
                <span>Biggest Slowdowns (vs Prior 7D)</span>
              </div>
              {weeklyDigest.biggestSlowdowns.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  No established tracks slowed down vs prior 7 days.
                </p>
              ) : (
                <div className="space-y-2">
                  {weeklyDigest.biggestSlowdowns.map((m) => (
                    <button
                      key={m.trackId}
                      type="button"
                      onClick={() => onSelectTrack(m.trackId)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg bg-[#0A0E17] px-3 py-2 text-left text-xs hover:bg-white/5"
                    >
                      <span className="truncate font-medium text-white">{m.songName}</span>
                      <span className="shrink-0 font-semibold text-amber-300 tabular-nums">
                        {formatSigned(m.wowDiff)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
