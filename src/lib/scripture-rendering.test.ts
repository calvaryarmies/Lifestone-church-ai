import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { BUNDLED_OFL_FONTS, resolveScriptTypography } from "./scripture-typography"
import { renderVerse } from "./verse-renderer"
import { BUILTIN_THEMES } from "./builtin-themes"
import type { VerseRenderData } from "@/types/broadcast"

interface RecordedDrawCall {
  text: string
  x: number
  y: number
  direction: string
  textAlign: string
  font: string
  letterSpacing: string
}

function createInspectionCanvasContext() {
  const calls: RecordedDrawCall[] = []
  const state = {
    font: '400 48px "Inter Variable", sans-serif',
    fillStyle: "#ffffff",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    textBaseline: "top",
    textAlign: "left",
    direction: "ltr",
    letterSpacing: "0px",
    shadowColor: "transparent",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: "none",
  }
  const stack: Array<typeof state> = []

  const ctx = {
    get font() {
      return state.font
    },
    set font(v: string) {
      state.font = v
    },
    get fillStyle() {
      return state.fillStyle
    },
    set fillStyle(v: string) {
      state.fillStyle = v
    },
    get strokeStyle() {
      return state.strokeStyle
    },
    set strokeStyle(v: string) {
      state.strokeStyle = v
    },
    get lineWidth() {
      return state.lineWidth
    },
    set lineWidth(v: number) {
      state.lineWidth = v
    },
    get globalAlpha() {
      return state.globalAlpha
    },
    set globalAlpha(v: number) {
      state.globalAlpha = v
    },
    get textBaseline() {
      return state.textBaseline
    },
    set textBaseline(v: string) {
      state.textBaseline = v
    },
    get textAlign() {
      return state.textAlign
    },
    set textAlign(v: string) {
      state.textAlign = v
    },
    get direction() {
      return state.direction
    },
    set direction(v: string) {
      state.direction = v
    },
    get letterSpacing() {
      return state.letterSpacing
    },
    set letterSpacing(v: string) {
      state.letterSpacing = v
    },
    save: () => stack.push({ ...state }),
    restore: () => {
      const prev = stack.pop()
      if (prev) Object.assign(state, prev)
    },
    clearRect: () => {},
    fillRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arcTo: () => {},
    closePath: () => {},
    fill: () => {},
    stroke: () => {},
    strokeText: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    measureText: (str: string) => ({
      width: Array.from(str).length * 18,
    }),
    fillText: (text: string, x: number, y: number) => {
      calls.push({
        text,
        x,
        y,
        direction: state.direction,
        textAlign: state.textAlign,
        font: state.font,
        letterSpacing: state.letterSpacing,
      })
    },
  }

  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls }
}

describe("Bundled OFL Fonts & Complex-Script Canvas / NDI Rendering", () => {
  it("keeps all 5 OFL font license files committed in public/fonts/licenses/", () => {
    expect(BUNDLED_OFL_FONTS).toHaveLength(5)
    for (const font of BUNDLED_OFL_FONTS) {
      const fullPath = path.resolve(process.cwd(), font.licenseRepoPath)
      expect(fs.existsSync(fullPath)).toBe(true)
      const content = fs.readFileSync(fullPath, "utf8")
      expect(content).toContain("SIL OPEN FONT LICENSE")
    }
  })

  const SCRIPT_CASES: Array<{
    label: string
    script: string
    direction: "ltr" | "rtl"
    expectedFont: string
    reference: string
    text: string
  }> = [
    {
      label: "Arabic (RTL)",
      script: "Arab",
      direction: "rtl",
      expectedFont: "Scheherazade New",
      reference: "يوحنا ٣:١٦ (ARBVDP)",
      text: "لأَنَّهُ هكَذَا أَحَبَّ اللهُ الْعَالَمَ حَتَّى بَذَلَ ابْنَهُ الْوَحِيدَ",
    },
    {
      label: "Hebrew (RTL)",
      script: "Hebr",
      direction: "rtl",
      expectedFont: "Charis SIL",
      reference: "בראשית 1:1 (HEBWLC)",
      text: "בְּרֵאשִׁית בָּרָא אֱלֹהִים אֵת הַשָּׁמַיִם וְאֵת הָאָרֶץ׃",
    },
    {
      label: "Amharic / Ethiopic",
      script: "Ethi",
      direction: "ltr",
      expectedFont: "Noto Sans Ethiopic",
      reference: "ዮሐንስ 3:16 (AMH)",
      text: "በእርሱ የሚያምን ሁሉ የዘላለም ሕይወት እንዲኖረው እንጂ እንዳይጠፋ እግዚአብሔር አንድያ ልጁን እስኪሰጥ ድረስ ዓለሙን እንዲሁ ወዶአልና።",
    },
    {
      label: "Hindi / Devanagari",
      script: "Deva",
      direction: "ltr",
      expectedFont: "Noto Sans Devanagari",
      reference: "यूहन्ना 3:16 (HIN2017)",
      text: "क्योंकि परमेश्वर ने जगत से ऐसा प्रेम रखा कि उसने अपना एकलौता पुत्र दे दिया।",
    },
    {
      label: "Khmer",
      script: "Khmr",
      direction: "ltr",
      expectedFont: "Noto Sans Khmer",
      reference: "យ៉ូហាន 3:16 (KHM)",
      text: "ដ្បិត\u200Bព្រះ\u200Bទ្រង់\u200Bស្រឡាញ់\u200Bមនុស្ស\u200Bលោក\u200Bដល់\u200Bម្ល៉េះ\u200Bបាន\u200Bជា\u200Bទ្រង់\u200Bប្រទាន\u200Bព្រះរាជបុត្រា\u200Bទ្រង់\u200Bតែ\u200Bមួយ",
    },
  ]

  for (const tc of SCRIPT_CASES) {
    it(`renders ${tc.label} on the Canvas/NDI path with ${tc.expectedFont} and ${tc.direction.toUpperCase()} direction`, () => {
      const typo = resolveScriptTypography({
        script: tc.script,
        direction: tc.direction,
        sampleText: tc.text,
      })
      expect(typo.fontFamily).toBe(tc.expectedFont)
      expect(typo.direction).toBe(tc.direction)

      const baseTheme = {
        ...BUILTIN_THEMES[0]!,
        layout: {
          ...BUILTIN_THEMES[0]!.layout,
          textAlign: "left" as const,
        },
        verseText: {
          ...BUILTIN_THEMES[0]!.verseText,
          horizontalAlign: "left" as const,
          letterSpacing: 2,
          textTransform: "uppercase" as const,
        },
      }

      const verseData: VerseRenderData = {
        reference: tc.reference,
        segments: [{ verseNumber: 16, text: tc.text }],
        direction: tc.direction,
        script: tc.script,
        scriptFontFamily: typo.fontFamily,
      }

      const { ctx, calls } = createInspectionCanvasContext()
      const metrics = renderVerse(ctx, baseTheme, verseData)
      expect(metrics).not.toBeNull()
      expect(calls.length).toBeGreaterThanOrEqual(2)

      // Every draw call uses the script's bundled OFL font as primary family and right direction
      for (const c of calls) {
        expect(c.font).toContain(`"${tc.expectedFont}"`)
        expect(c.direction).toBe(tc.direction)
      }

      // RTL scripts mirror left-aligned themes to right-aligned and Arabic/Khmer suppress letterSpacing
      if (tc.direction === "rtl") {
        expect(calls[0]?.textAlign).toBe("right")
      }
      if (tc.script === "Arab" || tc.script === "Khmr") {
        expect(calls[0]?.letterSpacing).toBe("0px")
      }
    })
  }
})
