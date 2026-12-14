import React from "react";
import { Award, Flame, Target } from "lucide-react";
import {
  ApproachingMilestoneEvent,
  MilestoneCrossingEvent,
} from "../types/catalog";
import {
  formatDisplayDate,
  formatMilestoneLabel,
  formatNumber,
} from "../lib/analytics";

interface MilestoneTrackerProps {
  recentCrossings: MilestoneCrossingEvent[];
  approachingMilestones: ApproachingMilestoneEvent[];
  onSelectTrack: (trackId: string) => void;
}

export const MilestoneTracker: React.FC<MilestoneTrackerProps> = ({
  recentCrossings,
  approachingMilestones,
  onSelectTrack,
}) => {
  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Recently Crossed Milestones */}
      <div className="rounded-2xl border border-white/10 bg-[#0D121C] p-5 shadow-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-[#1ED760]">
              <Award className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Recently Crossed Milestones
              </h3>
              <p className="text-xs text-slate-400">
                Tracks passing 1K–50K or 100K–1M tiers in the last 14 days
              </p>
            </div>
          </div>
          <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-slate-300 tabular-nums">
            {recentCrossings.length}
          </span>
        </div>

        <div className="mt-4 space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {recentCrossings.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#07090E]/50 p-5 text-center text-xs text-slate-500">
              No tracks crossed a milestone tier within the past 14 days.
            </div>
          ) : (
            recentCrossings.map((evt) => (
              <button
                key={`${evt.trackId}-${evt.tier}`}
                type="button"
                onClick={() => onSelectTrack(evt.trackId)}
                className="flex w-full items-center justify-between rounded-xl border border-white/5 bg-[#111724] px-3.5 py-2.5 text-left transition hover:border-emerald-500/30 hover:bg-[#161F30]"
              >
                <div className="min-w-0 pr-3">
                  <div className="truncate text-sm font-medium text-white">
                    {evt.songName}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-400">
                    {evt.artist} • Crossed on {formatDisplayDate(evt.crossedDate)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <span className="text-xs text-slate-300 tabular-nums">
                    {formatNumber(evt.currentStreams)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-[#1ED760] ring-1 ring-emerald-500/30 tabular-nums">
                    <Flame className="h-3 w-3" />
                    {formatMilestoneLabel(evt.tier)}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Approaching Milestones (Within 10%) */}
      <div className="rounded-2xl border border-white/10 bg-[#0D121C] p-5 shadow-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Target className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Approaching Next Milestone
              </h3>
              <p className="text-xs text-slate-400">
                Within 10% of target • ETA computed from 7-day velocity
              </p>
            </div>
          </div>
          <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-slate-300 tabular-nums">
            {approachingMilestones.length}
          </span>
        </div>

        <div className="mt-4 space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {approachingMilestones.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#07090E]/50 p-5 text-center text-xs text-slate-500">
              No tracks are currently within 10% of their next milestone tier.
            </div>
          ) : (
            approachingMilestones.map((item) => (
              <button
                key={`${item.trackId}-${item.targetTier}`}
                type="button"
                onClick={() => onSelectTrack(item.trackId)}
                className="w-full rounded-xl border border-white/5 bg-[#111724] px-3.5 py-2.5 text-left transition hover:border-amber-500/30 hover:bg-[#161F30]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-white">
                      {item.songName}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400 tabular-nums">
                      {formatNumber(item.currentStreams)} / {formatNumber(item.targetTier)}{" "}
                      <span className="text-amber-300">
                        ({formatNumber(item.streamsRemaining)} left)
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
                      {item.estDays !== null ? `~${item.estDays}d` : "ETA —"}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {item.velocity7d > 0 ? `+${item.velocity7d}/day` : "0/day"}
                    </div>
                  </div>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-[#1ED760]"
                    style={{ width: `${Math.min(100, item.progressPct)}%` }}
                  />
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </section>
  );
};
