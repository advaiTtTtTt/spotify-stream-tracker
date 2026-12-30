import {
  ActiveFilter,
  SortDirection,
  SortKey,
  TierFilter,
} from "../components/TrackLeaderboard";
import { DashboardTab, DisplayLanguage, MILESTONE_TIERS } from "../types/catalog";
import { DISPLAY_LANG_STORAGE_KEY } from "./localization";

export interface DashboardUrlState {
  tab: DashboardTab;
  searchQuery: string;
  activeFilter: ActiveFilter;
  tierFilter: TierFilter;
  sortKey: SortKey;
  sortDirection: SortDirection;
  displayLanguage: DisplayLanguage;
  selectedTrackId: string | null;
}

const VALID_SORT_KEYS: ReadonlySet<SortKey> = new Set([
  "song_name",
  "artist",
  "album_date",
  "latestStreams",
  "gain24h",
  "velocity7d",
  "velocity30d",
]);

const VALID_TIERS: ReadonlySet<string> = new Set([
  "all",
  "below_1k",
  ...MILESTONE_TIERS.map(String),
]);

export const DEFAULT_URL_STATE: DashboardUrlState = {
  tab: "overview",
  searchQuery: "",
  activeFilter: "all",
  tierFilter: "all",
  sortKey: "gain24h",
  sortDirection: "desc",
  displayLanguage: "en",
  selectedTrackId: null,
};

export function parseInitialDashboardUrlState(): DashboardUrlState {
  if (typeof window === "undefined") return DEFAULT_URL_STATE;
  const params = new URLSearchParams(window.location.search);

  const tabRaw = params.get("tab");
  const tab: DashboardTab = tabRaw === "comparisons" ? "comparisons" : "overview";

  const q = params.get("q") ?? "";

  const statusRaw = params.get("status");
  const activeFilter: ActiveFilter =
    statusRaw === "active" || statusRaw === "inactive" ? statusRaw : "all";

  const tierRaw = params.get("tier");
  const tierFilter: TierFilter =
    tierRaw && VALID_TIERS.has(tierRaw) ? (tierRaw as TierFilter) : "all";

  const sortRaw = params.get("sort");
  const sortKey: SortKey =
    sortRaw && VALID_SORT_KEYS.has(sortRaw as SortKey)
      ? (sortRaw as SortKey)
      : "gain24h";

  const dirRaw = params.get("dir");
  const sortDirection: SortDirection =
    dirRaw === "asc" || dirRaw === "desc" ? dirRaw : "desc";

  const langParam = params.get("lang");
  let displayLanguage: DisplayLanguage = "en";
  if (langParam === "en" || langParam === "mr") {
    displayLanguage = langParam;
  } else {
    try {
      const savedLang = localStorage.getItem(DISPLAY_LANG_STORAGE_KEY);
      if (savedLang === "en" || savedLang === "mr") {
        displayLanguage = savedLang;
      }
    } catch {
      // Ignore storage failures
    }
  }

  const trackRaw = (params.get("track") ?? "").trim();
  const selectedTrackId = /^[A-Za-z0-9]{22}$/.test(trackRaw) ? trackRaw : null;

  return {
    tab,
    searchQuery: q,
    activeFilter,
    tierFilter,
    sortKey,
    sortDirection,
    displayLanguage,
    selectedTrackId,
  };
}

export function syncDashboardUrlState(state: DashboardUrlState): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams();

  if (state.tab !== "overview") params.set("tab", state.tab);
  if (state.searchQuery.trim()) params.set("q", state.searchQuery.trim());
  if (state.activeFilter !== "all") params.set("status", state.activeFilter);
  if (state.tierFilter !== "all") params.set("tier", state.tierFilter);
  if (state.sortKey !== "gain24h") params.set("sort", state.sortKey);
  if (state.sortDirection !== "desc") params.set("dir", state.sortDirection);
  if (state.displayLanguage !== "en") params.set("lang", state.displayLanguage);
  if (state.selectedTrackId) params.set("track", state.selectedTrackId);

  const queryString = params.toString();
  const nextUrl = `${window.location.pathname}${queryString ? `?${queryString}` : ""}${window.location.hash}`;
  if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.replaceState(null, "", nextUrl);
  }
}
