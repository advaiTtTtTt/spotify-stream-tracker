import type { Config } from "@netlify/functions";

const GITHUB_OWNER = "advaiTtTtTt";
const GITHUB_REPO = "spotify-stream-tracker";
const GITHUB_WORKFLOW = "daily_fetch.yml";
const GITHUB_REF = "main";
const SYNC_TIMEZONE = "Asia/Kolkata";
const SUPABASE_TIMEOUT_MS = 8_000;
const GITHUB_TIMEOUT_MS = 10_000;

interface FetchLogRow {
  id: number;
  sync_status: string;
}

interface DispatchResult {
  ok: boolean;
  status: number;
  detail?: string;
}

/** Format today's calendar date in Asia/Kolkata (YYYY-MM-DD) to match Python fetch_logs.run_date. */
export function getLocalRunDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SYNC_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Read next_run from Netlify's scheduled invocation body without failing on empty/non-JSON payloads. */
async function readNextRun(req: Request): Promise<string | null> {
  try {
    const body = (await req.json()) as { next_run?: unknown } | null;
    return typeof body?.next_run === "string" ? body.next_run : null;
  } catch {
    return null;
  }
}

/** Check Supabase fetch_logs so already-updated days skip without waking a GitHub Actions runner. */
async function isTodayAlreadyUpdated(runDate: string): Promise<boolean> {
  const supabaseUrl = Netlify.env.get("VITE_SUPABASE_URL")?.trim();
  const supabaseAnonKey = Netlify.env.get("VITE_SUPABASE_ANON_KEY")?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    console.warn(
      "[daily-sync-trigger] Supabase env vars unavailable; failing open to GitHub Actions pre-check."
    );
    return false;
  }

  const endpoint =
    `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/fetch_logs` +
    `?select=id,sync_status&run_date=eq.${encodeURIComponent(runDate)}` +
    `&sync_status=in.(updated,baseline)&limit=1`;

  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
      },
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });

    if (!response.ok) {
      console.warn(
        `[daily-sync-trigger] Supabase pre-check returned HTTP ${response.status}; failing open.`
      );
      return false;
    }

    const rows = (await response.json()) as FetchLogRow[];
    return Array.isArray(rows) && rows.length > 0;
  } catch (error) {
    console.warn("[daily-sync-trigger] Supabase pre-check failed; failing open:", error);
    return false;
  }
}

/** Trigger GitHub Actions workflow_dispatch immediately, bypassing GitHub's delayed schedule queue. */
async function triggerGitHubWorkflow(githubToken: string): Promise<DispatchResult> {
  const url =
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}` +
    `/actions/workflows/${GITHUB_WORKFLOW}/dispatches`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${githubToken}`,
        "Content-Type": "application/json",
        "User-Agent": "swamimaunlahari-netlify-scheduler",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({ ref: GITHUB_REF }),
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });

    if (response.ok) {
      return { ok: true, status: response.status };
    }

    const detail = (await response.text()).slice(0, 500);
    return { ok: false, status: response.status, detail };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, status: 0, detail: message };
  }
}

export default async (req: Request): Promise<Response> => {
  const nextRun = await readNextRun(req);
  const runDate = getLocalRunDate();

  const githubToken = Netlify.env.get("GITHUB_DISPATCH_TOKEN")?.trim();
  if (!githubToken) {
    console.error(
      "[daily-sync-trigger] Missing GITHUB_DISPATCH_TOKEN env var (Actions: Read & write PAT)."
    );
    return Response.json(
      {
        status: "misconfigured",
        runDate,
        reason: "GITHUB_DISPATCH_TOKEN environment variable is not set.",
      },
      { status: 500 }
    );
  }

  if (await isTodayAlreadyUpdated(runDate)) {
    console.log(
      `[daily-sync-trigger] ${runDate} IST already updated in Supabase; skipping dispatch.`
    );
    return Response.json({
      status: "skipped",
      runDate,
      nextRun,
    });
  }

  const dispatch = await triggerGitHubWorkflow(githubToken);
  if (!dispatch.ok) {
    console.error(
      `[daily-sync-trigger] GitHub dispatch failed (HTTP ${dispatch.status}): ${dispatch.detail ?? "unknown error"}`
    );
    return Response.json(
      {
        status: "error",
        runDate,
        githubStatus: dispatch.status,
        detail: dispatch.detail ?? "GitHub API request failed.",
      },
      { status: 502 }
    );
  }

  console.log(
    `[daily-sync-trigger] Dispatched ${GITHUB_WORKFLOW} for ${runDate} IST (HTTP ${dispatch.status}).`
  );
  return Response.json({
    status: "dispatched",
    runDate,
    githubStatus: dispatch.status,
    nextRun,
  });
};

export const config: Config = {
  // Cron runs in UTC (Asia/Kolkata = UTC+05:30, no DST):
  // 23:05 UTC -> 4:35 AM IST | 00:05 UTC -> 5:35 AM IST | 01:05 UTC -> 6:35 AM IST
  // 02:05 UTC -> 7:35 AM IST | 03:05 UTC -> 8:35 AM IST | 04:05 UTC -> 9:35 AM IST
  // 08:05 UTC -> 1:35 PM IST | 12:05 UTC -> 5:35 PM IST
  schedule: "5 0,1,2,3,4,8,12,23 * * *",
};
