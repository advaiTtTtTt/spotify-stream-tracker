import React, { useMemo, useState } from "react";
import { ArrowUpRight, PartyPopper, Sparkles, Trophy, X } from "lucide-react";
import { MilestoneCrossingEvent } from "../types/catalog";
import {
  formatDisplayDate,
  formatMilestoneLabel,
  formatNumber,
} from "../lib/analytics";

interface MilestoneCelebrationBannerProps {
  crossings: MilestoneCrossingEvent[];
  onSelectTrack: (trackId: string) => void;
}

const DISMISS_STORAGE_KEY = "spotify_milestone_banner_dismissed_v1";

function getEventKey(evt: MilestoneCrossingEvent): string {
  return `${evt.crossedDate}:${evt.trackId}:${evt.tier}`;
}

function loadDismissedKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export const MilestoneCelebrationBanner: React.FC<MilestoneCelebrationBannerProps> = ({
  crossings,
  onSelectTrack,
}) => {
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() =>
    loadDismissedKeys()
  );

  const visibleCrossings = useMemo(
    () => crossings.filter((evt) => !dismissedKeys.has(getEventKey(evt))),
    [crossings, dismissedKeys]
  );

  if (visibleCrossings.length === 0) return null;

  const handleDismissAllVisible = () => {
    const next = new Set(dismissedKeys);
    for (const evt of visibleCrossings) {
      next.add(getEventKey(evt));
    }
    setDismissedKeys(next);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, JSON.stringify(Array.from(next)));
    } catch {
      // Ignore storage quota errors
    }
  };

  const primary = visibleCrossings[0];

  return (
    <section
      aria-label="Major Milestone Celebration"
      className="relative overflow-hidden rounded-2xl border border-emerald-400/35 bg-gradient-to-r from-emerald-950/85 via-[#0D1A18] to-amber-950/60 p-5 shadow-2xl shadow-emerald-950/40"
    >
      {/* Subtle decorative glow */}
      <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-[#1ED760]/15 blur-3xl" />
      <div className="pointer-events-none absolute -left-10 bottom-0 h-32 w-32 rounded-full bg-amber-400/10 blur-3xl" />

      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1ED760] to-amber-400 text-slate-950 shadow-lg shadow-emerald-500/20">
            <PartyPopper className="h-5 w-5" />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/30">
                <Sparkles className="h-3 w-3" />
                Major Milestone Unlocked
              </span>
              <span className="text-xs text-slate-300 tabular-nums">
                {formatDisplayDate(primary.crossedDate)}
              </span>
            </div>

            {visibleCrossings.length === 1 ? (
              <div className="mt-1.5">
                <h2 className="text-base font-bold text-white sm:text-lg">
                  {primary.songName} just hit{" "}
                  <span className="text-[#1ED760]">
                    {formatMilestoneLabel(primary.tier)}
                  </span>{" "}
                  streams!
                </h2>
                <p className="mt-0.5 text-xs text-slate-300 tabular-nums">
                  {primary.artist} • Now at{" "}
                  <strong className="text-white">
                    {formatNumber(primary.currentStreams)}
                  </strong>{" "}
                  total Spotify streams
                </p>
              </div>
            ) : (
              <div className="mt-1.5">
                <h2 className="text-base font-bold text-white sm:text-lg">
                  {visibleCrossings.length} tracks crossed major milestones today!
                </h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  {visibleCrossings.map((evt) => (
                    <button
                      key={getEventKey(evt)}
                      type="button"
                      onClick={() => onSelectTrack(evt.trackId)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-black/30 px-3 py-1 text-xs font-medium text-white transition hover:border-emerald-300/60 hover:bg-black/50"
                    >
                      <Trophy className="h-3.5 w-3.5 text-amber-300" />
                      <span>{evt.songName}</span>
                      <span className="font-bold text-[#1ED760]">
                        {formatMilestoneLabel(evt.tier)}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        ({formatNumber(evt.currentStreams)})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {visibleCrossings.length === 1 && (
            <button
              type="button"
              onClick={() => onSelectTrack(primary.trackId)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1ED760] px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <span>View Deep Dive</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleDismissAllVisible}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-black/25 text-slate-300 transition hover:bg-white/10 hover:text-white"
            aria-label="Dismiss milestone celebration"
            title="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
};
