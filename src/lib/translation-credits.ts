import type { VerseRenderData } from "@/types/broadcast"
import type { WorldPackManifest } from "@/types/world"
import { CREDITS_REGISTRY, getCreditEntryById } from "@/data/credits-registry"

export interface TranslationAttribution {
  abbreviation: string
  title: string
  language: string
  releaseId: string
  cutoffDate?: string
  edition?: string
  schemaVersion?: number
  licenseVersion: string
  licenseUrl?: string
  publisherLinkText: string
  url: string
  creditText: string
  creditPrefix: string
  creditSuffix: string
}

export interface AudioBibleCreditContext {
  bibleId: string
  abbreviation: string
  name: string
  languageName: string
  copyrightText: string
  direction?: "ltr" | "rtl"
  scriptFontFamily?: string
}

/**
 * Structured registry of default bundled translation attributions driven alongside
 * the central `CREDITS_REGISTRY`.
 */
export const TRANSLATION_ATTRIBUTIONS: Record<string, TranslationAttribution> = {
  KJV: {
    abbreviation: "KJV",
    title: "King James Version",
    language: "en",
    releaseId: "KJV-1769",
    licenseVersion: "Public Domain",
    publisherLinkText: "Public Domain",
    url: "https://ebible.org/eng-kjv2006/copr.htm",
    creditText:
      "Holy Bible, Authorised King James Version (KJV). Public Domain.",
    creditPrefix: "Holy Bible, Authorised King James Version (KJV). ",
    creditSuffix: " — ",
  },
  SPARV: {
    abbreviation: "SpaRV",
    title: "Reina-Valera 1909",
    language: "es",
    releaseId: "SpaRV-1909",
    licenseVersion: "Public Domain",
    publisherLinkText: "Public Domain",
    url: "https://ebible.org/sparv1909/copr.htm",
    creditText:
      "Santa Biblia Reina-Valera 1909 (SpaRV). Dominio Público (Public Domain).",
    creditPrefix: "Santa Biblia Reina-Valera 1909 (SpaRV). ",
    creditSuffix: " — ",
  },
  FREJND: {
    abbreviation: "FreJND",
    title: "Bible J.N. Darby",
    language: "fr",
    releaseId: "FreJND-1885",
    licenseVersion: "Public Domain",
    publisherLinkText: "Public Domain",
    url: "https://ebible.org/frajnd/copr.htm",
    creditText:
      "La Sainte Bible, traduction John Nelson Darby (FreJND). Domaine public (Public Domain).",
    creditPrefix: "La Sainte Bible, traduction John Nelson Darby (FreJND). ",
    creditSuffix: " — ",
  },
  PORBLIVRE: {
    abbreviation: "PorBLivre",
    title: "Bíblia Livre",
    language: "pt",
    releaseId: "PorBLivre",
    licenseVersion: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    publisherLinkText: "Bíblia Livre (CC BY-SA 4.0)",
    url: "https://ebible.org/porblt/copr.htm",
    creditText:
      "Bíblia Livre (PorBLivre). Utilizada sob licença Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0).",
    creditPrefix: "Bíblia Livre (PorBLivre). Utilizada sob licença ",
    creditSuffix: " — ",
  },
  NTBT: {
    abbreviation: "NTBT",
    title: "Nueva Traducción BibliaTodo",
    language: "es",
    releaseId: "NTBT-2026-11-06",
    cutoffDate: "2026-11-06",
    edition: "texto",
    schemaVersion: 3,
    licenseVersion: "1.7 (2026-11-12)",
    licenseUrl: "https://www.bibliatodo.org/es/ntbt/",
    publisherLinkText: "BibliaTodo Bible Society",
    url: "https://www.bibliatodo.org/es/ntbt/",
    creditText:
      "Santa Biblia, Nueva Traducción BibliaTodo (NTBT). Publicada por BibliaTodo Bible Society, sello editorial de BibliaTodo LLC. https://www.bibliatodo.org/es/ntbt/",
    creditPrefix: "Santa Biblia, Nueva Traducción BibliaTodo (NTBT). Publicada por ",
    creditSuffix: ", sello editorial de BibliaTodo LLC. ",
  },
  BTNT: {
    abbreviation: "BTNT",
    title: "BibliaTodo New Translation",
    language: "en",
    releaseId: "BTNT-2026-11-06",
    cutoffDate: "2026-11-06",
    edition: "texto",
    schemaVersion: 3,
    licenseVersion: "1.7 (2026-11-12)",
    licenseUrl: "https://www.bibliatodo.org/en/btnt/",
    publisherLinkText: "BibliaTodo Bible Society",
    url: "https://www.bibliatodo.org/en/btnt/",
    creditText:
      "Holy Bible, BibliaTodo New Translation (BTNT). Published by BibliaTodo Bible Society, an imprint of BibliaTodo LLC. https://www.bibliatodo.org/en/btnt/",
    creditPrefix: "Holy Bible, BibliaTodo New Translation (BTNT). Published by ",
    creditSuffix: ", an imprint of BibliaTodo LLC. ",
  },
}

export function getTranslationAttribution(
  abbreviation?: string | null
): TranslationAttribution | null {
  if (!abbreviation) return null
  return TRANSLATION_ATTRIBUTIONS[abbreviation.trim().toUpperCase()] ?? null
}

export interface AudioBibleCreditSlideInput {
  abbreviation: string
  name: string
  copyrightText: string
}

/**
 * Builds a clean Credits Slide reusing the existing VerseRenderData / live-output / NDI path.
 * Note: Normal Scripture NDI overlays remain reference + abbreviation only; full attribution
 * appears exclusively when projecting this Credits Slide.
 */
export function toTranslationCreditsSlide(
  abbreviation: string = "KJV",
  worldPack?: WorldPackManifest | null,
  audioBible?: (AudioBibleCreditSlideInput | AudioBibleCreditContext) | null
): VerseRenderData {
  if (audioBible) {
    const fcbh = getCreditEntryById("fcbh-bible-brain")
    const sourceLine = "Source: Faith Comes By Hearing / Bible Brain"
    const body = audioBible.copyrightText?.trim()
      ? `${audioBible.copyrightText.trim()} — ${sourceLine}`
      : `${fcbh?.creditText ?? sourceLine}`
    return {
      reference: `${audioBible.name} (${audioBible.abbreviation}) · Audio Mode`,
      segments: [{ text: body }],
    }
  }
  if (worldPack) {
    const ebible = getCreditEntryById("ebible")
    return {
      reference: `${worldPack.name} (${worldPack.abbreviation}) · v${worldPack.packVersion}`,
      segments: [
        {
          text: `${worldPack.creditText} (${worldPack.licenseName}) — ${worldPack.sourceUrl}${
            ebible ? " · Sourced via eBible.org" : ""
          }`,
        },
      ],
    }
  }

  const attr = getTranslationAttribution(abbreviation) ?? TRANSLATION_ATTRIBUTIONS.KJV
  return {
    reference: `${attr.title} (${attr.abbreviation}) · ${attr.releaseId}`,
    segments: [
      {
        text: attr.creditText,
      },
    ],
  }
}

export { CREDITS_REGISTRY }
