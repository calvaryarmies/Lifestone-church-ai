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
  { code: "NG", name: "Nigeria", suggestedLanguages: ["hau", "ibo", "yor", "ha", "ig", "yo", "pcm", "en", "eng"] },
  { code: "GH", name: "Ghana", suggestedLanguages: ["twi", "aka", "ewe", "gaa", "tw", "ee", "en", "eng"] },
  { code: "KE", name: "Kenya", suggestedLanguages: ["swh", "swa", "kik", "luo", "sw", "ki", "en", "eng"] },
  { code: "TZ", name: "Tanzania", suggestedLanguages: ["swh", "swa", "sw", "en", "eng"] },
  { code: "ZA", name: "South Africa", suggestedLanguages: ["zul", "xho", "afr", "sot", "zu", "xh", "af", "st", "en", "eng"] },
  { code: "BR", name: "Brazil", suggestedLanguages: ["por", "pt"] },
  { code: "PT", name: "Portugal", suggestedLanguages: ["por", "pt"] },
  { code: "AO", name: "Angola", suggestedLanguages: ["por", "umb", "pt"] },
  { code: "MZ", name: "Mozambique", suggestedLanguages: ["por", "swh", "pt", "sw"] },
  { code: "MX", name: "Mexico", suggestedLanguages: ["spa", "es"] },
  { code: "CO", name: "Colombia", suggestedLanguages: ["spa", "es"] },
  { code: "AR", name: "Argentina", suggestedLanguages: ["spa", "es"] },
  { code: "ES", name: "Spain", suggestedLanguages: ["spa", "cat", "eus", "es", "ca", "eu"] },
  { code: "FR", name: "France", suggestedLanguages: ["fra", "fre", "fr"] },
  { code: "CD", name: "DR Congo", suggestedLanguages: ["fra", "lin", "swh", "fr", "ln", "sw"] },
  { code: "BJ", name: "Benin", suggestedLanguages: ["fra", "yor", "fon", "fr", "yo"] },
  { code: "DE", name: "Germany", suggestedLanguages: ["deu", "ger", "de"] },
  { code: "PH", name: "Philippines", suggestedLanguages: ["tgl", "ceb", "ilo", "tl", "en", "eng"] },
  { code: "IN", name: "India", suggestedLanguages: ["hin", "tam", "tel", "mal", "ben", "hi", "ta", "te", "ml", "en", "eng"] },
  { code: "ID", name: "Indonesia", suggestedLanguages: ["ind", "jav", "sun", "id"] },
  { code: "PG", name: "Papua New Guinea", suggestedLanguages: ["tpi", "hmo", "en", "eng"] },
  { code: "KR", name: "South Korea", suggestedLanguages: ["kor", "ko"] },
  { code: "JP", name: "Japan", suggestedLanguages: ["jpn", "ja"] },
  { code: "CN", name: "China", suggestedLanguages: ["cmn", "zho", "zh"] },
  { code: "UA", name: "Ukraine", suggestedLanguages: ["ukr", "uk"] },
  { code: "EG", name: "Egypt", suggestedLanguages: ["arb", "arz", "ara", "ar"] },
];

export const WORLD_LANGUAGE_LABELS: Record<string, { name: string; nativeName: string }> = {
  yo: { name: "Yoruba", nativeName: "Yorùbá" },
  yor: { name: "Yoruba", nativeName: "Yorùbá" },
  ig: { name: "Igbo", nativeName: "Asụsụ Igbo" },
  ibo: { name: "Igbo", nativeName: "Igbo" },
  ha: { name: "Hausa", nativeName: "Harshen Hausa" },
  hau: { name: "Hausa", nativeName: "Hausa" },
  pcm: { name: "Nigerian Pidgin", nativeName: "Naijá" },
  pt: { name: "Portuguese", nativeName: "Português" },
  por: { name: "Portuguese", nativeName: "Português" },
  es: { name: "Spanish", nativeName: "Español" },
  spa: { name: "Spanish", nativeName: "Español" },
  fr: { name: "French", nativeName: "Français" },
  fra: { name: "French", nativeName: "Français" },
  sw: { name: "Swahili", nativeName: "Kiswahili" },
  swh: { name: "Swahili", nativeName: "Kiswahili" },
  tw: { name: "Twi (Akan)", nativeName: "Twi" },
  twi: { name: "Twi (Akan)", nativeName: "Twi" },
  zu: { name: "Zulu", nativeName: "isiZulu" },
  zul: { name: "Zulu", nativeName: "isiZulu" },
  de: { name: "German", nativeName: "Deutsch" },
  deu: { name: "German", nativeName: "Deutsch" },
  tl: { name: "Tagalog", nativeName: "Tagalog" },
  tgl: { name: "Tagalog", nativeName: "Tagalog" },
  ko: { name: "Korean", nativeName: "한국어" },
  kor: { name: "Korean", nativeName: "한국어" },
  ar: { name: "Arabic", nativeName: "العربية" },
  arb: { name: "Arabic", nativeName: "العربية" },
  en: { name: "English", nativeName: "English" },
  eng: { name: "English", nativeName: "English" },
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
