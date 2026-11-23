export interface WorldCountrySuggestion {
  code: string;
  name: string;
  suggestedLanguages: string[];
}

export interface WorldLanguageOption {
  code: string;
  name: string;
  nativeName: string;
  countries: string[];
}

export const WORLD_COUNTRY_SUGGESTIONS: WorldCountrySuggestion[] = [
  { code: "NG", name: "Nigeria", suggestedLanguages: ["yo", "ig", "ha", "pcm", "en"] },
  { code: "GH", name: "Ghana", suggestedLanguages: ["tw", "ee", "gaa", "en"] },
  { code: "KE", name: "Kenya", suggestedLanguages: ["sw", "ki", "luo", "en"] },
  { code: "TZ", name: "Tanzania", suggestedLanguages: ["sw", "en"] },
  { code: "ZA", name: "South Africa", suggestedLanguages: ["zu", "xh", "af", "st", "en"] },
  { code: "BR", name: "Brazil", suggestedLanguages: ["pt"] },
  { code: "PT", name: "Portugal", suggestedLanguages: ["pt"] },
  { code: "AO", name: "Angola", suggestedLanguages: ["pt", "umb"] },
  { code: "MZ", name: "Mozambique", suggestedLanguages: ["pt", "sw"] },
  { code: "MX", name: "Mexico", suggestedLanguages: ["es"] },
  { code: "CO", name: "Colombia", suggestedLanguages: ["es"] },
  { code: "AR", name: "Argentina", suggestedLanguages: ["es"] },
  { code: "ES", name: "Spain", suggestedLanguages: ["es", "ca", "eu"] },
  { code: "FR", name: "France", suggestedLanguages: ["fr"] },
  { code: "CD", name: "DR Congo", suggestedLanguages: ["fr", "ln", "sw"] },
  { code: "BJ", name: "Benin", suggestedLanguages: ["fr", "yo", "fon"] },
  { code: "DE", name: "Germany", suggestedLanguages: ["de"] },
  { code: "PH", name: "Philippines", suggestedLanguages: ["tl", "ceb", "en"] },
  { code: "IN", name: "India", suggestedLanguages: ["hi", "ta", "te", "ml", "en"] },
  { code: "KR", name: "South Korea", suggestedLanguages: ["ko"] },
  { code: "JP", name: "Japan", suggestedLanguages: ["ja"] },
  { code: "CN", name: "China", suggestedLanguages: ["zh"] },
  { code: "UA", name: "Ukraine", suggestedLanguages: ["uk"] },
];

export const WORLD_LANGUAGE_LABELS: Record<string, { name: string; nativeName: string }> = {
  yo: { name: "Yoruba", nativeName: "Yorùbá" },
  ig: { name: "Igbo", nativeName: "Asụsụ Igbo" },
  ha: { name: "Hausa", nativeName: "Harshen Hausa" },
  pcm: { name: "Nigerian Pidgin", nativeName: "Naijá" },
  pt: { name: "Portuguese", nativeName: "Português" },
  es: { name: "Spanish", nativeName: "Español" },
  fr: { name: "French", nativeName: "Français" },
  sw: { name: "Swahili", nativeName: "Kiswahili" },
  tw: { name: "Twi (Akan)", nativeName: "Twi" },
  zu: { name: "Zulu", nativeName: "isiZulu" },
  de: { name: "German", nativeName: "Deutsch" },
  tl: { name: "Tagalog", nativeName: "Tagalog" },
  ko: { name: "Korean", nativeName: "한국어" },
  en: { name: "English", nativeName: "English" },
};

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function getCoverageBadgeLabel(coverage: string): {
  label: string;
  detail: string;
} {
  if (coverage === "full") {
    return { label: "Full Bible", detail: "OT & NT (66 books)" };
  }
  if (coverage === "nt") {
    return { label: "NT Only", detail: "New Testament (27 books)" };
  }
  return { label: "Portions", detail: "Partial book coverage" };
}
