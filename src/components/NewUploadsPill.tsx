import React, { useEffect, useRef, useState } from "react";
import { CheckCheck, ChevronRight, Disc3, Sparkles } from "lucide-react";
import { RecentUploadEvent } from "../types/catalog";
import { formatDisplayDate, formatNumber } from "../lib/analytics";
import { getRecentUploadKey } from "./NewUploadsBanner";

interface NewUploadsPillProps {
  uploads: RecentUploadEvent[];
  seenKeys: Set<string>;
  onSelectTrack: (trackId: string) => void;
  onMarkAllSeen: (events: RecentUploadEvent[]) => void;
}

export const NewUploadsPill: React.FC<NewUploadsPillProps> = ({
  uploads,
  seenKeys,
  onSelectTrack,
  onMarkAllSeen,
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

  const unseenCount = uploads.filter(
    (evt) => !seenKeys.has(getRecentUploadKey(evt))
  ).length;
  const badgeCount = unseenCount > 0 ? unseenCount : uploads.length;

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
          unseenCount > 0
            ? "border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
            : "border-white/10 bg-[#111724] text-slate-300 hover:border-white/20 hover:text-white"
        }`}
        aria-label="Recent new uploads"
        title="Recently uploaded tracks discovered in the last 7 days"
      >
        <Sparkles
          className={`h-3.5 w-3.5 ${
            unseenCount > 0 ? "text-sky-300" : "text-slate-400"
          }`}
        />
        <span className="hidden sm:inline">New</span>
        <span
          className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
            unseenCount > 0
              ? "bg-sky-400 text-slate-950"
              : "bg-white/10 text-slate-400"
          }`}
        >
          {badgeCount}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 pt-1.5">
          <div className="w-80 rounded-2xl border border-white/10 bg-[#0E1420] p-3 shadow-2xl ring-1 ring-black/40">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-1.5">
                <Disc3 className="h-3.5 w-3.5 text-sky-400" />
                <span className="text-xs font-semibold text-white">
                  Recent Uploads (7d)
                </span>
              </div>
              {unseenCount > 0 ? (
                <button
                  type="button"
                  onClick={() => onMarkAllSeen(uploads)}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/15"
                >
                  <CheckCheck className="h-3 w-3" />
                  <span>Mark read</span>
                </button>
              ) : (
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {uploads.length} total
                </span>
              )}
            </div>

            {uploads.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                No new tracks added in the last 7 days.
              </p>
            ) : (
              <div className="mt-2 max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
                {uploads.map((item) => {
                  const isUnseen = !seenKeys.has(getRecentUploadKey(item));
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
                          ? "border-sky-400/25 bg-sky-950/35 hover:border-sky-400/50 hover:bg-sky-950/55"
                          : "border-white/5 bg-[#141B2B] hover:border-white/20 hover:bg-[#192338]"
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
        </div>
      )}
    </div>
  );
};
