import { useBroadcastStore } from "@/stores/broadcast-store"
import { useBibleStore } from "@/stores/bible-store"
import { useWorldStore } from "@/stores/world-store"
import { useAudioModeStore } from "@/stores/audio-mode-store"
import { resolveScriptTypography } from "@/lib/scripture-typography"
import type { VerseRenderData, Verse } from "@/types"

export function toVerseRenderData(verse: Verse, translation: string): VerseRenderData {
  const worldState = useWorldStore.getState()
  if (worldState.enabled) {
    const activePack = worldState.getActiveWorldPack()
    const typo = resolveScriptTypography({
      direction: activePack?.textDirection,
      sampleText: verse.text,
      preferCharisForLatin: true,
    })
    return {
      reference: `${verse.book_name} ${verse.chapter}:${verse.verse} (${translation})`,
      segments: [{ verseNumber: verse.verse, text: verse.text }],
      direction: typo.direction,
      scriptFontFamily: typo.fontFamily || undefined,
    }
  }

  return {
    reference: `${verse.book_name} ${verse.chapter}:${verse.verse} (${translation})`,
    segments: [{ verseNumber: verse.verse, text: verse.text }],
  }
}

export function deriveLiveVerse({
  isLive,
  selectedVerse,
  translation,
}: {
  isLive: boolean
  selectedVerse: Verse | null
  translation: string
}): VerseRenderData | null {
  if (!isLive) return null

  const audioState = useAudioModeStore.getState()
  if (audioState.enabled) {
    const audioVerse = audioState.deriveCurrentVerseRenderData()
    if (audioVerse) return audioVerse
  }

  if (selectedVerse) return toVerseRenderData(selectedVerse, translation)

  const worldState = useWorldStore.getState()
  if (worldState.enabled) {
    const firstVerse = useBibleStore.getState().currentChapter[0]
    if (firstVerse) {
      return toVerseRenderData(firstVerse, translation)
    }
    return {
      reference: translation,
      segments: [
        {
          text: worldState.getActiveWorldPack()?.creditText ?? translation,
        },
      ],
    }
  }

  // Default uplifting scripture when Go Live is turned on before selecting a specific verse
  return {
    reference: `John 3:16 (${translation})`,
    segments: [
      {
        verseNumber: 16,
        text: "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.",
      },
    ],
  }
}

export const broadcastActions = {
  setLiveVerse: (verse: VerseRenderData | null) =>
    useBroadcastStore.getState().setLiveVerse(verse),
  setLive: (live: boolean) =>
    useBroadcastStore.getState().setLive(live),
  getActiveTheme: () => {
    const s = useBroadcastStore.getState()
    return s.themes.find((t) => t.id === s.activeThemeId) ?? s.themes[0]
  },
}
