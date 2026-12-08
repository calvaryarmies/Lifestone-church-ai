import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
import { PanelHeader } from "@/components/ui/panel-header"
import { ScrollArea } from "@/components/ui/scroll-area"
import { LevelMeter } from "@/components/ui/level-meter"
import { Button } from "@/components/ui/button"
import { ApiKeyPrompt } from "@/components/ui/api-key-prompt"
import { Badge } from "@/components/ui/badge"
import {
  FeatherIcon,
  GlobeIcon,
  KeyRoundIcon,
  MicIcon,
  MicOffIcon,
  Volume2Icon,
} from "lucide-react"
import {
  useAudioStore,
  useAudioModeStore,
  useDetectionStore,
  useQueueStore,
  useBibleStore,
  useSettingsStore,
  useTranscriptStore,
  useWorldStore,
} from "@/stores"
import { useBuildEdition } from "@/hooks/use-build-edition"
import { useTauriEvent } from "@/hooks/use-tauri-event"
import { useTranscription } from "@/hooks/use-transcription"
import { bibleActions } from "@/hooks/use-bible"
import type { DetectionResult, ReadingAdvance } from "@/types"

function AudioLevelMeter() {
  const rms = useAudioStore((s) => s.level.rms)
  return <LevelMeter level={rms} bars={6} />
}

function LivePartialLine({ scrollRef }: { scrollRef: RefObject<HTMLDivElement | null> }) {
  const currentPartial = useTranscriptStore((s) => s.currentPartial)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [currentPartial, scrollRef])

  if (!currentPartial) return null

  return (
    <p className="border-l-2 border-primary pl-2 text-base leading-relaxed text-foreground">
      {currentPartial}
      <span className="ml-1 inline-block size-1.5 animate-pulse rounded-full bg-primary align-middle" />
    </p>
  )
}

export function TranscriptPanel() {
  const [showKeyPrompt, setShowKeyPrompt] = useState(false)
  const onMissingApiKey = useCallback(() => setShowKeyPrompt(true), [])
  const {
    segments,
    isTranscribing,
    connectionStatus,
    startTranscription,
    stopTranscription,
  } = useTranscription({ onMissingApiKey })
  const hasPartial = useTranscriptStore((s) => s.currentPartial.length > 0)
  const deepgramApiKey = useSettingsStore((s) => s.deepgramApiKey)
  const edition = useBuildEdition()
  const showLiteLowSpecCard =
    edition.isLite && !deepgramApiKey && !isTranscribing && segments.length === 0
  const scrollRef = useRef<HTMLDivElement>(null)

  useTauriEvent<{ rms: number; peak: number }>("audio_level", (payload) => {
    useAudioStore.getState().setLevel(payload)
  })

  useTauriEvent<{ abbreviation: string; translation_id: number }>(
    "translation_command",
    (data) => {
      useBibleStore.getState().setActiveTranslation(data.translation_id)
      console.log(`[VOICE] Translation switched to ${data.abbreviation}`)
    }
  )

  useTauriEvent<DetectionResult[]>("verse_detections", (detections) => {
    useDetectionStore.getState().addDetections(detections)

    const directHit = detections.find(
      (d) => d.source === "direct" && !d.is_chapter_only
    )
    if (directHit && directHit.book_number > 0) {
      bibleActions.selectVerse({
        id: 0,
        translation_id: useBibleStore.getState().activeTranslationId,
        book_number: directHit.book_number,
        book_name: directHit.book_name,
        book_abbreviation: "",
        chapter: directHit.chapter,
        verse: directHit.verse,
        text: directHit.verse_text,
      })
      useBibleStore
        .getState()
        .setPendingNavigation({
          bookNumber: directHit.book_number,
          chapter: directHit.chapter,
          verse: directHit.verse,
        })
    }

    for (const d of detections) {
      if (
        !d.is_chapter_only &&
        d.source === "direct" &&
        useQueueStore
          .getState()
          .updateEarlyRef(
            d.book_number,
            d.chapter,
            d.verse,
            d.verse_ref,
            d.verse_text,
          )
      ) {
        continue
      }

      if (d.auto_queued) {
        const queue = useQueueStore.getState()
        const dupIdx = d.is_chapter_only
          ? queue.items.findIndex(
              (i) =>
                i.verse.book_number === d.book_number &&
                i.verse.chapter === d.chapter,
            )
          : queue.findDuplicate(d.book_number, d.chapter, d.verse)
        if (dupIdx !== -1) {
          const existing = queue.items[dupIdx]
          queue.flashItem(existing.id)
          if (!d.is_chapter_only) queue.setActive(dupIdx)
          continue
        }
        queue.addItem({
          id: crypto.randomUUID(),
          verse: {
            id: 0,
            translation_id: useBibleStore.getState().activeTranslationId || 1,
            book_number: d.book_number,
            book_name: d.book_name,
            book_abbreviation: "",
            chapter: d.chapter,
            verse: d.verse,
            text: d.verse_text,
          },
          reference: d.verse_ref,
          confidence: d.confidence,
          source: d.source === "direct" ? "ai-direct" : "ai-semantic",
          added_at: Date.now(),
          is_chapter_only: d.is_chapter_only,
        })
      }
    }
  })

  useTauriEvent<ReadingAdvance>("reading_mode_verse", (advance) => {
    if (advance.book_number > 0) {
      bibleActions.selectVerse({
        id: 0,
        translation_id: useBibleStore.getState().activeTranslationId,
        book_number: advance.book_number,
        book_name: advance.book_name,
        book_abbreviation: "",
        chapter: advance.chapter,
        verse: advance.verse,
        text: advance.verse_text,
      })
      useBibleStore.getState().setPendingNavigation({
        bookNumber: advance.book_number,
        chapter: advance.chapter,
        verse: advance.verse,
      })
    }
  })

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [segments])

  return (
    <div
      data-slot="transcript-panel"
      className="flex flex-col overflow-hidden rounded-lg border border-border bg-card"
    >
      <PanelHeader
        title="Live transcript"
        icon={<MicIcon className="size-3" />}
      >
        <div className="flex items-end gap-2 pb-px">
          {isTranscribing && (
            <span
              className={`mb-1 size-1.5 rounded-full ${
                connectionStatus === "connected"
                  ? "bg-emerald-500"
                  : connectionStatus === "connecting"
                    ? "animate-pulse bg-amber-500"
                    : connectionStatus === "error"
                      ? "bg-red-500"
                      : "bg-muted-foreground/40"
              }`}
              title={connectionStatus}
            />
          )}
          <AudioLevelMeter />
        </div>
      </PanelHeader>

      <ScrollArea className="min-h-0 flex-1" ref={scrollRef}>
        <div className="flex flex-col gap-2 p-3">
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-6 bg-linear-to-b from-card to-transparent" />

          {segments.length === 0 && !hasPartial && !isTranscribing && (
            showLiteLowSpecCard ? (
              <div className="flex flex-col gap-2.5 rounded-lg border border-cyan-500/25 bg-cyan-500/5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                    <FeatherIcon className="size-3.5" />
                    Lifestone Lite · Low-Spec PC Mode
                  </span>
                  <Badge
                    variant="outline"
                    className="border-cyan-500/35 text-[0.55rem] text-cyan-300"
                  >
                    Zero AI Bloat
                  </Badge>
                </div>
                <p className="text-[0.7rem] leading-relaxed text-muted-foreground">
                  Heavy 300 MB local GPU voice models are excluded so budget
                  computers run fast and lag-free with full projection, Audio
                  Mode, World Mode, Hymns, and Motion Video Themes.
                </p>
                <div className="flex flex-col gap-1.5 pt-0.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      const audioStore = useAudioModeStore.getState()
                      if (!audioStore.enabled) {
                        void audioStore.toggleAudioMode(true)
                      } else {
                        audioStore.setConsoleOpen(true)
                      }
                    }}
                    className="w-full justify-start gap-1.5 border-amber-500/30 bg-amber-500/10 text-[0.68rem] text-amber-200 hover:bg-amber-500/20"
                  >
                    <Volume2Icon className="size-3 text-amber-400" />
                    Open Audio Mode (Voice Scripture)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      const world = useWorldStore.getState()
                      if (!world.enabled) {
                        void world.toggleWorldMode()
                      } else {
                        world.setPickerOpen(true)
                      }
                    }}
                    className="w-full justify-start gap-1.5 border-emerald-500/30 bg-emerald-500/10 text-[0.68rem] text-emerald-200 hover:bg-emerald-500/20"
                  >
                    <GlobeIcon className="size-3 text-emerald-400" />
                    Open World Mode (438 Offline Bibles)
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Click &quot;Start transcribing&quot; to begin
              </p>
            )
          )}

          {segments.map((seg, idx) => {
            const distFromEnd = segments.length - 1 - idx
            const opacity =
              distFromEnd === 0
                ? "text-foreground/80"
                : distFromEnd === 1
                  ? "text-foreground/60"
                  : distFromEnd <= 3
                    ? "text-foreground/40"
                    : "text-foreground/25"
            return (
              <p
                key={seg.id}
                className={`text-sm leading-relaxed transition-colors duration-300 ${opacity}`}
              >
                {seg.text}
              </p>
            )
          })}

          <LivePartialLine scrollRef={scrollRef} />
        </div>
      </ScrollArea>

      <div className="flex gap-2 border-t border-border px-3 py-2">
        {isTranscribing ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={stopTranscription}
          >
            <MicOffIcon className="size-3" />
            Stop transcribing
          </Button>
        ) : edition.isLite && !deepgramApiKey ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowKeyPrompt(true)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            <KeyRoundIcon className="size-3" />
            Optional: Connect Cloud Voice AI
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={startTranscription}>
            <MicIcon className="size-3" />
            Start transcribing
          </Button>
        )}
      </div>

      <ApiKeyPrompt
        open={showKeyPrompt}
        onOpenChange={setShowKeyPrompt}
        service="Deepgram"
        description="Live transcription needs a Deepgram API key. Add it in settings so the app can start listening."
      />
    </div>
  )
}