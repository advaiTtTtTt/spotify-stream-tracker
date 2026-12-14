import React from "react";
import { AlertTriangle, CheckCircle2, Clock, Server, X } from "lucide-react";
import { FetchLogRecord } from "../types/catalog";
import { formatDisplayDate } from "../lib/analytics";

interface SyncLogsModalProps {
  open: boolean;
  onClose: () => void;
  logs: FetchLogRecord[];
}

export const SyncLogsModal: React.FC<SyncLogsModalProps> = ({
  open,
  onClose,
  logs,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0B0F17] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <Server className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Daily Fetch Audit Logs</h2>
              <p className="text-xs text-slate-400">
                GitHub Actions cron runs (00:30 UTC / 06:00 AM IST) • Multi-provider fallback telemetry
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

        <div className="mt-4 space-y-3">
          {logs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#07090E]/50 p-8 text-center text-xs text-slate-500">
              No fetch run logs recorded yet.
            </div>
          ) : (
            logs.map((log, index) => {
              const status = log.sync_status ?? (log.failed === 0 && log.succeeded > 0 ? "updated" : "partial");
              const isStale = status === "stale";
              const isOk = status === "updated" || status === "baseline";
              const statusBadgeStyle = isOk
                ? "bg-emerald-500/15 text-[#1ED760]"
                : isStale
                ? "bg-amber-500/15 text-amber-300"
                : status === "failed"
                ? "bg-rose-500/15 text-rose-300"
                : "bg-amber-500/15 text-amber-300";

              return (
                <div
                  key={log.id ?? `${log.run_date}-${index}`}
                  className="rounded-xl border border-white/10 bg-[#111724] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {isOk ? (
                        <CheckCircle2 className="h-4 w-4 text-[#1ED760]" />
                      ) : isStale ? (
                        <Clock className="h-4 w-4 text-amber-400" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-400" />
                      )}
                      <span className="text-sm font-semibold text-white tabular-nums">
                        {formatDisplayDate(log.run_date)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${statusBadgeStyle}`}
                      >
                        {status}
                      </span>
                      {log.attempt_number && (
                        <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[11px] text-slate-400">
                          Attempt #{log.attempt_number}
                        </span>
                      )}
                      <span className="text-xs text-slate-400 tabular-nums">
                        {isStale
                          ? "Canary unchanged • Next retry scheduled"
                          : `(${log.succeeded}/${log.total_tracks} succeeded${
                              log.failed > 0 ? `, ${log.failed} failed` : ""
                            })`}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums">
                      {log.duration_seconds !== null &&
                        log.duration_seconds !== undefined && (
                          <span>{log.duration_seconds.toFixed(1)}s</span>
                        )}
                      <span>
                        {new Date(log.created_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  </div>

                  {/* Provider Summary Pills */}
                  {Object.keys(log.provider_summary || {}).length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {Object.entries(log.provider_summary).map(([provider, count]) => (
                        <span
                          key={provider}
                          className="rounded-md border border-white/10 bg-[#07090E] px-2 py-0.5 font-mono text-[11px] text-slate-300"
                        >
                          {provider}: {count}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Per-Track Errors */}
                  {Array.isArray(log.error_details) && log.error_details.length > 0 && (
                    <div className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5">
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                        Isolated Track Errors
                      </div>
                      <ul className="space-y-1 text-xs text-slate-300">
                        {log.error_details.map((err, i) => (
                          <li key={`${err.spotify_track_id}-${i}`} className="font-mono text-[11px]">
                            <span className="text-white">{err.song_name ?? err.spotify_track_id}</span>{" "}
                            ({err.spotify_track_id}): {err.error}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
