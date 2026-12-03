import React, { useState } from "react";
import {
  CheckCircle2,
  FileUp,
  KeyRound,
  LogOut,
  Plus,
  Power,
  Search,
  X,
} from "lucide-react";
import { DataSourceMode, TrackRecord } from "../types/catalog";
import {
  CsvImportPreview,
  extractSpotifyTrackId,
  parseCatalogCsvText,
} from "../lib/csv";

interface TrackManagementModalProps {
  open: boolean;
  onClose: () => void;
  tracks: TrackRecord[];
  dataMode: DataSourceMode;
  isAdminSignedIn: boolean;
  adminEmail: string | null;
  onAdminSignIn: (email: string, password: string) => Promise<void>;
  onAdminSignOut: () => Promise<void>;
  onAddOrUpsertTracks: (newTracks: TrackRecord[]) => Promise<void>;
  onToggleTrackActive: (trackId: string, nextActive: boolean) => Promise<void>;
}

type TabKey = "add" | "import" | "status";

export const TrackManagementModal: React.FC<TrackManagementModalProps> = ({
  open,
  onClose,
  tracks,
  dataMode,
  isAdminSignedIn,
  adminEmail,
  onAdminSignIn,
  onAdminSignOut,
  onAddOrUpsertTracks,
  onToggleTrackActive,
}) => {
  const [tab, setTab] = useState<TabKey>("add");
  const [trackInput, setTrackInput] = useState("");
  const [songName, setSongName] = useState("");
  const [artist, setArtist] = useState("Guru Prasad");
  const [album, setAlbum] = useState("");
  const [albumDate, setAlbumDate] = useState("");
  const [duration, setDuration] = useState("");
  const [isrc, setIsrc] = useState("");

  const [csvText, setCsvText] = useState("");
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview | null>(null);
  const [statusSearch, setStatusSearch] = useState("");

  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  if (!open) return null;

  const needsAdminLogin = dataMode === "supabase" && !isAdminSignedIn;
  const extractedId = extractSpotifyTrackId(trackInput);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setFeedback(null);
    try {
      await onAdminSignIn(authEmail, authPassword);
      setAuthPassword("");
      setFeedback({ type: "ok", text: "Authenticated with Supabase Admin session." });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Authentication failed.",
      });
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!extractedId) {
      setFeedback({
        type: "err",
        text: "Enter a valid 22-character Spotify Track ID, URI, or open.spotify.com/track/... URL.",
      });
      return;
    }
    if (!songName.trim()) {
      setFeedback({ type: "err", text: "Song name is required." });
      return;
    }

    setBusy(true);
    try {
      await onAddOrUpsertTracks([
        {
          spotify_track_id: extractedId,
          song_name: songName.trim(),
          artist: artist.trim() || "Guru Prasad",
          album: album.trim() || songName.trim(),
          album_date: albumDate.trim() || null,
          duration: duration.trim() || null,
          isrc: isrc.trim() || null,
          initial_popularity: null,
          is_active: true,
        },
      ]);
      setFeedback({
        type: "ok",
        text: `Saved '${songName.trim()}' (${extractedId}) to catalog.`,
      });
      setTrackInput("");
      setSongName("");
      setAlbum("");
      setAlbumDate("");
      setDuration("");
      setIsrc("");
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to save track.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCsvTextUpdate = (text: string) => {
    setCsvText(text);
    setFeedback(null);
    if (text.trim()) {
      setCsvPreview(parseCatalogCsvText(text));
    } else {
      setCsvPreview(null);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleCsvTextUpdate(String(reader.result ?? ""));
    };
    reader.readAsText(file, "UTF-8");
  };

  const handleConfirmCsvImport = async () => {
    if (!csvPreview || csvPreview.tracks.length === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onAddOrUpsertTracks(csvPreview.tracks);
      setFeedback({
        type: "ok",
        text: `Imported ${csvPreview.tracks.length} unique tracks (${csvPreview.skippedDuplicates.length} duplicate IDs skipped).`,
      });
      setCsvText("");
      setCsvPreview(null);
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Bulk import failed.",
      });
    } finally {
      setBusy(false);
    }
  };

  const filteredStatusTracks = tracks.filter((t) => {
    const q = statusSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.song_name.toLowerCase().includes(q) ||
      t.spotify_track_id.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0B0F17] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Catalog Track Management</h2>
            <p className="text-xs text-slate-400">
              {dataMode === "supabase"
                ? "Changes write directly to Supabase `tracks` table."
                : "Demo Mode: Changes persist locally in your browser."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Supabase Admin Auth Strip (required when RLS write protection is active) */}
        {dataMode === "supabase" && (
          <div className="mt-4 rounded-xl border border-white/10 bg-[#111724] p-3.5">
            {needsAdminLogin ? (
              <form onSubmit={handleAuthSubmit} className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Supabase Admin Sign-In (Required by RLS for writes)</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="Admin email"
                    className="rounded-lg border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
                  />
                  <input
                    type="password"
                    required
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Password"
                    className="rounded-lg border border-white/10 bg-[#07090E] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
                  />
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="rounded-lg bg-[#1ED760] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {authLoading ? "Signing in..." : "Sign In"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Signed in as {adminEmail ?? "Supabase Admin"}
                </span>
                <button
                  type="button"
                  onClick={() => void onAdminSignOut()}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tabs */}
        <div className="mt-4 flex gap-1 rounded-xl border border-white/10 bg-[#07090E] p-1">
          {[
            { key: "add" as TabKey, label: "Add Track" },
            { key: "import" as TabKey, label: "Bulk Import CSV" },
            { key: "status" as TabKey, label: `Active / Pause (${tracks.length})` },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setTab(item.key);
                setFeedback(null);
              }}
              className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === item.key
                  ? "bg-white/15 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {feedback && (
          <div
            className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs ${
              feedback.type === "ok"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Tab 1: Add Track */}
        {tab === "add" && (
          <form onSubmit={handleAddSingle} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Spotify Track URL, URI, or Track ID *
              </label>
              <input
                type="text"
                value={trackInput}
                onChange={(e) => setTrackInput(e.target.value)}
                placeholder="https://open.spotify.com/track/4bvo00jLfhaATYjeNJhTA0"
                className="w-full rounded-xl border border-white/10 bg-[#07090E] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
              />
              {trackInput.trim() && (
                <p
                  className={`mt-1 text-[11px] font-mono ${
                    extractedId ? "text-[#1ED760]" : "text-amber-400"
                  }`}
                >
                  {extractedId
                    ? `Parsed Spotify Track ID: ${extractedId}`
                    : "Could not detect a 22-character Spotify Track ID"}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Song Name *
                </label>
                <input
                  type="text"
                  required
                  value={songName}
                  onChange={(e) => setSongName(e.target.value)}
                  placeholder="e.g. Swami Bhajan"
                  className="w-full rounded-xl border border-white/10 bg-[#07090E] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Artist
                </label>
                <input
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#07090E] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Album
                </label>
                <input
                  type="text"
                  value={album}
                  onChange={(e) => setAlbum(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-white/10 bg-[#07090E] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Release Date
                </label>
                <input
                  type="date"
                  value={albumDate}
                  onChange={(e) => setAlbumDate(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#07090E] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Duration (MM:SS)
                </label>
                <input
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="05:15"
                  className="w-full rounded-xl border border-white/10 bg-[#07090E] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  ISRC
                </label>
                <input
                  type="text"
                  value={isrc}
                  onChange={(e) => setIsrc(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-white/10 bg-[#07090E] px-3 py-2 font-mono text-xs text-white outline-none focus:border-emerald-500/50"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1ED760] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>{busy ? "Saving..." : "Save Track"}</span>
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Bulk Import CSV */}
        {tab === "import" && (
          <div className="mt-4 space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-[#07090E] p-5 text-center transition hover:border-emerald-500/40">
              <FileUp className="h-6 w-6 text-emerald-400" />
              <span className="mt-2 text-xs font-medium text-slate-200">
                Choose a CSV file (e.g. Swami Maun Lahari (1).csv)
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500">
                Automatically deduplicates strictly by Spotify Track Id
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => handleCsvTextUpdate(e.target.value)}
              placeholder="Or paste CSV content with columns: Song, Artist, Spotify Track Id, Album Date, ISRC..."
              className="w-full rounded-xl border border-white/10 bg-[#07090E] p-3 font-mono text-[11px] text-slate-200 outline-none focus:border-emerald-500/50"
            />

            {csvPreview && (
              <div className="rounded-xl border border-white/10 bg-[#111724] p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    Ready to import{" "}
                    <span className="text-[#1ED760]">{csvPreview.tracks.length}</span> unique tracks
                  </span>
                  {csvPreview.skippedDuplicates.length > 0 && (
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                      {csvPreview.skippedDuplicates.length} duplicate ID skipped
                    </span>
                  )}
                </div>
                {csvPreview.skippedDuplicates.length > 0 && (
                  <ul className="mt-2 space-y-1 text-[11px] text-slate-400">
                    {csvPreview.skippedDuplicates.map((dup) => (
                      <li key={`${dup.rowNumber}-${dup.trackId}`}>
                        Skipped row #{dup.rowNumber}: &ldquo;{dup.songName}&rdquo; ({dup.trackId})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy || !csvPreview || csvPreview.tracks.length === 0}
                onClick={() => void handleConfirmCsvImport()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1ED760] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <FileUp className="h-4 w-4" />
                <span>{busy ? "Importing..." : "Confirm Bulk Import"}</span>
              </button>
            </div>
          </div>
        )}

        {/* Tab 3: Active / Pause Toggle */}
        {tab === "status" && (
          <div className="mt-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={statusSearch}
                onChange={(e) => setStatusSearch(e.target.value)}
                placeholder="Filter tracks by song or Spotify ID..."
                className="w-full rounded-xl border border-white/10 bg-[#07090E] py-2 pl-8 pr-3 text-xs text-white outline-none focus:border-emerald-500/50"
              />
            </div>

            <div className="max-h-72 divide-y divide-white/5 overflow-y-auto rounded-xl border border-white/10 bg-[#111724]">
              {filteredStatusTracks.map((t) => (
                <div
                  key={t.spotify_track_id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-white">
                      {t.song_name}
                    </div>
                    <div className="truncate font-mono text-[11px] text-slate-400">
                      {t.spotify_track_id}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onToggleTrackActive(t.spotify_track_id, !t.is_active)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      t.is_active
                        ? "bg-emerald-500/15 text-[#1ED760] hover:bg-emerald-500/25"
                        : "bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white"
                    }`}
                  >
                    <Power className="h-3 w-3" />
                    <span>{t.is_active ? "Active" : "Paused"}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
