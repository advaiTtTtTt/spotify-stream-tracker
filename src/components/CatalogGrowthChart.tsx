import React, { useMemo, useState } from "react";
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
import { BarChart3, Flag, LineChart, Plus } from "lucide-react";
import {
  CatalogEventRecord,
  CatalogSeriesPoint,
  ChartMetricMode,
  EventCategory,
  TimeRange,
} from "../types/catalog";
import {
  filterSeriesByRange,
  formatCompactNumber,
  formatDisplayDate,
  formatNumber,
  formatShortDate,
  formatSigned,
} from "../lib/analytics";
import { getCategoryStyle } from "./EventPinModal";

interface CatalogGrowthChartProps {
  series: CatalogSeriesPoint[];
  events?: CatalogEventRecord[];
  onOpenPinModal?: () => void;
}

const PIN_STROKE: Record<EventCategory, string> = {
  playlist: "#1ED760",
  video: "#38BDF8",
  festival: "#F59E0B",
  release: "#A78BFA",
  other: "#94A3B8",
};

const RANGES: TimeRange[] = ["7D", "30D", "90D", "ALL"];

export const CatalogGrowthChart: React.FC<CatalogGrowthChartProps> = ({
  series,
  events = [],
  onOpenPinModal,
}) => {
  const [range, setRange] = useState<TimeRange>("30D");
  const [metricMode, setMetricMode] = useState<ChartMetricMode>("cumulative");

  const filtered = useMemo(
    () => filterSeriesByRange(series, range),
    [series, range]
  );

  const visibleEvents = useMemo(() => {
    if (filtered.length === 0 || events.length === 0) return [];
    const visibleDates = new Set(filtered.map((p) => p.date));
    return events.filter((e) => visibleDates.has(e.event_date));
  }, [events, filtered]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CatalogEventRecord[]>();
    for (const evt of visibleEvents) {
      const arr = map.get(evt.event_date) ?? [];
      arr.push(evt);
      map.set(evt.event_date, arr);
    }
    return map;
  }, [visibleEvents]);

  const periodDelta = useMemo(() => {
    if (filtered.length === 0) return 0;
    return filtered.reduce((acc, p) => acc + p.dailyNewStreams, 0);
  }, [filtered]);

  return (
    <section className="rounded-2xl border border-white/10 bg-[#0D121C] p-5 shadow-lg sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-white sm:text-lg">
            Catalog Stream Growth
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {metricMode === "cumulative"
              ? "Cumulative total stream count across active catalog"
              : "Daily net new streams added across all tracked songs"}{" "}
            {filtered.length > 0 && (
              <span className="ml-1 font-semibold text-emerald-400 tabular-nums">
                ({formatSigned(periodDelta)} in window)
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Metric Mode Toggle */}
          <div className="inline-flex rounded-xl border border-white/10 bg-[#07090E] p-1">
            <button
              type="button"
              onClick={() => setMetricMode("cumulative")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                metricMode === "cumulative"
                  ? "bg-[#1ED760] text-slate-950 font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <LineChart className="h-3.5 w-3.5" />
              <span>Cumulative</span>
            </button>
            <button
              type="button"
              onClick={() => setMetricMode("daily")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                metricMode === "daily"
                  ? "bg-sky-400 text-slate-950 font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Daily New</span>
            </button>
          </div>

          {/* Range Toggles */}
          <div className="inline-flex rounded-xl border border-white/10 bg-[#07090E] p-1">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  range === r
                    ? "bg-white/15 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          {onOpenPinModal && (
            <button
              type="button"
              onClick={onOpenPinModal}
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-amber-400/40 hover:text-amber-200"
              title="Pin playlist adds, YouTube releases, or festivals onto the chart"
            >
              <Flag className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">Pin Event</span>
              <Plus className="h-3 w-3 opacity-70" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-5 h-72 w-full sm:h-80">
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-[#07090E]/50 text-center">
            <p className="text-sm font-medium text-slate-300">
              No daily stream snapshots recorded yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Run <code className="text-slate-300">scripts/fetch_streams.py</code> or trigger the GitHub Actions workflow to populate history.
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {metricMode === "cumulative" ? (
              <AreaChart
                data={filtered}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="catalogStreamGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1ED760" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#1ED760" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis
                  dataKey="date"
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={24}
                  tickFormatter={(val: string) => formatShortDate(val)}
                />
                <YAxis
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={56}
                  domain={["auto", "auto"]}
                  tickFormatter={(val: number) => formatCompactNumber(val)}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const point = payload[0].payload as CatalogSeriesPoint;
                    return (
                      <div className="rounded-xl border border-white/10 bg-[#0B0F17]/95 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur">
                        <div className="font-semibold text-white">
                          {formatDisplayDate(point.date)}
                        </div>
                        <div className="mt-1.5 space-y-1 tabular-nums">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-400">Total Streams:</span>
                            <span className="font-semibold text-[#1ED760]">
                              {formatNumber(point.totalStreams)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-400">Daily Gain:</span>
                            <span className="font-medium text-sky-300">
                              {formatSigned(point.dailyNewStreams)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-400">Reporting Tracks:</span>
                            <span className="text-slate-300">{point.tracksReporting}</span>
                          </div>
                          {(eventsByDate.get(point.date) ?? []).map((evt, idx) => (
                            <div
                              key={evt.id ?? idx}
                              className="mt-1 border-t border-white/10 pt-1 text-[11px] text-amber-300"
                            >
                              📌 [{evt.category}] {evt.title}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }}
                />
                {visibleEvents.map((evt, idx) => (
                  <ReferenceLine
                    key={evt.id ?? `${evt.event_date}-${idx}`}
                    x={evt.event_date}
                    stroke={PIN_STROKE[evt.category] ?? "#F59E0B"}
                    strokeDasharray="4 4"
                    strokeOpacity={0.75}
                  />
                ))}
                <Area
                  type="monotone"
                  dataKey="totalStreams"
                  stroke="#1ED760"
                  strokeWidth={2.25}
                  fill="url(#catalogStreamGradient)"
                  activeDot={{ r: 5, fill: "#1ED760", stroke: "#07090E", strokeWidth: 2 }}
                />
              </AreaChart>
            ) : (
              <BarChart
                data={filtered}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis
                  dataKey="date"
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={24}
                  tickFormatter={(val: string) => formatShortDate(val)}
                />
                <YAxis
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                  tickFormatter={(val: number) => formatCompactNumber(val)}
                />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.04)" }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const point = payload[0].payload as CatalogSeriesPoint;
                    return (
                      <div className="rounded-xl border border-white/10 bg-[#0B0F17]/95 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur">
                        <div className="font-semibold text-white">
                          {formatDisplayDate(point.date)}
                        </div>
                        <div className="mt-1.5 space-y-1 tabular-nums">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-400">New Streams:</span>
                            <span className="font-semibold text-sky-400">
                              {formatSigned(point.dailyNewStreams)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-400">Catalog Total:</span>
                            <span className="text-slate-200">
                              {formatNumber(point.totalStreams)}
                            </span>
                          </div>
                          {(eventsByDate.get(point.date) ?? []).map((evt, idx) => (
                            <div
                              key={evt.id ?? idx}
                              className="mt-1 border-t border-white/10 pt-1 text-[11px] text-amber-300"
                            >
                              📌 [{evt.category}] {evt.title}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }}
                />
                {visibleEvents.map((evt, idx) => (
                  <ReferenceLine
                    key={evt.id ?? `${evt.event_date}-${idx}`}
                    x={evt.event_date}
                    stroke={PIN_STROKE[evt.category] ?? "#F59E0B"}
                    strokeDasharray="4 4"
                    strokeOpacity={0.75}
                  />
                ))}
                <Bar
                  dataKey="dailyNewStreams"
                  fill="#38BDF8"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        )}
      </div>

      {visibleEvents.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Pinned Events:
          </span>
          {visibleEvents.map((evt, idx) => (
            <button
              key={evt.id ?? `${evt.event_date}-${idx}`}
              type="button"
              onClick={onOpenPinModal}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition hover:opacity-85 ${getCategoryStyle(
                evt.category
              )}`}
            >
              <span className="tabular-nums">{formatShortDate(evt.event_date)}:</span>
              <span>{evt.title}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
