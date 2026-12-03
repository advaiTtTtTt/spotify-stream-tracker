import React, { useEffect, useRef, useState } from "react";
import { Bell, ChevronRight, Target } from "lucide-react";
import { ApproachingMilestoneEvent } from "../types/catalog";
import { formatMilestoneLabel, formatNumber } from "../lib/analytics";

interface MilestoneAlertPillProps {
  items: ApproachingMilestoneEvent[];
  onSelectTrack: (trackId: string) => void;
}

export const MilestoneAlertPill: React.FC<MilestoneAlertPillProps> = ({
  items,
  onSelectTrack,
}) => {
  const [open, setOpen] = useState(false);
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

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`relative inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
          items.length > 0
            ? "border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
            : "border-white/10 bg-[#111724] text-slate-300 hover:border-white/20 hover:text-white"
        }`}
        aria-label="Approaching 100K milestones"
        title="Tracks approaching a 100K milestone"
      >
        <Bell
          className={`h-3.5 w-3.5 ${
            items.length > 0 ? "text-amber-300" : "text-slate-400"
          }`}
        />
        <span className="hidden sm:inline">100K Alerts</span>
        <span
          className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
            items.length > 0
              ? "bg-amber-400 text-slate-950"
              : "bg-white/10 text-slate-400"
          }`}
        >
          {items.length}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 pt-1.5">
          <div className="w-80 rounded-2xl border border-white/10 bg-[#0E1420] p-3 shadow-2xl ring-1 ring-black/40">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-1.5">
                <Target className="h-3.5 w-3.5 text-amber-400" />
                <span className="text-xs font-semibold text-white">
                  Approaching 100K+ Milestone
                </span>
              </div>
              <span className="text-[11px] text-slate-400 tabular-nums">
                Within 5% or 5K
              </span>
            </div>

            {items.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                No tracks are within 5% or 5,000 streams of a 100K tier yet.
              </p>
            ) : (
              <div className="mt-2 max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
                {items.map((item) => (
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
                        {formatNumber(item.currentStreams)} •{" "}
                        <span className="text-amber-300">
                          {formatNumber(item.streamsRemaining)} left
                        </span>{" "}
                        • {item.estDays !== null ? `~${item.estDays}d` : "ETA —"}
                      </div>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
