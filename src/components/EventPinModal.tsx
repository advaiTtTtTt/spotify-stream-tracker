import React, { useState } from "react";
import { Calendar, Flag, Trash2, X } from "lucide-react";
import {
  CatalogEventRecord,
  DataSourceMode,
  EventCategory,
  TrackAnalytics,
} from "../types/catalog";
import { formatDisplayDate } from "../lib/analytics";

interface EventPinModalProps {
  open: boolean;
  onClose: () => void;
  dataMode: DataSourceMode;
  isAdminSignedIn: boolean;
  events: CatalogEventRecord[];
  tracks: TrackAnalytics[];
  onCreateEvent: (evt: Omit<CatalogEventRecord, "id" | "created_at">) => Promise<void>;
  onDeleteEvent: (eventId: number) => Promise<void>;
  onOpenManageAuth: () => void;
}

const CATEGORY_OPTIONS: Array<{ value: EventCategory; label: string; badge: string }> = [
  { value: "playlist", label: "Playlist Add", badge: "bg-emerald-500/15 text-[#1ED760]" },
  { value: "video", label: "YouTube / Reel Video", badge: "bg-sky-500/15 text-sky-300" },
  { value: "festival", label: "Festival / Occasion", badge: "bg-amber-500/15 text-amber-300" },
  { value: "release", label: "New Release Wave", badge: "bg-violet-500/15 text-violet-300" },
  { value: "other", label: "Other Event", badge: "bg-slate-700/70 text-slate-200" },
];

export function getCategoryStyle(category: EventCategory): string {
  return (
    CATEGORY_OPTIONS.find((c) => c.value === category)?.badge ??
    "bg-slate-700/70 text-slate-200"
  );
}

export const EventPinModal: React.FC<EventPinModalProps> = ({
  open,
  onClose,
  dataMode,
  isAdminSignedIn,
  events,
  tracks,
  onCreateEvent,
  onDeleteEvent,
  onOpenManageAuth,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [eventDate, setEventDate] = useState(todayIso);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<EventCategory>("festival");
  const [trackId, setTrackId] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const needsAdmin = dataMode === "supabase" && !isAdminSignedIn;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Event title is required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onCreateEvent({
        event_date: eventDate,
        title: title.trim(),
        category,
        spotify_track_id: trackId || null,
        notes: notes.trim() || null,
      });
      setTitle("");
      setNotes("");
      setTrackId("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save event pin.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0B0F17] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Flag className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Chart Event Pins</h2>
              <p className="text-xs text-slate-400">
                Mark playlist adds, video launches, or festivals directly on growth charts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {needsAdmin ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <span>Sign in as Supabase Admin in Manage Tracks to add or remove pins.</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenManageAuth();
              }}
              className="rounded-lg bg-amber-400 px-3 py-1 font-semibold text-slate-950 hover:bg-amber-300"
            >
              Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3 rounded-xl border border-white/10 bg-[#111724] p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as EventCategory)}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Event Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Added to Marathi Devotional Playlist"
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Specific Track (Optional)
                </label>
                <select
                  value={trackId}
                  onChange={(e) => setTrackId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
                >
                  <option value="">All Catalog (Global Pin)</option>
                  {tracks.map((t) => (
                    <option key={t.track.spotify_track_id} value={t.track.spotify_track_id}>
                      {t.track.song_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Context or URL..."
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#1ED760] py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {busy ? "Saving..." : "Pin Event to Chart"}
            </button>
          </form>
        )}

        <div className="mt-5">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Pinned Events ({events.length})
          </div>
          {events.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#07090E]/50 p-6 text-center text-xs text-slate-500">
              No events pinned yet. Add festivals, YouTube uploads, or playlist placements above.
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {events.map((evt, idx) => (
                <div
                  key={evt.id ?? `${evt.event_date}-${idx}`}
                  className="flex items-start justify-between gap-3 rounded-xl border border-white/5 bg-[#111724] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-white tabular-nums">
                        <Calendar className="h-3 w-3 text-slate-400" />
                        {formatDisplayDate(evt.event_date, { includeYear: true })}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${getCategoryStyle(
                          evt.category
                        )}`}
                      >
                        {evt.category}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-200">{evt.title}</div>
                    {evt.notes && (
                      <div className="mt-0.5 text-[11px] text-slate-400">{evt.notes}</div>
                    )}
                  </div>

                  {!needsAdmin && evt.id !== undefined && (
                    <button
                      type="button"
                      onClick={() => void onDeleteEvent(evt.id!)}
                      className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                      aria-label={`Delete ${evt.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
