export interface TrackFamilyMetadata {
  work_id: string;
  work_title: string;
  language: "mr" | "hi" | "gu" | "bn" | "en";
}

export const LANGUAGE_LABELS: Record<string, string> = {
  mr: "Marathi",
  hi: "Hindi",
  gu: "Gujarati",
  bn: "Bengali",
  en: "English",
};

export const LANGUAGE_SHORT_BADGE: Record<string, string> = {
  mr: "MR",
  hi: "HI",
  gu: "GU",
  bn: "BN",
  en: "EN",
};

/**
 * Default composition families (work_id) & language tags for known catalog versions
 * so Marathi, Hindi, Gujarati, Bengali, and English releases group cleanly even before
 * manual work_id backfill in Supabase `tracks`.
 * Any non-empty `work_id` / `language` column in Supabase overrides these defaults.
 */
export const CATALOG_FAMILY_SEED_MAP: Record<string, TrackFamilyMetadata> = {
  // Swami Maun Lahari family
  "1t7U1g4y238jrKZ8eJURGH": { work_id: "swami-maun-lahari", work_title: "Swami Maun Lahari", language: "mr" },
  "10LkURglvEtAHBz1CeQkZ8": { work_id: "swami-maun-lahari", work_title: "Swami Maun Lahari", language: "gu" },
  "0I6w206ZH6zxgXmJpZ858Y": { work_id: "swami-maun-lahari", work_title: "Swami Maun Lahari", language: "en" },
  "2RouPpt6IIOvwGM7TSNp6o": { work_id: "swami-maun-lahari", work_title: "Swami Maun Lahari", language: "mr" },

  // Jay Jay Durge family (MR / HI / GU / BN)
  "7pnNWGdZQpD63BIu6S9Znx": { work_id: "jay-jay-durge", work_title: "Jay Jay Durge", language: "mr" },
  "547TTMSj2GQmMoXHx5PAkh": { work_id: "jay-jay-durge", work_title: "Jay Jay Durge", language: "hi" },
  "0dyl94QjsYu0WIu6WeFrsQ": { work_id: "jay-jay-durge", work_title: "Jay Jay Durge", language: "gu" },
  "5uSizFNbu4Qhk29JMFfmKl": { work_id: "jay-jay-durge", work_title: "Jay Jay Durge", language: "bn" },

  // Ananya Bhakt
  "2QIIToYhqo1lk1ZFTe8Bhv": { work_id: "ananya-bhakt", work_title: "Ananya Bhakt", language: "mr" },
  "2sjcYEW1YAuoSzYZFf7Api": { work_id: "ananya-bhakt", work_title: "Ananya Bhakt", language: "hi" },

  // Jagdabhas Tu Nahi
  "0JLJQ3pTQw3P9KYpVAoiZq": { work_id: "jagdabhas-tu-nahi", work_title: "Jagdabhas Tu Nahi", language: "mr" },
  "5eGvGwIQvyJHM2uDOJmZwE": { work_id: "jagdabhas-tu-nahi", work_title: "Jagdabhas Tu Nahi", language: "hi" },

  // Gajanana Adipurusha
  "5kWVASu7xClF5GDtkS59p1": { work_id: "gajanana-adipurusha", work_title: "Gajanana Adipurusha", language: "mr" },
  "4ck6rz5lMw4O0dp0oKqQxs": { work_id: "gajanana-adipurusha", work_title: "Gajanana Adipurusha", language: "hi" },

  // Parabrahma
  "6mm7xb3IfG0p0vkKzt6aCC": { work_id: "parabrahma", work_title: "Parabrahma", language: "mr" },
  "3x4sbJplwAoHYOqGAxG0Vi": { work_id: "parabrahma", work_title: "Parabrahma", language: "hi" },

  // Purnatva Prapti
  "5I7DuRlOC23uUAY9Sv0BNu": { work_id: "purnatva-prapti", work_title: "Purnatva Prapti", language: "mr" },
  "4rWXSrxrcGgbz8JQRtKeSJ": { work_id: "purnatva-prapti", work_title: "Purnatva Prapti", language: "hi" },

  // Chidanand Swarup
  "5eoC8JgyT2M12t6q9eKQTG": { work_id: "chidanand-swarup", work_title: "Chidanand Swarup", language: "mr" },
  "1b7fL2zNcOUlLqWwUrGaT8": { work_id: "chidanand-swarup", work_title: "Chidanand Swarup", language: "hi" },

  // Ant Lagena Re Samartha / Ant Mile Na
  "4tvgOoEocgmCWrYVPRl8hs": { work_id: "ant-lagena-re-samartha", work_title: "Ant Lagena Re Samartha", language: "mr" },
  "0vaJD6NRtkG6PYo57vktiw": { work_id: "ant-lagena-re-samartha", work_title: "Ant Lagena Re Samartha", language: "hi" },

  // Tujhi Leela / Teri Leela
  "1GQ30kI1pJCNOAKpOhkcRS": { work_id: "tujhi-leela", work_title: "Tujhi Leela / Teri Leela", language: "mr" },
  "3MSjlJlLfxMS2BXQyPP8lU": { work_id: "tujhi-leela", work_title: "Tujhi Leela / Teri Leela", language: "hi" },

  // Jo Jo Re
  "2Xs3KrUzJ6Q3ukAnt1DLyM": { work_id: "jo-jo-re", work_title: "Jo Jo Re Bala / Lala", language: "mr" },
  "4WUHIngiTkNMKfmgDgxqBJ": { work_id: "jo-jo-re", work_title: "Jo Jo Re Bala / Lala", language: "hi" },

  // Kaun Siddha
  "372ax4xjtC6DIBs17y4Uoy": { work_id: "kaun-siddha", work_title: "Kaun Siddha Karega", language: "mr" },
  "7aQoJM8bDnhBDrpx7adK40": { work_id: "kaun-siddha", work_title: "Kaun Siddha Karega", language: "hi" },

  // Sadguru Varnan
  "48AJRnMjENGH0IzXz3DGdq": { work_id: "sadguru-varnan", work_title: "Sadguru Varnan", language: "mr" },
  "1YNQoS74TzP4ThuagQ73t9": { work_id: "sadguru-varnan", work_title: "Sadguru Varnan", language: "hi" },

  // Jiv Tochi Ase Shiv / Jiv Wahi Hai Shiv
  "1yvKffZhullJgufdOQGsA0": { work_id: "jiv-tochi-shiv", work_title: "Jiv Tochi Ase Shiv", language: "mr" },
  "5naABGMkCvq7X5SVEs1BP0": { work_id: "jiv-tochi-shiv", work_title: "Jiv Tochi Ase Shiv", language: "hi" },

  // Anatho Ke Nath / Anathanche Nath
  "3kP4heKJniJzViTfM8GP2f": { work_id: "anathanche-nath", work_title: "Anathanche Nath", language: "mr" },
  "4ANsgkFVnZ7SEabuX1rOUD": { work_id: "anathanche-nath", work_title: "Anathanche Nath", language: "hi" },

  // Swami Premacha Sagar / Prem Ka Saagar
  "6nWmQDvZXIFvn66qyczqFV": { work_id: "swami-prem-sagar", work_title: "Swami Premacha Sagar", language: "mr" },
  "7alEfMPkhXr40HjXOUuEDK": { work_id: "swami-prem-sagar", work_title: "Swami Premacha Sagar", language: "hi" },

  // Swami Dayecha Sagar / Daya Ka Sagar
  "23ePMHi1wTu2m2tXFetS4p": { work_id: "swami-dayecha-sagar", work_title: "Swami Dayecha Sagar", language: "mr" },
  "53tc5IAuHZ0ELN1SSPXQZJ": { work_id: "swami-dayecha-sagar", work_title: "Swami Dayecha Sagar", language: "hi" },

  // Pativrata Anasuya
  "1yvnEVWVu6UWC5UaAtIqcM": { work_id: "pativrata-anasuya", work_title: "Pativrata Anasuya", language: "mr" },
  "3KjLxNRmbcGDRv8DSUrr9f": { work_id: "pativrata-anasuya", work_title: "Pativrata Anasuya", language: "hi" },
};

export function inferLanguageFromText(songName: string, album?: string | null): string {
  const combined = `${songName} ${album ?? ""}`.toLowerCase();
  if (combined.includes("(gujarati)") || combined.includes("(गुजराती)") || /[\u0A80-\u0AFF]/.test(combined)) {
    return "gu";
  }
  if (combined.includes("(bengali)") || combined.includes("(bangla)") || /[\u0980-\u09FF]/.test(combined)) {
    return "bn";
  }
  if (combined.includes("(marathi)") || combined.includes("(मराठी)")) {
    return "mr";
  }
  if (combined.includes("(hindi)") || combined.includes("(हिंदी)")) {
    return "hi";
  }
  if (/[\u0900-\u097F]/.test(combined)) {
    return "mr";
  }
  return "en";
}

export function resolveTrackLanguage(track: {
  spotify_track_id: string;
  language?: string | null;
  song_name: string;
  album?: string | null;
}): string {
  const dbLang = track.language?.trim().toLowerCase();
  if (dbLang) return dbLang;
  const seed = CATALOG_FAMILY_SEED_MAP[track.spotify_track_id];
  if (seed) return seed.language;
  return inferLanguageFromText(track.song_name, track.album);
}

export function resolveTrackWorkFamily(track: {
  spotify_track_id: string;
  work_id?: string | null;
}): { workId: string; workTitle: string } | null {
  const dbWork = track.work_id?.trim();
  if (dbWork) {
    const title = dbWork
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
    return { workId: dbWork, workTitle: title || dbWork };
  }
  const seed = CATALOG_FAMILY_SEED_MAP[track.spotify_track_id];
  if (!seed) return null;
  return { workId: seed.work_id, workTitle: seed.work_title };
}
