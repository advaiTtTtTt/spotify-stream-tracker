import React, { useState } from "react";
import { ArrowUpRight, Disc3, Sparkles, X } from "lucide-react";
import { RecentUploadEvent } from "../types/catalog";
import { formatDisplayDate, formatNumber } from "../lib/analytics";

export const SEEN_UPLOADS_STORAGE_KEY = "spotify_new_uploads_seen_v1";

export function getRecentUploadKey(evt: RecentUploadEvent): string {
  return `${evt.addedDate}:${evt.trackId}`;
}

export function loadSeenUploadKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_UPLOADS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveSeenUploadKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(SEEN_UPLOADS_STORAGE_KEY, JSON.stringify(Array.from(keys)));
  } catch {
    // Ignore storage quota errors
  }
}

interface NewUploadsBannerProps {
  unseenUploads: RecentUploadEvent[];
  onSelectTrack: (trackId: string) => void;
  onDismissAll: (events: RecentUploadEvent[]) => void;
}

const MAX_COLLAPSED_CHIPS = 8;

export const NewUploadsBanner: React.FC<NewUploadsBannerProps> = ({
  unseenUploads,
  onSelectTrack,
  onDismissAll,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (unseenUploads.length === 0) return null;

  const primary = unseenUploads[0];
  const visibleChips = expanded
    ? unseenUploads
    : unseenUploads.slice(0, MAX_COLLAPSED_CHIPS);
  const hiddenCount = unseenUploads.length - visibleChips.length;

  return (
    <section
      aria-label="New Upload Notification"
      className="relative overflow-hidden rounded-2xl border border-sky-400/35 bg-gradient-to-r from-sky-950/85 via-[#0D1624] to-emerald-950/45 p-5 shadow-2xl shadow-sky-950/35"
    >
      <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-sky-400/15 blur-3xl" />
      <div className="pointer-events-none absolute -left-10 bottom-0 h-32 w-32 rounded-full bg-[#1ED760]/10 blur-3xl" />

      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-[#1ED760] text-slate-950 shadow-lg shadow-sky-500/20">
            <Disc3 className="h-5 w-5" />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-400/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-300 ring-1 ring-sky-400/30">
                <Sparkles className="h-3 w-3" />
                New Spotify {unseenUploads.length === 1 ? "Upload" : "Uploads"}
              </span>
              <span className="text-xs text-slate-300 tabular-nums">
                Added {formatDisplayDate(primary.addedDate)}
              </span>
            </div>

            {unseenUploads.length === 1 ? (
              <div className="mt-1.5">
                <h2 className="text-base font-bold text-white sm:text-lg">
                  {primary.songName} is now tracked in your catalog
                </h2>
                <p className="mt-0.5 text-xs text-slate-300 tabular-nums">
                  {primary.artist}
                  {primary.albumDate
                    ? ` • Released ${formatDisplayDate(primary.albumDate, { includeYear: true })}`
                    : ""}
                  {" • "}
                  {!primary.belowThreshold && primary.currentStreams !== null
                    ? `${formatNumber(primary.currentStreams)} streams`
                    : "< 1,000 visibility threshold"}
                </p>
              </div>
            ) : (
              <div className="mt-1.5">
                <h2 className="text-base font-bold text-white sm:text-lg">
                  {unseenUploads.length} new songs added to your catalog
                </h2>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {visibleChips.map((evt) => (
                    <button
                      key={getRecentUploadKey(evt)}
                      type="button"
                      onClick={() => onSelectTrack(evt.trackId)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-black/30 px-3 py-1 text-xs font-medium text-white transition hover:border-sky-300/60 hover:bg-black/50"
                    >
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                      <span>{evt.songName}</span>
                      {evt.albumDate && (
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          ({formatDisplayDate(evt.albumDate)})
                        </span>
                      )}
                    </button>
                  ))}
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpanded(true)}
                      className="rounded-xl border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-sky-300 transition hover:bg-white/10"
                    >
                      +{hiddenCount} more
                    </button>
                  )}
                  {expanded && unseenUploads.length > MAX_COLLAPSED_CHIPS && (
                    <button
                      type="button"
                      onClick={() => setExpanded(false)}
                      className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-white/10"
                    >
                      Show less
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {unseenUploads.length === 1 && (
            <button
              type="button"
              onClick={() => onSelectTrack(primary.trackId)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              <span>View Track</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onDismissAll(unseenUploads)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-black/25 text-slate-300 transition hover:bg-white/10 hover:text-white"
            aria-label="Dismiss new uploads notification"
            title="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
};
