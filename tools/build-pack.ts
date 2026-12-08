#!/usr/bin/env bun
/**
 * tools/build-pack.ts
 *
 * Converts an open / cleared Bible translation source (USFM directory, VPL text, or JSON)
 * into a Lifestone World Mode read-only SQLite pack with strict security metadata,
 * separate normalized FTS5 search table, exact verbatim display text, and canonical SHA-256
 * content verification (`LIFESTONE-WORLD-PACK-V1`).
 *
 * REFUSES to build unless required licensing, copyright credit, source URL, language,
 * country suggestions, and explicit `cleared=true` attestation are provided.
 */

import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";

const CANON_BOOKS: Record<string, { num: number; name: string; abbr: string; testament: "OT" | "NT" }> = {
  GEN: { num: 1, name: "Genesis", abbr: "Gen", testament: "OT" },
  EXO: { num: 2, name: "Exodus", abbr: "Exo", testament: "OT" },
  LEV: { num: 3, name: "Leviticus", abbr: "Lev", testament: "OT" },
  NUM: { num: 4, name: "Numbers", abbr: "Num", testament: "OT" },
  DEU: { num: 5, name: "Deuteronomy", abbr: "Deu", testament: "OT" },
  JOS: { num: 6, name: "Joshua", abbr: "Jos", testament: "OT" },
  JDG: { num: 7, name: "Judges", abbr: "Jdg", testament: "OT" },
  RUT: { num: 8, name: "Ruth", abbr: "Rut", testament: "OT" },
  "1SA": { num: 9, name: "1 Samuel", abbr: "1Sa", testament: "OT" },
  "2SA": { num: 10, name: "2 Samuel", abbr: "2Sa", testament: "OT" },
  "1KI": { num: 11, name: "1 Kings", abbr: "1Ki", testament: "OT" },
  "2KI": { num: 12, name: "2 Kings", abbr: "2Ki", testament: "OT" },
  "1CH": { num: 13, name: "1 Chronicles", abbr: "1Ch", testament: "OT" },
  "2CH": { num: 14, name: "2 Chronicles", abbr: "2Ch", testament: "OT" },
  EZR: { num: 15, name: "Ezra", abbr: "Ezr", testament: "OT" },
  NEH: { num: 16, name: "Nehemiah", abbr: "Neh", testament: "OT" },
  EST: { num: 17, name: "Esther", abbr: "Est", testament: "OT" },
  JOB: { num: 18, name: "Job", abbr: "Job", testament: "OT" },
  PSA: { num: 19, name: "Psalms", abbr: "Psa", testament: "OT" },
  PRO: { num: 20, name: "Proverbs", abbr: "Pro", testament: "OT" },
  ECC: { num: 21, name: "Ecclesiastes", abbr: "Ecc", testament: "OT" },
  SNG: { num: 22, name: "Song of Solomon", abbr: "Sng", testament: "OT" },
  ISA: { num: 23, name: "Isaiah", abbr: "Isa", testament: "OT" },
  JER: { num: 24, name: "Jeremiah", abbr: "Jer", testament: "OT" },
  LAM: { num: 25, name: "Lamentations", abbr: "Lam", testament: "OT" },
  EZK: { num: 26, name: "Ezekiel", abbr: "Ezk", testament: "OT" },
  DAN: { num: 27, name: "Daniel", abbr: "Dan", testament: "OT" },
  HOS: { num: 28, name: "Hosea", abbr: "Hos", testament: "OT" },
  JOL: { num: 29, name: "Joel", abbr: "Jol", testament: "OT" },
  AMO: { num: 30, name: "Amos", abbr: "Amo", testament: "OT" },
  OBA: { num: 31, name: "Obadiah", abbr: "Oba", testament: "OT" },
  JON: { num: 32, name: "Jonah", abbr: "Jon", testament: "OT" },
  MIC: { num: 33, name: "Micah", abbr: "Mic", testament: "OT" },
  NAM: { num: 34, name: "Nahum", abbr: "Nam", testament: "OT" },
  HAB: { num: 35, name: "Habakkuk", abbr: "Hab", testament: "OT" },
  ZEP: { num: 36, name: "Zephaniah", abbr: "Zep", testament: "OT" },
  HAG: { num: 37, name: "Haggai", abbr: "Hag", testament: "OT" },
  ZEC: { num: 38, name: "Zechariah", abbr: "Zec", testament: "OT" },
  MAL: { num: 39, name: "Malachi", abbr: "Mal", testament: "OT" },
  MAT: { num: 40, name: "Matthew", abbr: "Mat", testament: "NT" },
  MRK: { num: 41, name: "Mark", abbr: "Mrk", testament: "NT" },
  LUK: { num: 42, name: "Luke", abbr: "Luk", testament: "NT" },
  JHN: { num: 43, name: "John", abbr: "Jhn", testament: "NT" },
  ACT: { num: 44, name: "Acts", abbr: "Act", testament: "NT" },
  ROM: { num: 45, name: "Romans", abbr: "Rom", testament: "NT" },
  "1CO": { num: 46, name: "1 Corinthians", abbr: "1Co", testament: "NT" },
  "2CO": { num: 47, name: "2 Corinthians", abbr: "2Co", testament: "NT" },
  GAL: { num: 48, name: "Galatians", abbr: "Gal", testament: "NT" },
  EPH: { num: 49, name: "Ephesians", abbr: "Eph", testament: "NT" },
  PHP: { num: 50, name: "Philippians", abbr: "Php", testament: "NT" },
  COL: { num: 51, name: "Colossians", abbr: "Col", testament: "NT" },
  "1TH": { num: 52, name: "1 Thessalonians", abbr: "1Th", testament: "NT" },
  "2TH": { num: 53, name: "2 Thessalonians", abbr: "2Th", testament: "NT" },
  "1TI": { num: 54, name: "1 Timothy", abbr: "1Ti", testament: "NT" },
  "2TI": { num: 55, name: "2 Timothy", abbr: "2Ti", testament: "NT" },
  TIT: { num: 56, name: "Titus", abbr: "Tit", testament: "NT" },
  PHM: { num: 57, name: "Philemon", abbr: "Phm", testament: "NT" },
  HEB: { num: 58, name: "Hebrews", abbr: "Heb", testament: "NT" },
  JAS: { num: 59, name: "James", abbr: "Jas", testament: "NT" },
  "1PE": { num: 60, name: "1 Peter", abbr: "1Pe", testament: "NT" },
  "2PE": { num: 61, name: "2 Peter", abbr: "2Pe", testament: "NT" },
  "1JN": { num: 62, name: "1 John", abbr: "1Jn", testament: "NT" },
  "2JN": { num: 63, name: "2 John", abbr: "2Jn", testament: "NT" },
  "3JN": { num: 64, name: "3 John", abbr: "3Jn", testament: "NT" },
  JUD: { num: 65, name: "Jude", abbr: "Jud", testament: "NT" },
  REV: { num: 66, name: "Revelation", abbr: "Rev", testament: "NT" },
};

const CANON_BY_NUM = new Map<number, { code: string; name: string; abbr: string; testament: "OT" | "NT" }>(
  Object.entries(CANON_BOOKS).map(([code, meta]) => [meta.num, { code, ...meta }])
);

const ENGLISH_NAME_TO_NUM = new Map<string, number>();
for (const [code, meta] of Object.entries(CANON_BOOKS)) {
  ENGLISH_NAME_TO_NUM.set(code.toLowerCase(), meta.num);
  ENGLISH_NAME_TO_NUM.set(meta.name.toLowerCase(), meta.num);
  ENGLISH_NAME_TO_NUM.set(meta.abbr.toLowerCase(), meta.num);
}

interface ParsedBook {
  bookNumber: number;
  name: string;
  abbreviation: string;
  testament: "OT" | "NT";
}

interface ParsedVerse {
  bookNumber: number;
  bookName: string;
  bookAbbreviation: string;
  chapter: number;
  verse: number;
  text: string;
}

const MANIFEST_CHECKSUM_KEYS = [
  "schema_version",
  "id",
  "abbreviation",
  "name",
  "language",
  "language_name",
  "countries",
  "coverage",
  "license_name",
  "license_text",
  "credit_text",
  "source_url",
  "release_date",
  "pack_version",
  "cleared",
] as const;

function printUsage(): void {
  console.error(`
Usage:
  bun run tools/build-pack.ts \\
    --input <usfm-dir | vpl-file | json-file> \\
    --format <usfm | vpl | json> \\
    --output <path/to/pack-id.sqlite> \\
    --id <pack-id> \\
    --abbr <ABBR> \\
    --name <Display Title> \\
    --language <iso-639-code> \\
    --language-name <Native Language Name> \\
    --countries <NG,BJ> \\
    --license-name <CC BY-SA 4.0 | Public Domain | ...> \\
    --license-text <License Notice Text> \\
    --credit-text <Displayed Credit Line> \\
    --source-url <https://...> \\
    [--release-date YYYY-MM-DD] \\
    [--pack-version 1.0.0] \\
    [--download-url https://...] \\
    [--catalog-entry-out path/to/entry.json] \\
    --cleared true
`);
}

function parseCliArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const eqIdx = arg.indexOf("=");
    if (eqIdx !== -1) {
      out[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
    } else {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        out[arg.slice(2)] = next;
        i++;
      } else {
        out[arg.slice(2)] = "true";
      }
    }
  }
  return out;
}

function normalizeForSearch(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function cleanUsfmInlineText(raw: string): string {
  let s = raw;
  // Remove footnotes, endnotes, cross-references, figure captions, reference quotes, alternate verse markers
  s = s.replace(/\\fe?\s[\s\S]*?\\fe?\*/g, "");
  s = s.replace(/\\x\s[\s\S]*?\\x\*/g, "");
  s = s.replace(/\\fig\s[\s\S]*?\\fig\*/g, "");
  s = s.replace(/\\rq\s[\s\S]*?\\rq\*/g, "");
  s = s.replace(/\\va\s[\s\S]*?\\va\*/g, "");
  s = s.replace(/\\vp\s[\s\S]*?\\vp\*/g, "");
  // Unwrap word-level metadata: \w visible|strong="G123"\w* -> visible
  s = s.replace(/\\\+?w\s+([^|\\]+?)(?:\|[^\\]*)?\\\+?w\*/g, "$1");
  // Unwrap closing markers like \nd*, \add*, \wj*, \tl*, \qt*, \it*, \bd*, \qs*, \sig*, \bk*, \pn*
  s = s.replace(/\\\+?[a-z]+[a-z0-9]*\*/g, "");
  // Unwrap remaining opening inline markers like \nd , \add , \wj , etc.
  s = s.replace(/\\\+?[a-z]+[a-z0-9]*(?:\s+|(?=[“"‘'(\[«]))/g, "");
  // Strip any orphan trailing tag tokens without payload (e.g. \selah*)
  s = s.replace(/\\\+?[a-z]+[a-z0-9]*\b/g, "");
  // Collapse line-wrap / USFM indentation whitespace without modifying punctuation/brackets/text
  return s.replace(/\s+/g, " ").trim();
}

const VERSE_CONTAINER_MARKERS = new Set([
  "p", "m", "pmo", "pm", "pmc", "pmr", "pi", "pi1", "pi2", "pi3",
  "mi", "nb", "pc", "pr", "cls", "q", "q1", "q2", "q3", "q4",
  "qc", "qr", "qm", "qm1", "qm2", "li", "li1", "li2", "li3", "b",
]);

function parseUsfmDirectory(dirPath: string): { books: ParsedBook[]; verses: ParsedVerse[] } {
  const files = readdirSync(dirPath)
    .filter((f) => /\.(usfm|sfm|ptx)$/i.test(f))
    .sort();

  const books: ParsedBook[] = [];
  const verses: ParsedVerse[] = [];
  const seenBooks = new Set<number>();

  for (const file of files) {
    const content = readFileSync(join(dirPath, file), "utf8").replace(/^\uFEFF/, "");
    const lines = content.split(/\r?\n/);

    let bookCode = "";
    let hName = "";
    let toc2Name = "";
    let toc1Name = "";
    let mt1Name = "";
    let abbrName = "";
    let currentChapter = 0;
    let currentVerseNum = 0;
    let currentVerseText = "";
    const fileVerses: { chapter: number; verse: number; text: string }[] = [];

    const flushVerse = () => {
      if (currentChapter > 0 && currentVerseNum > 0) {
        const cleaned = cleanUsfmInlineText(currentVerseText);
        if (cleaned.length > 0) {
          fileVerses.push({
            chapter: currentChapter,
            verse: currentVerseNum,
            text: cleaned,
          });
        }
      }
      currentVerseNum = 0;
      currentVerseText = "";
    };

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (!line.trim()) continue;

      const markerMatch = line.match(/^\\([a-zA-Z0-9]+)(?:\s+(.*))?$/);
      if (!markerMatch) {
        if (currentVerseNum > 0) {
          currentVerseText += " " + line.trim();
        }
        continue;
      }

      const marker = markerMatch[1].toLowerCase();
      const rest = (markerMatch[2] ?? "").trim();

      if (marker === "id") {
        bookCode = rest.split(/\s+/)[0]?.toUpperCase() ?? "";
        continue;
      }
      if (marker === "h") { hName = cleanUsfmInlineText(rest); continue; }
      if (marker === "toc1") { toc1Name = cleanUsfmInlineText(rest); continue; }
      if (marker === "toc2") { toc2Name = cleanUsfmInlineText(rest); continue; }
      if (marker === "toc3") { abbrName = cleanUsfmInlineText(rest); continue; }
      if (marker === "mt1" || marker === "mt") { if (!mt1Name) mt1Name = cleanUsfmInlineText(rest); continue; }

      if (marker === "c") {
        flushVerse();
        const ch = parseInt(rest.split(/\s+/)[0] ?? "", 10);
        if (Number.isFinite(ch) && ch > 0) {
          currentChapter = ch;
        }
        continue;
      }

      if (marker === "v") {
        const inlineParts = line.split(/(?=\\v\s+\d+)/);
        for (const part of inlineParts) {
          const vm = part.trim().match(/^\\v\s+(\d+)(?:-\d+)?[a-zA-Z]?\s*(.*)$/);
          if (vm && currentChapter > 0) {
            flushVerse();
            const vs = parseInt(vm[1], 10);
            if (Number.isFinite(vs) && vs > 0) {
              currentVerseNum = vs;
              currentVerseText = vm[2] ?? "";
            }
          }
        }
        continue;
      }

      if (VERSE_CONTAINER_MARKERS.has(marker)) {
        if (currentVerseNum > 0 && rest.length > 0) {
          // Handle inline \v occurring inside the rest of a \p / \q line
          if (rest.includes("\\v ")) {
            const parts = rest.split(/(?=\\v\s+\d+)/);
            for (const part of parts) {
              const pMatch = part.match(/^\\v\s+(\d+)(?:-\d+)?[a-zA-Z]?\s*(.*)$/);
              if (pMatch) {
                flushVerse();
                currentVerseNum = parseInt(pMatch[1], 10);
                currentVerseText = pMatch[2] ?? "";
              } else if (currentVerseNum > 0) {
                currentVerseText += " " + part;
              }
            }
          } else {
            currentVerseText += " " + rest;
          }
        } else if (rest.includes("\\v ")) {
          const parts = rest.split(/(?=\\v\s+\d+)/);
          for (const part of parts) {
            const pMatch = part.match(/^\\v\s+(\d+)(?:-\d+)?[a-zA-Z]?\s*(.*)$/);
            if (pMatch && currentChapter > 0) {
              flushVerse();
              currentVerseNum = parseInt(pMatch[1], 10);
              currentVerseText = pMatch[2] ?? "";
            }
          }
        }
        continue;
      }

      // Section headers (\s1, \ms1, \r, etc.) close the open paragraph/verse context cleanly
      if (/^(s\d*|ms\d*|mr|r|d|sp|cl|qa|i\w*)$/.test(marker)) {
        // Canonical Psalm header \d can sit before \v 1; stop previous verse if any
        if (currentVerseNum > 0 && marker !== "d") {
          flushVerse();
        }
        continue;
      }
    }

    flushVerse();

    const canon = CANON_BOOKS[bookCode];
    if (!canon || fileVerses.length === 0) {
      // Skip non-canonical USFM files (FRT, INT, etc.) or empty books
      continue;
    }
    if (seenBooks.has(canon.num)) continue;
    seenBooks.add(canon.num);

    const localizedName = (toc2Name || hName || mt1Name || toc1Name || canon.name).trim();
    const localizedAbbr = (abbrName || canon.abbr).trim();

    books.push({
      bookNumber: canon.num,
      name: localizedName,
      abbreviation: localizedAbbr,
      testament: canon.testament,
    });

    for (const v of fileVerses) {
      verses.push({
        bookNumber: canon.num,
        bookName: localizedName,
        bookAbbreviation: localizedAbbr,
        chapter: v.chapter,
        verse: v.verse,
        text: v.text,
      });
    }
  }

  return { books, verses };
}

function parseVplFile(filePath: string): { books: ParsedBook[]; verses: ParsedVerse[] } {
  const lines = readFileSync(filePath, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
  const booksMap = new Map<number, ParsedBook>();
  const verses: ParsedVerse[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;

    // Supports eBible VPL / tab-separated OR "GEN 1:1 Verse text" / "Genesis 1:1\tText"
    const m = line.match(/^([1-3]?\s*[A-Za-z0-9]+)\s+(\d+):(\d+)\s+(.+)$/);
    if (!m) continue;

    const bookKey = m[1].trim().toLowerCase();
    const bookNum = ENGLISH_NAME_TO_NUM.get(bookKey) ?? ENGLISH_NAME_TO_NUM.get(bookKey.replace(/\s+/g, ""));
    if (!bookNum) continue;

    const canon = CANON_BY_NUM.get(bookNum);
    if (!canon) continue;

    const chapter = parseInt(m[2], 10);
    const verse = parseInt(m[3], 10);
    const text = m[4].trim();
    if (!text) continue;

    if (!booksMap.has(bookNum)) {
      booksMap.set(bookNum, {
        bookNumber: bookNum,
        name: canon.name,
        abbreviation: canon.abbr,
        testament: canon.testament,
      });
    }
    const book = booksMap.get(bookNum)!;
    verses.push({
      bookNumber: bookNum,
      bookName: book.name,
      bookAbbreviation: book.abbreviation,
      chapter,
      verse,
      text,
    });
  }

  return {
    books: Array.from(booksMap.values()).sort((a, b) => a.bookNumber - b.bookNumber),
    verses,
  };
}

function parseJsonFile(filePath: string): { books: ParsedBook[]; verses: ParsedVerse[] } {
  const raw = JSON.parse(readFileSync(filePath, "utf8")) as {
    books?: Array<{
      bookNumber: number;
      name: string;
      abbreviation?: string;
      testament?: "OT" | "NT";
    }>;
    verses?: Array<{
      bookNumber: number;
      bookName?: string;
      bookAbbreviation?: string;
      chapter: number;
      verse: number;
      text: string;
    }>;
  };

  if (!Array.isArray(raw.verses) || raw.verses.length === 0) {
    throw new Error("JSON input must contain a non-empty 'verses' array.");
  }

  const booksMap = new Map<number, ParsedBook>();
  for (const b of raw.books ?? []) {
    const canon = CANON_BY_NUM.get(b.bookNumber);
    booksMap.set(b.bookNumber, {
      bookNumber: b.bookNumber,
      name: b.name.trim(),
      abbreviation: (b.abbreviation || canon?.abbr || String(b.bookNumber)).trim(),
      testament: b.testament ?? (b.bookNumber >= 40 ? "NT" : "OT"),
    });
  }

  const verses: ParsedVerse[] = [];
  for (const v of raw.verses) {
    const canon = CANON_BY_NUM.get(v.bookNumber);
    if (!booksMap.has(v.bookNumber)) {
      booksMap.set(v.bookNumber, {
        bookNumber: v.bookNumber,
        name: (v.bookName || canon?.name || `Book ${v.bookNumber}`).trim(),
        abbreviation: (v.bookAbbreviation || canon?.abbr || `B${v.bookNumber}`).trim(),
        testament: v.bookNumber >= 40 ? "NT" : "OT",
      });
    }
    const b = booksMap.get(v.bookNumber)!;
    if (v.text && v.text.length > 0) {
      verses.push({
        bookNumber: v.bookNumber,
        bookName: b.name,
        bookAbbreviation: b.abbreviation,
        chapter: v.chapter,
        verse: v.verse,
        text: v.text,
      });
    }
  }

  return {
    books: Array.from(booksMap.values()).sort((a, b) => a.bookNumber - b.bookNumber),
    verses,
  };
}

function writeBeLenString(hash: ReturnType<typeof createHash>, value: string): void {
  const buf = Buffer.from(value, "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(buf.length, 0);
  hash.update(len);
  hash.update(buf);
}

function computeCanonicalContentChecksum(
  manifestMap: Record<string, string>,
  books: ParsedBook[],
  verses: ParsedVerse[]
): string {
  const hash = createHash("sha256");
  hash.update(Buffer.from("LIFESTONE-WORLD-PACK-V1\n", "utf8"));

  for (const key of MANIFEST_CHECKSUM_KEYS) {
    writeBeLenString(hash, key);
    writeBeLenString(hash, manifestMap[key] ?? "");
  }

  const sortedBooks = [...books].sort((a, b) => a.bookNumber - b.bookNumber);
  hash.update(Buffer.from("BOOKS\n", "utf8"));
  const bCount = Buffer.alloc(4);
  bCount.writeUInt32BE(sortedBooks.length, 0);
  hash.update(bCount);
  for (const b of sortedBooks) {
    const bNum = Buffer.alloc(4);
    bNum.writeInt32BE(b.bookNumber, 0);
    hash.update(bNum);
    writeBeLenString(hash, b.name);
    writeBeLenString(hash, b.abbreviation);
    writeBeLenString(hash, b.testament);
  }

  const sortedVerses = [...verses].sort((a, b) =>
    a.bookNumber !== b.bookNumber
      ? a.bookNumber - b.bookNumber
      : a.chapter !== b.chapter
      ? a.chapter - b.chapter
      : a.verse - b.verse
  );
  hash.update(Buffer.from("VERSES\n", "utf8"));
  const vCount = Buffer.alloc(4);
  vCount.writeUInt32BE(sortedVerses.length, 0);
  hash.update(vCount);
  for (const v of sortedVerses) {
    const coords = Buffer.alloc(12);
    coords.writeInt32BE(v.bookNumber, 0);
    coords.writeInt32BE(v.chapter, 4);
    coords.writeInt32BE(v.verse, 8);
    hash.update(coords);
    writeBeLenString(hash, v.text);
  }

  return hash.digest("hex");
}

function inferCoverage(books: ParsedBook[]): "full" | "nt" | "portions" {
  const nums = new Set(books.map((b) => b.bookNumber));
  let hasFull66 = nums.size >= 66;
  if (hasFull66) {
    for (let i = 1; i <= 66; i++) {
      if (!nums.has(i)) {
        hasFull66 = false;
        break;
      }
    }
  }
  if (hasFull66) return "full";

  let hasFullNt = nums.size >= 27 && Array.from(nums).every((n) => n >= 40);
  if (hasFullNt) {
    for (let i = 40; i <= 66; i++) {
      if (!nums.has(i)) {
        hasFullNt = false;
        break;
      }
    }
  }
  return hasFullNt ? "nt" : "portions";
}

export interface BuildPackResult {
  status: "ok";
  output: string;
  id: string;
  abbreviation: string;
  name: string;
  language: string;
  languageName: string;
  countries: string[];
  coverage: "full" | "nt" | "portions";
  licenseName: string;
  licenseUrl: string;
  licenseText: string;
  creditText: string;
  sourceUrl: string;
  releaseDate: string;
  packVersion: string;
  textDirection: "ltr" | "rtl";
  cleared: true;
  downloadUrl: string;
  sha256: string;
  sizeBytes: number;
  bookCount: number;
  verseCount: number;
  contentChecksum: string;
}

function sanitizeSingleLine(raw: string, maxLen = 400): string {
  return raw.replace(/[\r\n\t\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

export function buildWorldPack(args: Record<string, string>): BuildPackResult {
  const requiredFields = [
    "input",
    "output",
    "id",
    "abbr",
    "name",
    "language",
    "language-name",
    "countries",
    "license-name",
    "license-text",
    "credit-text",
    "source-url",
  ];

  const missing = requiredFields.filter((f) => !args[f] || args[f].trim().length === 0);
  if (missing.length > 0) {
    throw new Error(
      `REFUSED: Missing required pack/licensing metadata: ${missing.map((m) => `--${m}`).join(", ")}.`
    );
  }

  if (args.cleared !== "true") {
    throw new Error(
      "REFUSED: You must explicitly attest rights clearance with --cleared true (only clearly licensed/public-domain translations may be built)."
    );
  }

  const packId = args.id.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(packId)) {
    throw new Error(
      `REFUSED: Invalid --id '${packId}'. Must be 2-64 chars of lowercase letters, digits, '-' or '_'.`
    );
  }

  const countries = args.countries
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{2}$/.test(c));
  if (countries.length === 0) {
    throw new Error("REFUSED: --countries must contain at least one ISO-3166 2-letter code (e.g. NG).");
  }

  const inputPath = resolve(args.input);
  const outputPath = resolve(args.output);
  const stat = statSync(inputPath);
  const fmt = (
    args.format ||
    (stat.isDirectory()
      ? "usfm"
      : extname(inputPath).toLowerCase() === ".json"
      ? "json"
      : "vpl")
  ).toLowerCase();

  let parsed: { books: ParsedBook[]; verses: ParsedVerse[] };
  if (fmt === "usfm") {
    parsed = parseUsfmDirectory(inputPath);
  } else if (fmt === "vpl") {
    parsed = parseVplFile(inputPath);
  } else if (fmt === "json") {
    parsed = parseJsonFile(inputPath);
  } else {
    throw new Error(`REFUSED: Unsupported --format '${fmt}'. Expected usfm, vpl, or json.`);
  }

  if (parsed.books.length === 0 || parsed.verses.length === 0) {
    throw new Error("REFUSED: Input contained 0 parsed books or verses.");
  }

  // Deduplicate verses deterministically by (bookNumber, chapter, verse) keeping first occurrence
  const verseKeySet = new Set<string>();
  const dedupedVerses: ParsedVerse[] = [];
  for (const v of parsed.verses) {
    if (v.chapter < 1 || v.chapter > 200 || v.verse < 1 || v.verse > 300) continue;
    const key = `${v.bookNumber}:${v.chapter}:${v.verse}`;
    if (!verseKeySet.has(key)) {
      verseKeySet.add(key);
      dedupedVerses.push(v);
    }
  }

  if (dedupedVerses.length === 0) {
    throw new Error("REFUSED: Pack produced 0 valid scripture coordinates.");
  }

  dedupedVerses.sort((a, b) =>
    a.bookNumber !== b.bookNumber
      ? a.bookNumber - b.bookNumber
      : a.chapter !== b.chapter
      ? a.chapter - b.chapter
      : a.verse - b.verse
  );

  // Only include books that actually have verses
  const activeBookNums = new Set(dedupedVerses.map((v) => v.bookNumber));
  const books = parsed.books
    .filter((b) => activeBookNums.has(b.bookNumber))
    .map((b) => ({
      ...b,
      name: sanitizeSingleLine(b.name, 120) || CANON_BY_NUM.get(b.bookNumber)?.name || `Book ${b.bookNumber}`,
      abbreviation: sanitizeSingleLine(b.abbreviation, 24) || CANON_BY_NUM.get(b.bookNumber)?.abbr || `B${b.bookNumber}`,
    }))
    .sort((a, b) => a.bookNumber - b.bookNumber);

  const coverage = args.coverage && ["full", "nt", "portions"].includes(args.coverage)
    ? (args.coverage as "full" | "nt" | "portions")
    : inferCoverage(books);
  const releaseDate = sanitizeSingleLine(args["release-date"] || new Date().toISOString().slice(0, 10), 40);
  const packVersion = sanitizeSingleLine(args["pack-version"] || "1.0.0", 40);
  const textDirection: "ltr" | "rtl" = args["text-direction"]?.toLowerCase() === "rtl" ? "rtl" : "ltr";
  const licenseUrl = sanitizeSingleLine(args["license-url"] || args["source-url"], 512);

  const abbr = sanitizeSingleLine(args.abbr, 24) || packId.slice(0, 8).toUpperCase();
  const manifestMap: Record<string, string> = {
    schema_version: "1",
    id: packId,
    abbreviation: abbr,
    name: sanitizeSingleLine(args.name, 300),
    language: sanitizeSingleLine(args.language, 24).toLowerCase(),
    language_name: sanitizeSingleLine(args["language-name"], 150),
    countries: JSON.stringify(countries),
    coverage,
    license_name: sanitizeSingleLine(args["license-name"], 180),
    license_text: args["license-text"].replace(/\x00/g, "").trim().slice(0, 30000),
    credit_text: args["credit-text"].replace(/\x00/g, "").trim().slice(0, 8000),
    source_url: sanitizeSingleLine(args["source-url"], 512),
    release_date: releaseDate,
    pack_version: packVersion,
    cleared: "true",
  };

  const contentChecksum = computeCanonicalContentChecksum(manifestMap, books, dedupedVerses);

  mkdirSync(dirname(outputPath), { recursive: true });
  rmSync(outputPath, { force: true });

  const db = new Database(outputPath);
  try {
    db.exec(`
      PRAGMA journal_mode = DELETE;
      PRAGMA page_size = 4096;

      CREATE TABLE pack_manifest (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE books (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_number INTEGER NOT NULL UNIQUE,
        name TEXT NOT NULL,
        abbreviation TEXT NOT NULL,
        testament TEXT NOT NULL
      );

      CREATE TABLE verses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_number INTEGER NOT NULL,
        book_name TEXT NOT NULL,
        book_abbreviation TEXT NOT NULL,
        chapter INTEGER NOT NULL,
        verse INTEGER NOT NULL,
        text TEXT NOT NULL,
        UNIQUE(book_number, chapter, verse)
      );

      CREATE INDEX idx_verses_lookup ON verses(book_number, chapter, verse);

      CREATE TABLE verses_search (
        id INTEGER PRIMARY KEY,
        book_number INTEGER NOT NULL,
        chapter INTEGER NOT NULL,
        verse INTEGER NOT NULL,
        search_text TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE verses_search_fts USING fts5(
        search_text,
        content='verses_search',
        content_rowid='id',
        tokenize='unicode61 remove_diacritics 2'
      );
    `);

    const insertManifest = db.prepare("INSERT INTO pack_manifest (key, value) VALUES (?1, ?2)");
    const insertBook = db.prepare(
      "INSERT INTO books (book_number, name, abbreviation, testament) VALUES (?1, ?2, ?3, ?4)"
    );
    const insertVerse = db.prepare(
      "INSERT INTO verses (book_number, book_name, book_abbreviation, chapter, verse, text) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
    );
    const insertSearch = db.prepare(
      "INSERT INTO verses_search (id, book_number, chapter, verse, search_text) VALUES (?1, ?2, ?3, ?4, ?5)"
    );

    const tx = db.transaction(() => {
      for (const [k, v] of Object.entries(manifestMap)) {
        insertManifest.run(k, v);
      }
      insertManifest.run("content_checksum", contentChecksum);
      insertManifest.run("license_url", licenseUrl);
      insertManifest.run("text_direction", textDirection);

      for (const b of books) {
        insertBook.run(b.bookNumber, b.name, b.abbreviation, b.testament);
      }

      let id = 1;
      for (const v of dedupedVerses) {
        insertVerse.run(
          v.bookNumber,
          v.bookName,
          v.bookAbbreviation,
          v.chapter,
          v.verse,
          v.text
        );
        insertSearch.run(id, v.bookNumber, v.chapter, v.verse, normalizeForSearch(v.text));
        id++;
      }

      db.exec("INSERT INTO verses_search_fts(verses_search_fts) VALUES('rebuild');");
    });

    tx();
    db.exec("VACUUM;");
  } finally {
    try {
      db.close();
    } catch {
      // Ignore close error on failed build cleanup
    }
  }

  const fileBytes = readFileSync(outputPath);
  const fileSha256 = createHash("sha256").update(fileBytes).digest("hex");
  const sizeBytes = fileBytes.length;

  const catalogEntry: BuildPackResult = {
    status: "ok",
    output: outputPath,
    id: packId,
    abbreviation: manifestMap.abbreviation,
    name: manifestMap.name,
    language: manifestMap.language,
    languageName: manifestMap.language_name,
    countries,
    coverage,
    licenseName: manifestMap.license_name,
    licenseUrl,
    licenseText: manifestMap.license_text,
    creditText: manifestMap.credit_text,
    sourceUrl: manifestMap.source_url,
    releaseDate,
    packVersion,
    textDirection,
    cleared: true,
    downloadUrl:
      (args["download-url"] ||
        `https://github.com/calvaryarmies/Lifestone-church-ai/releases/download/world-catalog-v1/${packId}.sqlite`)
        .trim(),
    sha256: fileSha256,
    sizeBytes,
    bookCount: books.length,
    verseCount: dedupedVerses.length,
    contentChecksum,
  };

  if (args["catalog-entry-out"]) {
    const entryPath = resolve(args["catalog-entry-out"]);
    mkdirSync(dirname(entryPath), { recursive: true });
    Bun.write(entryPath, JSON.stringify(catalogEntry, null, 2) + "\n");
  }

  return catalogEntry;
}

function main(): void {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    process.exit(0);
  }
  try {
    const res = buildWorldPack(args);
    console.log(JSON.stringify(res, null, 2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    if (String(err).includes("Missing required")) {
      printUsage();
    }
    process.exit(1);
  }
}

if (import.meta.main) {
  main();
}
