# Spotify Stream Count Tracker & Catalog Analytics Dashboard

A full-stack, 100% free-tier, card-free automated daily stream tracker and dark-mode analytics dashboard built for a 55-track Spotify catalog (`Swami Maun Lahari (1).csv`).

All analytics, velocity metrics, milestone projections, and charts are computed strictly from recorded stream snapshots—zero AI summary layers.

---

## Architecture (100% Free Tier, Zero API Keys Required)

- **Frontend:** React + Vite + TypeScript + Tailwind CSS + Recharts + Lucide Icons (deployable on **Vercel** or **Netlify**).
  - Table-first layout: Milestone Celebration Hero Banner (for `100K`–`1M` crossings today), KPI Cards, Top Daily Gainers & Velocity Leaderboard, Catalog Growth Chart, and Milestone Tracker.
  - Top-right `100K Alerts` notification pill showing tracks within 5% or 5,000 streams of the next `100K` multiple (`100K`–`1M`).
- **Database:** **Supabase** (PostgreSQL) storing `tracks`, `daily_streams`, and `fetch_logs` (`sync_status`, `attempt_number`) with Row Level Security (RLS).
- **Primary Stream Source (Card-Free):** **Playwright (Headless Chromium)** inside a single reused browser context per run, navigating to `open.spotify.com/track/{id}` and intercepting Spotify Web Player's `api-partner.spotify.com/pathfinder/v1/query` (`getTrack` / `getAlbum`) GraphQL responses with strict `spotify:track:{id}` matching and header-scoped DOM fallback.
- **Smart Retry Cron (GitHub Actions):** Runs across `11 22,23,0,1,2,3,4,6,9,12,15 * * *` (**3:41 AM – 9:41 AM IST hourly** plus midday/evening checkpoints) with a fast pre-check (`--check-only` skips Chromium install when today is already updated) and `--smart-retry`:
  1. Immediately skips (exit `0`, no browser launched) if today's IST date already has `sync_status` = `updated` or `baseline`.
  2. Otherwise probes the **top 3 highest-stream active canary tracks** first. If all 3 match yesterday's count (`delta == 0`), logs `sync_status = 'stale'` and exits `0` for the next window; if at least 1 increased, fetches all remaining tracks and saves `updated`.
- **Optional Free Phone Alerts (`scripts/notify.py`):** Supports CallMeBot WhatsApp, Telegram Bot, and ntfy.sh push notifications (any unconfigured channel is skipped).

```text
.
├── .github/workflows/daily_fetch.yml   # Smart IST cron (5:13AM-9:13PM IST + fast precheck)
├── Swami Maun Lahari (1).csv           # Source catalog CSV (56 rows -> 55 unique tracks)
├── schema.sql                          # Tables, grants, RLS policies, + ALTER TABLE migration
├── requirements.txt                    # requests, python-dotenv, playwright
├── scripts/
│   ├── supabase_client.py              # Paginated PostgREST client & .env loader
│   ├── seed_tracks.py                  # Deduplicates strictly by Spotify Track Id and seeds DB
│   ├── fetch_streams.py                # Playwright Pathfinder + --smart-retry canary + --force
│   ├── notify.py                       # Optional CallMeBot / Telegram / ntfy phone alerts
│   └── tests/test_pipeline.py          # Unit tests for dedup, Pathfinder, canary, notify
├── src/
│   ├── data/catalogSeed.ts             # 55 unique tracks extracted from CSV for demo mode
│   ├── lib/
│   │   ├── analytics.ts                # Velocity, 1K–1M milestones, 100K alert detection
│   │   ├── csv.ts                      # Track ID/URL parser, deduplicating CSV import & export
│   │   ├── demoData.ts                 # Deterministic 90-day preview dataset for local testing
│   │   └── supabase.ts                 # Paginated Supabase reader & authenticated track mutations
│   └── components/                     # Celebration banner, alert bell, KPIs, table, charts
├── vercel.json                         # Vercel SPA configuration
└── netlify.toml                        # Netlify SPA configuration
```

---

## Step-by-Step Setup Guide

### 1. Supabase Setup (Database, Grants & RLS)
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**, paste the contents of `schema.sql`, and click **Run**.
   - Creates `tracks`, `daily_streams` (unique `(spotify_track_id, recorded_date)`), and `fetch_logs` (`sync_status`, `attempt_number`).
   - If upgrading an existing database created earlier, running the non-destructive `ALTER TABLE` migration block at the bottom of `schema.sql` adds `sync_status` and `attempt_number` without dropping data.
   - Enables explicit `GRANT` privileges and Row Level Security (`anon`/`authenticated` read, `service_role` write, `authenticated` track management).
3. Collect your credentials from **Project Settings → API Keys**:
   - `Project URL` (`VITE_SUPABASE_URL` / `SUPABASE_URL`)
   - `Publishable` (`sb_publishable_...`) or legacy `anon` public key (`VITE_SUPABASE_ANON_KEY`)
   - `Secret` (`sb_secret_...`) or legacy `service_role` secret key (`SUPABASE_SERVICE_ROLE_KEY` — **never** expose this in `VITE_*` variables!)
4. *(Optional, for adding/pausing tracks from the web UI)*: Go to **Authentication → Users → Add User** in Supabase to create an admin email/password login for the Track Management modal.

---

### 2. Seed Your 55 Unique Catalog Tracks
Copy `.env.example` to `.env` and fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, then run:

```bash
pip install -r requirements.txt

# Preview deduplication without writing to Supabase
python3 scripts/seed_tracks.py --dry-run

# Seed unique tracks into Supabase `tracks` table
python3 scripts/seed_tracks.py
```

**Deduplication behavior:**
- Reads `Swami Maun Lahari (1).csv` (56 rows) and deduplicates strictly by `Spotify Track Id`.
- Automatically skips duplicate row `#38` (*Swami Swayam Prakash*, `6tbWnRVfyxfwrqRzVImDiQ`), yielding **55 unique tracks**.
- Preserves all distinct regional/language releases that share titles (such as *Jay Jay Durge* in Marathi/Hindi/Gujarati/Bengali, *Parbramha*, and *Purnatva Prapti*) because each has a unique Spotify Track ID.

---

### 3. GitHub Actions Secrets & Optional Phone Notifications
In your GitHub repository, go to **Settings → Secrets and variables → Actions** and add:

| Secret Name | Required | Description |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase `sb_secret_...` or `service_role` key |
| `CALLMEBOT_PHONE` | Optional | WhatsApp number (e.g. `+91...`) for CallMeBot |
| `CALLMEBOT_APIKEY` | Optional | CallMeBot WhatsApp API key |
| `TELEGRAM_BOT_TOKEN` | Optional | Telegram BotFather token |
| `TELEGRAM_CHAT_ID` | Optional | Your Telegram chat/user ID |
| `NTFY_TOPIC_URL` | Optional | e.g. `https://ntfy.sh/your-private-topic` |
| `RAPIDAPI_KEYS` | Optional | Comma-separated RapidAPI keys (fallback only if Playwright fails) |

Scheduled runs execute across `11 22,23,0,1,2,3,4,6,9,12,15 * * *` (**3:41 AM – 9:41 AM IST hourly**, plus **11:41 AM, 2:41 PM, 5:41 PM, and 8:41 PM IST**) using `--smart-retry` (with a fast `--check-only` step that skips Chromium installation if today is already updated). Each daily scrape also automatically inspects the monitored artist discographies (`Guru Prasad`, `Swami Maun Lahari`, `Jagdish Bhalerao`, `Swami Aman Saar` via [scripts/artist_discovery.py](scripts/artist_discovery.py)), adds any newly uploaded releases directly to Supabase `tracks`, and includes them in that same run's stream counts. Manual runs via **Actions → Daily Spotify Stream Fetch → Run workflow** also expose a `force` checkbox (`--force`) to bypass smart-retry skip/canary checks.

> **Reliable Exact-Time Trigger via Netlify Scheduled Functions:** GitHub Actions free-tier `schedule` events can be delayed 2–7 hours or dropped under load. [netlify/functions/daily-sync-trigger.mts](netlify/functions/daily-sync-trigger.mts) runs on Netlify's scheduler (`5 0,1,2,3,4,8,12,23 * * *` UTC = **4:35 AM – 9:35 AM IST hourly**, plus **1:35 PM** and **5:35 PM IST**), checks Supabase `fetch_logs` for today's IST date, and immediately triggers `workflow_dispatch` on GitHub Actions only when today still needs syncing.

---

### 4. Deploy Dashboard to Vercel or Netlify

#### Vercel
1. Import the repository in [vercel.com](https://vercel.com) (framework preset: **Vite**).
2. Add Environment Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
3. Deploy (`vercel.json` is preconfigured).

#### Netlify (Dashboard + Reliable Morning Cron Trigger)
1. Connect the repository in [app.netlify.com](https://app.netlify.com) (`netlify.toml` builds with `npm run build`, publishes `dist`, and bundles functions with `esbuild`).
2. Add Environment Variables under **Site configuration → Environment variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `GITHUB_DISPATCH_TOKEN` *(Secret)* — Fine-grained GitHub PAT scoped to this repository with **Actions: Read and write** so Netlify's scheduled function can trigger `daily_fetch.yml`.
3. Redeploy once after adding/changing env vars so Netlify Functions pick up the new runtime values.

---

## Local Development & Testing

```bash
# Install frontend dependencies and start dashboard (Demo Preview Mode if .env isn't set)
npm install
npm run dev

# Type-check and build production bundle
npm run build

# Run Python unit tests
python3 -m unittest discover -s scripts/tests -v

# Run a live Playwright spot check locally on the first 5 tracks (no DB writes)
python3 -m playwright install chromium
python3 scripts/fetch_streams.py --dry-run --limit 5

# Simulate full run offline without Chromium
python3 scripts/fetch_streams.py --dry-run --mock
```
