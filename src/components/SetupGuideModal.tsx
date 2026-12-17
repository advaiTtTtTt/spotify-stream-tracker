import React from "react";
import { Check, Terminal, X } from "lucide-react";

interface SetupGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const SetupGuideModal: React.FC<SetupGuideModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  const steps = [
    {
      title: "1. Create Free Supabase Project & Apply Schema",
      detail: "Open Supabase SQL Editor, paste schema.sql, and execute to create tracks, daily_streams, fetch_logs, and RLS policies.",
    },
    {
      title: "2. Seed Your Unique Catalog Tracks",
      detail: "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env, then run: python3 scripts/seed_tracks.py",
    },
    {
      title: "3. Configure GitHub Actions Secrets",
      detail: "Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for 00:30 UTC daily Playwright Chromium syncs (no RapidAPI keys or credit card needed; RAPIDAPI_KEYS is optional fallback).",
    },
    {
      title: "4. Deploy Frontend to Vercel or Netlify",
      detail: "Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel/Netlify Environment Variables and deploy.",
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#0B0F17] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-[#1ED760]">
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Connect Live Supabase Stack</h2>
              <p className="text-xs text-slate-400">
                Currently displaying deterministic preview data for your catalog tracks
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
          {steps.map((s) => (
            <div
              key={s.title}
              className="rounded-xl border border-white/10 bg-[#111724] p-3.5"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Check className="h-3.5 w-3.5 text-[#1ED760]" />
                <span>{s.title}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{s.detail}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#1ED760] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
