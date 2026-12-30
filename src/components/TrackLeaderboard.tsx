import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Filter,
  RotateCcw,
  Search,
  Share2,
  Zap,
} from "lucide-react";
import { MILESTONE_TIERS, TrackAnalytics } from "../types/catalog";
import {
  formatDisplayDate,
  formatMilestoneLabel,
  formatNumber,
  formatSigned,
} from "../lib/analytics";
import { LANGUAGE_SHORT_BADGE, resolveTrackLanguage } from "../data/catalogFamilies";
import { Sparkline } from "./Sparkline";

export type SortKey =
  | "song_name"
  | "artist"
  | "album_date"
  | "latestStreams"
  | "gain24h"
  | "velocity7d"
  | "velocity30d";

export type SortDirection = "asc" | "desc";
export type ActiveFilter = "all" | "active" | "inactive";
export type TierFilter = "all" | "below_1k" | `${number}`;

interface TrackLeaderboardProps {
  rows: TrackAnalytics[];
  totalCatalogCount: number;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  activeFilter: ActiveFilter;
  onActiveFilterChange: (value: ActiveFilter) => void;
  tierFilter: TierFilter;
  onTierFilterChange: (value: TierFilter) => void;
  sortKey: SortKey;
  sortDirection: SortDirection;
  onSortChange: (key: SortKey) => void;
  onToggleSortDirection: () => void;
  onResetFilters: () => void;
  hasCustomFilters: boolean;
  recentUploadIds?: Set<string>;
  onSelectTrack: (trackId: string) => void;
}

const SORT_LABELS: Record<SortKey, string> = {
  gain24h: "24h Gain",
  latestStreams: "Total Streams",
  velocity7d: "7D Avg/Day",
  velocity30d: "30D Avg/Day",
  album_date: "Release Date",
  song_name: "Song Title",
  artist: "Artist",
};

function renderStreamsContent(item: TrackAnalytics): React.ReactNode {
  if (item.belowThreshold) {
    return (
      <span
        className="inline-flex items-center rounded-md bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-300 ring-1 ring-amber-500/25"
        title="Spotify displays exact public counts once a track crosses 1,000 streams"
      >
        {item.latestStreams !== null && item.latestStreams > 0
          ? `${formatNumber(item.latestStreams)} (<1K)`
          : "< 1,000"}
      </span>
    );
  }
  return formatNumber(item.latestStreams);
}

function renderGainContent(item: TrackAnalytics): React.ReactNode {
  const colorClass =
    item.gain24h > 0
      ? "text-[#1ED760]"
      : item.gain24h < 0
      ? "text-rose-400"
      : "text-slate-500";
  return (
    <div className="inline-flex flex-col items-end">
      <span className={colorClass}>
        {item.belowThreshold && item.gain24h === 0 ? "—" : formatSigned(item.gain24h)}
      </span>
      {item.anomalyKind === "spike" && (
        <span
          className="mt-0.5 inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-bold uppercase text-[#1ED760]"
          title={`Spike vs 14D median (${item.median14d}/day)`}
        >
          <Zap className="h-2.5 w-2.5" />
          {item.anomalyRatio}x
        </span>
      )}
      {item.anomalyKind === "lag" && (
        <span
          className="mt-0.5 inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.2 text-[9px] font-bold uppercase text-amber-300"
          title={`Possible Spotify lag: +0 today vs 14D median ~${item.median14d}/day`}
        >
          <Clock className="h-2.5 w-2.5" />
          Lag?
        </span>
      )}
      {item.anomalyKind === "catchup" && (
        <span
          className="mt-0.5 inline-flex items-center gap-0.5 rounded bg-sky-500/15 px-1.5 py-0.2 text-[9px] font-bold uppercase text-sky-300"
          title={`Double-day catch-up after yesterday's 0 (14D med ~${item.median14d}/day)`}
        >
          Catch-up
        </span>
      )}
    </div>
  );
}

const DEFAULT_ROW_LIMIT = 10;

export const TrackLeaderboard: React.FC<TrackLeaderboardProps> = ({
  rows,
  totalCatalogCount,
  searchQuery,
  onSearchChange,
  activeFilter,
  onActiveFilterChange,
  tierFilter,
  onTierFilterChange,
  sortKey,
  sortDirection,
  onSortChange,
  onToggleSortDirection,
  onResetFilters,
  hasCustomFilters,
  recentUploadIds,
  onSelectTrack,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);

  const isFilteredByUser =
    searchQuery.trim() !== "" || activeFilter !== "all" || tierFilter !== "all";
  const shouldTruncate = !isFilteredByUser && !showAllRows && rows.length > DEFAULT_ROW_LIMIT;
  const visibleRows = shouldTruncate ? rows.slice(0, DEFAULT_ROW_LIMIT) : rows;

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback ignored if clipboard permissions unavailable
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-600" />;
    }
    return sortDirection === "asc" ? (
      <ArrowUp className="h-3.5 w-3.5 text-[#1ED760]" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[#1ED760]" />
    );
  };

  const thButton = (label: string, key: SortKey, alignRight = false) => (
    <button
      type="button"
      onClick={() => onSortChange(key)}
      className={`inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 transition hover:text-white ${
        alignRight ? "justify-end w-full" : ""
      }`}
    >
      <span>{label}</span>
      {renderSortIcon(key)}
    </button>
  );

  return (
    <section className="rounded-2xl border border-white/10 bg-[#0D121C] shadow-lg">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-white/10 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-base font-semibold text-white sm:text-lg">
            Top Daily Gainers &amp; Velocity Leaderboard
          </h2>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            Showing {visibleRows.length} of {rows.length} tracks
            {rows.length !== totalCatalogCount ? ` (${totalCatalogCount} total)` : ""} • Tap any track for deep-dive charts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Search Input */}
          <div className="relative min-w-[200px] flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search song, artist, ISRC..."
              className="w-full rounded-xl border border-white/10 bg-[#07090E] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-emerald-500/50"
            />
          </div>

          {/* Active/Inactive Filter */}
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs">
            <Filter className="h-3.5 w-3.5 text-slate-500" />
            <select
              value={activeFilter}
              onChange={(e) => onActiveFilterChange(e.target.value as ActiveFilter)}
              aria-label="Filter by track status"
              className="bg-transparent text-xs font-medium text-slate-200 outline-none"
            >
              <option value="all" className="bg-[#0B0F17]">
                Status: All
              </option>
              <option value="active" className="bg-[#0B0F17]">
                Active Only
              </option>
              <option value="inactive" className="bg-[#0B0F17]">
                Inactive Only
              </option>
            </select>
          </div>

          {/* Milestone Tier Filter */}
          <div className="inline-flex items-center rounded-xl border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs">
            <select
              value={tierFilter}
              onChange={(e) => onTierFilterChange(e.target.value as TierFilter)}
              aria-label="Filter by milestone tier"
              className="bg-transparent text-xs font-medium text-slate-200 outline-none"
            >
              <option value="all" className="bg-[#0B0F17]">
                Tier: All Milestones
              </option>
              <option value="below_1k" className="bg-[#0B0F17]">
                Below 1K (&lt;1,000)
              </option>
              {MILESTONE_TIERS.map((tier) => (
                <option key={tier} value={String(tier)} className="bg-[#0B0F17]">
                  {formatMilestoneLabel(tier)}+ Streams
                </option>
              ))}
            </select>
          </div>

          {/* Mobile Sort Selector (shown on < md viewports where table headers are hidden) */}
          <div className="flex items-center gap-1 md:hidden">
            <div className="inline-flex items-center rounded-xl border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs">
              <select
                value={sortKey}
                onChange={(e) => onSortChange(e.target.value as SortKey)}
                aria-label="Sort leaderboard"
                className="bg-transparent text-xs font-medium text-slate-200 outline-none"
              >
                {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                  <option key={key} value={key} className="bg-[#0B0F17]">
                    Sort: {SORT_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={onToggleSortDirection}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#07090E] text-slate-200 transition hover:border-white/20"
              aria-label={`Sort direction ${sortDirection === "asc" ? "ascending" : "descending"}`}
              title={sortDirection === "asc" ? "Ascending" : "Descending"}
            >
              {sortDirection === "asc" ? (
                <ArrowUp className="h-3.5 w-3.5 text-[#1ED760]" />
              ) : (
                <ArrowDown className="h-3.5 w-3.5 text-[#1ED760]" />
              )}
            </button>
          </div>

          {/* Copy Shareable Filter URL */}
          <button
            type="button"
            onClick={() => void handleCopyShareLink()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-white"
            title="Copy shareable link with current search, filters, and sort"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#1ED760]" />
                <span className="text-[#1ED760]">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5 text-sky-400" />
                <span className="hidden sm:inline">Share View</span>
              </>
            )}
          </button>

          {hasCustomFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs font-medium text-slate-400 transition hover:border-white/20 hover:text-white"
              title="Reset search, filters, and sorting"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Card View (< md screens) */}
      <div className="divide-y divide-white/5 md:hidden">
        {visibleRows.length === 0 ? (
          <div className="py-12 px-4 text-center text-xs text-slate-500">
            No tracks match your current search or filters.
          </div>
        ) : (
          visibleRows.map((item, idx) => {
            const { track } = item;
            return (
              <div
                key={track.spotify_track_id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectTrack(track.spotify_track_id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectTrack(track.spotify_track_id);
                  }
                }}
                className="cursor-pointer p-4 transition active:bg-white/[0.04] hover:bg-white/[0.025]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex h-5 min-w-[22px] items-center justify-center rounded-md bg-white/5 px-1.5 text-[11px] font-semibold text-slate-400 tabular-nums">
                        #{idx + 1}
                      </span>
                      <span className="truncate text-sm font-semibold text-white">
                        {track.song_name}
                      </span>
                      {recentUploadIds?.has(track.spotify_track_id) && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-300 ring-1 ring-sky-400/30">
                          New
                        </span>
                      )}
                      {!track.is_active && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-400">
                          Paused
                        </span>
                      )}
                      {item.currentMilestone > 0 && (
                        <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/20 tabular-nums">
                          {formatMilestoneLabel(item.currentMilestone)}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 truncate text-xs text-slate-400">
                      {track.artist}
                      {track.album_date
                        ? ` • ${formatDisplayDate(track.album_date, { includeYear: true })}`
                        : ""}
                    </div>
                  </div>

                  <a
                    href={`https://open.spotify.com/track/${track.spotify_track_id}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#07090E] text-slate-400 transition hover:text-[#1ED760]"
                    aria-label={`Open ${track.song_name} on Spotify`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>

                {/* Compact Mobile Metrics Row */}
                <div className="mt-3 grid grid-cols-4 items-center gap-2 rounded-xl border border-white/5 bg-[#090D16] px-3 py-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">
                      Streams
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-white tabular-nums">
                      {renderStreamsContent(item)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">
                      24h Gain
                    </div>
                    <div className="mt-0.5 text-xs font-semibold tabular-nums">
                      {renderGainContent(item)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">
                      7D/day
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-sky-300 tabular-nums">
                      {item.velocity7d > 0 ? `+${item.velocity7d}` : "0"}
                    </div>
                  </div>
                  <div className="flex flex-col items-end">
                    <Sparkline
                      values={item.sparkline}
                      positive={item.velocity7d >= 0 && item.gain24h >= 0}
                      belowThreshold={item.belowThreshold && !item.latestStreams}
                    />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table View (>= md screens) */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[940px] border-collapse text-left">
          <thead>
            <tr className="border-b border-white/10 bg-[#0A0E17]">
              <th className="w-12 py-3 pl-5 pr-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                #
              </th>
              <th className="py-3 px-3">{thButton("Song", "song_name")}</th>
              <th className="py-3 px-3">{thButton("Artist", "artist")}</th>
              <th className="py-3 px-3">{thButton("Release Date", "album_date")}</th>
              <th className="py-3 px-3 text-right">
                {thButton("Total Streams", "latestStreams", true)}
              </th>
              <th className="py-3 px-3 text-right">
                {thButton("24h Gain", "gain24h", true)}
              </th>
              <th className="py-3 px-3 text-right">
                {thButton("7D Avg/Day", "velocity7d", true)}
              </th>
              <th className="py-3 px-3 text-right">
                {thButton("30D Avg/Day", "velocity30d", true)}
              </th>
              <th className="py-3 px-3 text-center text-xs font-semibold uppercase tracking-wider text-slate-400">
                14D Trend
              </th>
              <th className="w-12 py-3 pl-2 pr-5 text-right text-xs font-semibold uppercase tracking-wider text-slate-400">
                Link
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-sm">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-xs text-slate-500">
                  No tracks match your current search or filters.
                </td>
              </tr>
            ) : (
              visibleRows.map((item, idx) => {
                const { track } = item;
                const langCode = resolveTrackLanguage(track);
                return (
                  <tr
                    key={track.spotify_track_id}
                    onClick={() => onSelectTrack(track.spotify_track_id)}
                    className="group cursor-pointer transition hover:bg-white/[0.035]"
                  >
                    <td className="py-3 pl-5 pr-2 text-xs font-medium text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white group-hover:text-[#1ED760] transition">
                          {track.song_name}
                        </span>
                        <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.2 text-[10px] font-semibold uppercase text-slate-400">
                          {LANGUAGE_SHORT_BADGE[langCode] ?? langCode}
                        </span>
                        {recentUploadIds?.has(track.spotify_track_id) && (
                          <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-300 ring-1 ring-sky-400/30">
                            New
                          </span>
                        )}
                        {!track.is_active && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-400">
                            Paused
                          </span>
                        )}
                        {item.currentMilestone > 0 && (
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/20 tabular-nums">
                            {formatMilestoneLabel(item.currentMilestone)}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-mono">{track.spotify_track_id}</span>
                        {track.isrc && (
                          <>
                            <span>•</span>
                            <span className="font-mono">{track.isrc}</span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="max-w-[190px] truncate py-3 px-3 text-xs text-slate-300">
                      {track.artist}
                    </td>

                    <td className="whitespace-nowrap py-3 px-3 text-xs text-slate-400 tabular-nums">
                      {track.album_date
                        ? formatDisplayDate(track.album_date, { includeYear: true })
                        : "—"}
                    </td>

                    <td className="py-3 px-3 text-right font-semibold text-white tabular-nums">
                      {renderStreamsContent(item)}
                    </td>

                    <td className="py-3 px-3 text-right font-semibold tabular-nums">
                      {renderGainContent(item)}
                    </td>

                    <td className="py-3 px-3 text-right text-xs font-medium text-sky-300 tabular-nums">
                      {item.velocity7d > 0 ? `+${item.velocity7d}/d` : "0/d"}
                    </td>

                    <td className="py-3 px-3 text-right text-xs font-medium text-slate-300 tabular-nums">
                      {item.velocity30d > 0 ? `+${item.velocity30d}/d` : "0/d"}
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex justify-center">
                        <Sparkline
                          values={item.sparkline}
                          positive={item.velocity7d >= 0 && item.gain24h >= 0}
                          belowThreshold={item.belowThreshold && !item.latestStreams}
                        />
                      </div>
                    </td>

                    <td
                      className="py-3 pl-2 pr-5 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <a
                        href={`https://open.spotify.com/track/${track.spotify_track_id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-[#1ED760]"
                        title="Open track on Spotify"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {!isFilteredByUser && rows.length > DEFAULT_ROW_LIMIT && (
        <div className="flex items-center justify-center border-t border-white/10 px-4 py-3">
          <button
            type="button"
            onClick={() => setShowAllRows((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#07090E] px-4 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/40 hover:text-[#1ED760]"
          >
            {showAllRows ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Show top {DEFAULT_ROW_LIMIT}</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Show all {rows.length} tracks</span>
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
};
