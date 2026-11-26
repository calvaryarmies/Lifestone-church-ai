export type CreditCategory =
  | "software"
  | "bible-translation"
  | "scripture-archive"
  | "audio-scripture"
  | "open-license-packs"
  | "typography"

export interface CreditRegistryEntry {
  id: string
  name: string
  category: CreditCategory
  whatWeUse: string
  howLicensedOrPermitted: string
  licenseName: string
  licenseUrl?: string
  creditText: string
  fullNoticeText?: string
  url: string
  secondaryUrl?: string
  secondaryUrlLabel?: string
}

/**
 * Exact MIT License copyright and permission notice copied verbatim from the repository LICENSE file.
 */
export const RHEMA_MIT_NOTICE = `MIT License

Copyright (c) 2025 OpenBezal

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`

/**
 * Central source-of-truth registry of all upstream software, Scripture texts,
 * regional packs, streaming audio sources, and bundled typography in Lifestone.
 *
 * Wording policy: always state "used with permission" or "used under licence" —
 * never imply endorsement or third-party logos.
 */
export const CREDITS_REGISTRY: readonly CreditRegistryEntry[] = [
  {
    id: "rhema",
    name: "Rhema (OpenBezal)",
    category: "software",
    whatWeUse:
      "Foundational open-source real-time Scripture detection, desktop presentation architecture, and NDI broadcast engine upon which Lifestone builds.",
    howLicensedOrPermitted: "Used under licence (MIT License).",
    licenseName: "MIT License",
    licenseUrl: "https://opensource.org/licenses/MIT",
    creditText:
      "Portions of Lifestone are derived from Rhema — Copyright (c) 2025 OpenBezal, used under the MIT License.",
    fullNoticeText: RHEMA_MIT_NOTICE,
    url: "https://github.com/OpenBezal/rhema",
  },
  {
    id: "bibliatodo",
    name: "BibliaTodo (NTBT & BTNT)",
    category: "bible-translation",
    whatWeUse:
      "Nueva Traducción BibliaTodo (NTBT, Spanish) bundled offline and BibliaTodo New Translation (BTNT, English) attribution support.",
    howLicensedOrPermitted:
      "Used under licence (BibliaTodo Bible Society / BibliaTodo LLC License v1.7, 2026-11-12).",
    licenseName: "BibliaTodo License v1.7",
    licenseUrl: "https://www.bibliatodo.org/es/ntbt/",
    creditText:
      "Santa Biblia, Nueva Traducción BibliaTodo (NTBT). Publicada por BibliaTodo Bible Society, sello editorial de BibliaTodo LLC. https://www.bibliatodo.org/es/ntbt/ · Holy Bible, BibliaTodo New Translation (BTNT). Published by BibliaTodo Bible Society, an imprint of BibliaTodo LLC. https://www.bibliatodo.org/en/btnt/",
    url: "https://www.bibliatodo.org/es/ntbt/",
    secondaryUrl: "https://www.bibliatodo.org/en/btnt/",
    secondaryUrlLabel: "BTNT (English)",
  },
  {
    id: "ebible",
    name: "eBible.org",
    category: "scripture-archive",
    whatWeUse:
      "Cleared redistributable regional Bible translations converted into optional offline World Mode Scripture packs.",
    howLicensedOrPermitted:
      "Used with written permission from eBible.org (Michael Johnson) and under each translation's individual open licence or Public Domain dedication.",
    licenseName: "Written Permission & Per-Translation Open Licences",
    licenseUrl: "https://ebible.org/find/",
    creditText:
      "Regional Scripture texts sourced from eBible.org (curated by Michael Johnson) and used with permission in accordance with each translation's individual copyright and licence page.",
    url: "https://ebible.org/find/",
  },
  {
    id: "fcbh-bible-brain",
    name: "Faith Comes By Hearing / Bible Brain",
    category: "audio-scripture",
    whatWeUse:
      "Optional online-only Audio Mode streaming chapter audio, synchronized verse timestamps, and matching Scripture text.",
    howLicensedOrPermitted:
      "Used with written permission under Faith Comes By Hearing / Bible Brain API terms; provided completely free of charge to users.",
    licenseName: "Bible Brain API Terms (Used with Permission)",
    licenseUrl: "https://www.faithcomesbyhearing.com/bible-brain",
    creditText:
      "Source: Faith Comes By Hearing / Bible Brain. Scripture audio, synchronized verse timings, and matching Bible texts streamed free of charge with per-Bible copyright notices displayed as provided by each rights holder.",
    url: "https://www.faithcomesbyhearing.com/bible-brain",
  },
  {
    id: "cc-by-sa-packs",
    name: "Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0) Bible Packs",
    category: "open-license-packs",
    whatWeUse:
      "Unmodified open-licensed World Mode Bible packs (including translations by Wycliffe Bible Translators, Biblica, Door43 / unfoldingWord, Bridge Connectivity Solutions, Pioneer Bible Translators, and The Word for the World).",
    howLicensedOrPermitted:
      "Used under licence — Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0), redistributed unmodified with full attribution and per-pack licence notices preserved.",
    licenseName: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    creditText:
      "CC BY-SA 4.0 World Mode Bible packs are distributed unmodified with each translation's exact copyright holder, source URL, and Creative Commons Attribution-ShareAlike 4.0 International licence notice preserved inside the pack and on the (i) info screen.",
    url: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    id: "public-domain-bibles",
    name: "Public Domain Bundled Bibles (KJV, SpaRV, FreJND, PorBLivre)",
    category: "bible-translation",
    whatWeUse:
      "Bundled default offline Scripture texts: King James Version (KJV), Reina-Valera 1909 (SpaRV), French Darby (FreJND), and Bíblia Livre (PorBLivre / CC BY-SA / Public Domain heritage).",
    howLicensedOrPermitted: "Public Domain / Open Licence.",
    licenseName: "Public Domain",
    creditText:
      "King James Version (KJV), Reina-Valera (SpaRV), French J.N. Darby (FreJND), and Portuguese Bíblia Livre (PorBLivre) bundled for offline church projection.",
    url: "https://ebible.org/Scriptures/",
  },
  {
    id: "ofl-scripture-fonts",
    name: "SIL Open Font License 1.1 Scripture Fonts",
    category: "typography",
    whatWeUse:
      "Bundled complex-script and minority-language fonts: Charis SIL, Scheherazade New, Noto Sans Ethiopic, Noto Sans Devanagari, and Noto Sans Khmer.",
    howLicensedOrPermitted:
      "Used under licence — SIL Open Font License, Version 1.1 (OFL-1.1).",
    licenseName: "SIL Open Font License 1.1",
    licenseUrl: "https://openfontlicense.org",
    creditText:
      "Charis SIL and Scheherazade New (© SIL International), and Noto Sans Ethiopic, Noto Sans Devanagari, and Noto Sans Khmer (© Google LLC), used under the SIL Open Font License, Version 1.1.",
    url: "https://openfontlicense.org",
  },
] as const

export function getCreditEntryById(id: string): CreditRegistryEntry | undefined {
  return CREDITS_REGISTRY.find((entry) => entry.id === id)
}
