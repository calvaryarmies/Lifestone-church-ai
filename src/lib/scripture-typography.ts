import type { ScriptDirection } from "@/types/audio-mode"

export type BundledScriptCategory =
  | "arabic"
  | "hebrew"
  | "ethiopic"
  | "devanagari"
  | "khmer"
  | "extended-latin"
  | "default"

export interface ScriptTypographyProfile {
  category: BundledScriptCategory
  fontFamily: string
  direction: ScriptDirection
  /** Cursive scripts like Arabic must not apply positive canvas letterSpacing */
  disableLetterSpacing: boolean
  /** Non-bicameral scripts should not apply uppercase/capitalize transforms */
  allowCaseTransform: boolean
  /** Scripts like Khmer may wrap on zero-width spaces or character clusters when ASCII spaces are scarce */
  clusterWrapFallback: boolean
}

export interface BundledOflFontMeta {
  id: string
  family: string
  scriptsCovered: string
  copyright: string
  licenseName: "SIL Open Font License 1.1"
  licenseRepoPath: string
  licenseUrl: string
}

export const BUNDLED_OFL_FONTS: readonly BundledOflFontMeta[] = [
  {
    id: "charis-sil",
    family: "Charis SIL",
    scriptsCovered: "Latin, Extended African/Indigenous Latin, IPA, Cyrillic",
    copyright: "Copyright (c) 1997-2023 SIL International",
    licenseName: "SIL Open Font License 1.1",
    licenseRepoPath: "public/fonts/licenses/charis-sil/OFL.txt",
    licenseUrl: "https://openfontlicense.org",
  },
  {
    id: "scheherazade-new",
    family: "Scheherazade New",
    scriptsCovered: "Arabic, Persian, Urdu, Uyghur (RTL)",
    copyright: "Copyright (c) 1994-2023 SIL International",
    licenseName: "SIL Open Font License 1.1",
    licenseRepoPath: "public/fonts/licenses/scheherazade-new/OFL.txt",
    licenseUrl: "https://openfontlicense.org",
  },
  {
    id: "noto-sans-ethiopic",
    family: "Noto Sans Ethiopic",
    scriptsCovered: "Ethiopic — Amharic, Tigrinya, Ge'ez, Oromo/Alaba",
    copyright: "Copyright 2022 The Noto Project Authors",
    licenseName: "SIL Open Font License 1.1",
    licenseRepoPath: "public/fonts/licenses/noto-sans-ethiopic/OFL.txt",
    licenseUrl: "https://openfontlicense.org",
  },
  {
    id: "noto-sans-devanagari",
    family: "Noto Sans Devanagari",
    scriptsCovered: "Devanagari — Hindi, Marathi, Nepali, Ahirani, Sanskrit",
    copyright: "Copyright 2022 The Noto Project Authors",
    licenseName: "SIL Open Font License 1.1",
    licenseRepoPath: "public/fonts/licenses/noto-sans-devanagari/OFL.txt",
    licenseUrl: "https://openfontlicense.org",
  },
  {
    id: "noto-sans-khmer",
    family: "Noto Sans Khmer",
    scriptsCovered: "Khmer (Cambodian)",
    copyright: "Copyright 2022 The Noto Project Authors",
    licenseName: "SIL Open Font License 1.1",
    licenseRepoPath: "public/fonts/licenses/noto-sans-khmer/OFL.txt",
    licenseUrl: "https://openfontlicense.org",
  },
] as const

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/
const HEBREW_RE = /[\u0590-\u05FF\uFB1D-\uFB4F]/
const ETHIOPIC_RE = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF\uAB00-\uAB2F]/
const DEVANAGARI_RE = /[\u0900-\u097F\uA8E0-\uA8FF]/
const KHMER_RE = /[\u1780-\u17FF\u19E0-\u19FF]/
const EXTENDED_LATIN_OR_CYRILLIC_RE = /[\u0180-\u02AF\u0300-\u036F\u0400-\u04FF\u1E00-\u1EFF]/

export function detectScriptFromText(sampleText?: string | null): BundledScriptCategory | null {
  if (!sampleText) return null
  if (ARABIC_RE.test(sampleText)) return "arabic"
  if (HEBREW_RE.test(sampleText)) return "hebrew"
  if (ETHIOPIC_RE.test(sampleText)) return "ethiopic"
  if (DEVANAGARI_RE.test(sampleText)) return "devanagari"
  if (KHMER_RE.test(sampleText)) return "khmer"
  if (EXTENDED_LATIN_OR_CYRILLIC_RE.test(sampleText)) return "extended-latin"
  return null
}

export function resolveScriptTypography(params: {
  script?: string | null
  direction?: ScriptDirection | null
  sampleText?: string | null
  preferCharisForLatin?: boolean
}): ScriptTypographyProfile {
  const rawScript = (params.script ?? "").trim().toLowerCase()
  const detected = detectScriptFromText(params.sampleText)

  if (
    rawScript.includes("arab") ||
    rawScript.includes("aran") ||
    detected === "arabic"
  ) {
    return {
      category: "arabic",
      fontFamily: "Scheherazade New",
      direction: params.direction ?? "rtl",
      disableLetterSpacing: true,
      allowCaseTransform: false,
      clusterWrapFallback: false,
    }
  }

  if (rawScript.includes("hebr") || detected === "hebrew") {
    return {
      category: "hebrew",
      fontFamily: "Charis SIL",
      direction: params.direction ?? "rtl",
      disableLetterSpacing: false,
      allowCaseTransform: false,
      clusterWrapFallback: false,
    }
  }

  if (rawScript.includes("ethi") || detected === "ethiopic") {
    return {
      category: "ethiopic",
      fontFamily: "Noto Sans Ethiopic",
      direction: params.direction ?? "ltr",
      disableLetterSpacing: false,
      allowCaseTransform: false,
      clusterWrapFallback: false,
    }
  }

  if (rawScript.includes("deva") || detected === "devanagari") {
    return {
      category: "devanagari",
      fontFamily: "Noto Sans Devanagari",
      direction: params.direction ?? "ltr",
      disableLetterSpacing: false,
      allowCaseTransform: false,
      clusterWrapFallback: false,
    }
  }

  if (rawScript.includes("khmr") || rawScript.includes("khmer") || detected === "khmer") {
    return {
      category: "khmer",
      fontFamily: "Noto Sans Khmer",
      direction: params.direction ?? "ltr",
      disableLetterSpacing: true,
      allowCaseTransform: false,
      clusterWrapFallback: true,
    }
  }

  if (
    params.preferCharisForLatin ||
    rawScript.includes("latn") ||
    rawScript.includes("cyrl") ||
    detected === "extended-latin"
  ) {
    return {
      category: "extended-latin",
      fontFamily: "Charis SIL",
      direction: params.direction ?? "ltr",
      disableLetterSpacing: false,
      allowCaseTransform: true,
      clusterWrapFallback: false,
    }
  }

  return {
    category: "default",
    fontFamily: "",
    direction: params.direction ?? "ltr",
    disableLetterSpacing: false,
    allowCaseTransform: true,
    clusterWrapFallback: false,
  }
}
