import { AwardIcon, ExternalLinkIcon, ScrollTextIcon, TvIcon } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { CREDITS_REGISTRY, type CreditCategory } from "@/data/credits-registry"
import { useCreditsDialogStore } from "@/lib/credits-dialog-store"
import { openExternalUrl } from "@/lib/open-external"
import { toTranslationCreditsSlide } from "@/lib/translation-credits"
import { useBibleStore, useBroadcastStore, useWorldStore, useAudioModeStore } from "@/stores"

const CATEGORY_LABELS: Record<CreditCategory, string> = {
  software: "Open-Source Software",
  "bible-translation": "Bundled Bible Translation",
  "scripture-archive": "Scripture Archive",
  "audio-scripture": "Streaming Audio & Timestamps",
  "open-license-packs": "Open-Licence Regional Packs",
  typography: "Scripture Typography",
}

export function CreditsListContent({ onProjectSlide }: { onProjectSlide?: () => void }) {
  const translations = useBibleStore((s) => s.translations)
  const activeTranslationId = useBibleStore((s) => s.activeTranslationId)
  const worldEnabled = useWorldStore((s) => s.enabled)
  const activeWorldPack = useWorldStore((s) =>
    s.enabled ? s.installedPacks.find((p) => p.id === s.activePackId) ?? null : null
  )
  const audioEnabled = useAudioModeStore((s) => s.enabled)
  const audioBible = useAudioModeStore((s) => s.selectedBible)
  const audioCopyright = useAudioModeStore((s) => s.copyright)

  const activeAbbr =
    translations.find((t) => t.id === activeTranslationId)?.abbreviation ?? "KJV"

  const handleProjectActiveCredits = () => {
    const slide = toTranslationCreditsSlide(
      activeAbbr,
      activeWorldPack,
      audioEnabled && audioBible
        ? {
            abbreviation: audioBible.abbreviation,
            name: audioBible.vname || audioBible.name,
            copyrightText:
              audioCopyright?.copyrightText ||
              `${audioBible.vname || audioBible.name} (${audioBible.abbreviation})`,
          }
        : null
    )
    useBroadcastStore.getState().setLive(true)
    useBroadcastStore.getState().setLiveVerse(slide)
    onProjectSlide?.()
  }

  return (
    <div className="space-y-4">
      {/* Active translation quick credits bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3.5 py-2.5 text-xs">
        <div className="space-y-0.5">
          <p className="font-semibold text-foreground">
            Active Scripture Credits:{" "}
            {audioEnabled && audioBible
              ? `${audioBible.vname || audioBible.name} (${audioBible.abbreviation}) · Audio Mode`
              : worldEnabled && activeWorldPack
              ? `${activeWorldPack.name} (${activeWorldPack.abbreviation})`
              : activeAbbr}
          </p>
          <p className="text-[0.68rem] text-muted-foreground">
            NDI &amp; live overlays show only the verse reference and abbreviation. Full attribution is projected only when you send the Credits Slide.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1.5 text-xs"
          onClick={handleProjectActiveCredits}
        >
          <TvIcon className="size-3.5" />
          Project Credits Slide
        </Button>
      </div>

      {/* Full Central Registry */}
      <div className="space-y-3">
        {CREDITS_REGISTRY.map((entry) => (
          <div
            key={entry.id}
            className="rounded-xl border border-border/80 bg-card/60 p-3.5 space-y-2"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-foreground">{entry.name}</h4>
                <p className="text-[0.68rem] text-muted-foreground">{entry.whatWeUse}</p>
              </div>
              <Badge variant="outline" className="text-[0.6rem]">
                {CATEGORY_LABELS[entry.category]}
              </Badge>
            </div>

            <p className="text-xs leading-relaxed text-foreground/90">{entry.creditText}</p>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2 text-[0.68rem] text-muted-foreground">
              <span>
                <strong className="text-foreground/80">Terms:</strong>{" "}
                {entry.howLicensedOrPermitted}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {entry.licenseUrl && entry.licenseUrl !== entry.url && (
                  <a
                    href={entry.licenseUrl}
                    onClick={(e) => {
                      e.preventDefault()
                      void openExternalUrl(entry.licenseUrl!)
                    }}
                    className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                  >
                    {entry.licenseName}
                    <ExternalLinkIcon className="size-2.5" />
                  </a>
                )}
                <a
                  href={entry.url}
                  onClick={(e) => {
                    e.preventDefault()
                    void openExternalUrl(entry.url)
                  }}
                  className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                >
                  Source Website
                  <ExternalLinkIcon className="size-2.5" />
                </a>
                {entry.secondaryUrl && (
                  <a
                    href={entry.secondaryUrl}
                    onClick={(e) => {
                      e.preventDefault()
                      void openExternalUrl(entry.secondaryUrl!)
                    }}
                    className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                  >
                    {entry.secondaryUrlLabel ?? "Additional Link"}
                    <ExternalLinkIcon className="size-2.5" />
                  </a>
                )}
              </div>
            </div>

            {entry.fullNoticeText && (
              <details className="rounded-lg border border-border/60 bg-muted/25 p-2.5 text-[0.68rem]">
                <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-foreground/85">
                  <ScrollTextIcon className="size-3 text-muted-foreground" />
                  View Full Verbatim MIT License &amp; Copyright Notice
                </summary>
                <pre className="mt-2 whitespace-pre-wrap font-mono text-[0.64rem] leading-relaxed text-muted-foreground">
                  {entry.fullNoticeText}
                </pre>
              </details>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export function CreditsDialog() {
  const isOpen = useCreditsDialogStore((s) => s.isOpen)
  const setOpen = useCreditsDialogStore((s) => s.setOpen)

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent className="w-[90vw] max-h-[85vh] sm:max-w-3xl p-5 sm:p-6">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <AwardIcon className="size-4.5" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold">
                About Lifestone — Credits, Permissions &amp; Licences
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Every Scripture translation, regional pack, audio source, font, and open-source foundation used under licence or written permission.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <ScrollArea className="max-h-[68vh] pr-3">
          <CreditsListContent />
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
