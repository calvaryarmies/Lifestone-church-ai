import { useEffect, useMemo, useState } from "react"
import { open as openFileDialog } from "@tauri-apps/plugin-dialog"
import { toast } from "sonner"
import {
  GlobeIcon,
  DownloadIcon,
  CheckCircle2Icon,
  FolderInputIcon,
  RefreshCwIcon,
  Trash2Icon,
  AlertTriangleIcon,
  ShieldCheckIcon,
  ShieldAlertIcon,
  MicIcon,
  PauseIcon,
  XIcon,
  WifiOffIcon,
  BookOpenIcon,
  Loader2Icon,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useWorldStore } from "@/stores/world-store"
import {
  WORLD_COUNTRY_SUGGESTIONS,
  WORLD_LANGUAGE_LABELS,
  formatBytesCompact,
  getCoverageBadgeLabel,
} from "@/data/world-regions"
import type { WorldCatalogEntry, WorldPackManifest } from "@/types/world"

function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0)
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0
    const vb = pb[i] ?? 0
    if (va !== vb) return va - vb
  }
  return 0
}

export function WorldModePicker() {
  const isOpen = useWorldStore((s) => s.isPickerOpen)
  const enabled = useWorldStore((s) => s.enabled)
  const country = useWorldStore((s) => s.country)
  const language = useWorldStore((s) => s.language)
  const activePackId = useWorldStore((s) => s.activePackId)
  const installedPacks = useWorldStore((s) => s.installedPacks)
  const catalog = useWorldStore((s) => s.catalog)
  const catalogFromCache = useWorldStore((s) => s.catalogFromCache)
  const catalogError = useWorldStore((s) => s.catalogError)
  const isCatalogLoading = useWorldStore((s) => s.isCatalogLoading)
  const progressByPack = useWorldStore((s) => s.downloadProgressByPackId)
  const importPreview = useWorldStore((s) => s.importPreview)
  const importError = useWorldStore((s) => s.importError)
  const isInspectingImport = useWorldStore((s) => s.isInspectingImport)

  const [countrySearch, setCountrySearch] = useState("")
  const [languageSearch, setLanguageSearch] = useState("")
  const [confirmDownload, setConfirmDownload] = useState<WorldCatalogEntry | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [unwrappedPack, setUnwrappedPack] = useState<WorldPackManifest | null>(null)

  useEffect(() => {
    if (isOpen && !catalog && !isCatalogLoading) {
      void useWorldStore.getState().fetchCatalog()
    }
  }, [isOpen, catalog, isCatalogLoading])

  const allCountries = useMemo(() => {
    const byCode = new Map<string, { code: string; name: string; suggestedLanguages: string[] }>()
    for (const c of WORLD_COUNTRY_SUGGESTIONS) {
      byCode.set(c.code.toUpperCase(), {
        code: c.code.toUpperCase(),
        name: c.name,
        suggestedLanguages: [...c.suggestedLanguages],
      })
    }
    let displayNames: Intl.DisplayNames | null = null
    try {
      displayNames = new Intl.DisplayNames(["en"], { type: "region" })
    } catch {
      displayNames = null
    }
    for (const entry of [...installedPacks, ...(catalog?.packs ?? [])]) {
      for (const rawCode of entry.countries ?? []) {
        const code = rawCode.toUpperCase()
        if (!/^[A-Z]{2}$/.test(code) || code === "ZZ") continue
        let item = byCode.get(code)
        if (!item) {
          item = {
            code,
            name: displayNames?.of(code) || code,
            suggestedLanguages: [],
          }
          byCode.set(code, item)
        }
        const lang = entry.language.toLowerCase()
        if (!item.suggestedLanguages.includes(lang)) {
          item.suggestedLanguages.push(lang)
        }
      }
    }
    return Array.from(byCode.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [installedPacks, catalog])

  const selectedCountryMeta = useMemo(
    () =>
      allCountries.find(
        (c) => c.code.toUpperCase() === (country ?? "").toUpperCase()
      ) ?? null,
    [allCountries, country]
  )

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase()
    if (!q) return allCountries
    return allCountries.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
    )
  }, [allCountries, countrySearch])

  // Discover languages from installed packs, catalog entries, and country suggestions
  const languageChoices = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; nativeName: string; installedCount: number; catalogCount: number }
    >()

    const ensure = (code: string, name?: string, nativeName?: string) => {
      const k = code.toLowerCase()
      const known = WORLD_LANGUAGE_LABELS[k]
      if (!map.has(k)) {
        map.set(k, {
          code: k,
          name: name || known?.name || code.toUpperCase(),
          nativeName: nativeName || known?.nativeName || name || code.toUpperCase(),
          installedCount: 0,
          catalogCount: 0,
        })
      }
      return map.get(k)!
    }

    for (const p of installedPacks) {
      const entry = ensure(p.language, undefined, p.languageName)
      entry.installedCount += 1
    }
    for (const c of catalog?.packs ?? []) {
      const entry = ensure(c.language, undefined, c.languageName)
      entry.catalogCount += 1
    }
    if (selectedCountryMeta) {
      for (const code of selectedCountryMeta.suggestedLanguages) {
        if (map.has(code) || (catalog?.packs.length ?? 0) === 0) {
          ensure(code)
        }
      }
    }

    let list = Array.from(map.values())
    const q = languageSearch.trim().toLowerCase()
    if (q) {
      list = list.filter(
        (l) =>
          l.code.includes(q) ||
          l.name.toLowerCase().includes(q) ||
          l.nativeName.toLowerCase().includes(q)
      )
    }

    // Prioritize selected language, country suggestions, installed packs, then native name
    const suggestedOrder = selectedCountryMeta?.suggestedLanguages ?? []
    list.sort((a, b) => {
      if (language && a.code === language.toLowerCase()) return -1
      if (language && b.code === language.toLowerCase()) return 1
      const aIdx = suggestedOrder.indexOf(a.code)
      const bIdx = suggestedOrder.indexOf(b.code)
      if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx
      if (aIdx !== -1) return -1
      if (bIdx !== -1) return 1
      if (a.installedCount !== b.installedCount) return b.installedCount - a.installedCount
      return a.nativeName.localeCompare(b.nativeName)
    })
    return list
  }, [installedPacks, catalog, selectedCountryMeta, languageSearch, language])

  const visibleInstalledPacks = useMemo(() => {
    if (!language) return installedPacks
    return installedPacks.filter((p) => p.language.toLowerCase() === language.toLowerCase())
  }, [installedPacks, language])

  const catalogById = useMemo(() => {
    const m = new Map<string, WorldCatalogEntry>()
    for (const entry of catalog?.packs ?? []) {
      m.set(entry.id, entry)
    }
    return m
  }, [catalog])

  const installedIds = useMemo(() => new Set(installedPacks.map((p) => p.id)), [installedPacks])

  const visibleDownloadablePacks = useMemo(() => {
    const entries = catalog?.packs ?? []
    return entries.filter((entry) => {
      if (installedIds.has(entry.id)) return false
      if (language && entry.language.toLowerCase() !== language.toLowerCase()) return false
      if (!language && country) {
        return entry.countries.some((c) => c.toUpperCase() === country.toUpperCase())
      }
      return true
    })
  }, [catalog, installedIds, language, country])

  const handleSelectCountry = async (code: string | null) => {
    if (!code) {
      await useWorldStore.getState().selectCountry(null)
      return
    }
    const meta = allCountries.find((c) => c.code === code)
    // Country is a shortcut that suggests languages — never forces one if user already picked another
    const currentLang = useWorldStore.getState().language
    const suggested =
      currentLang && meta?.suggestedLanguages.includes(currentLang)
        ? currentLang
        : meta?.suggestedLanguages[0] ?? currentLang
    await useWorldStore.getState().selectCountry(code, suggested ?? null)
  }

  const handleBrowseImportFile = async () => {
    try {
      const selected = await openFileDialog({
        multiple: false,
        title: "Import World Mode Bible Pack (.sqlite)",
        filters: [{ name: "Lifestone Bible Pack", extensions: ["sqlite"] }],
      })
      if (typeof selected === "string" && selected.trim()) {
        await useWorldStore.getState().inspectImportFile(selected)
      }
    } catch (err) {
      toast.error("Could not open file picker", {
        description: err instanceof Error ? err.message : String(err),
      })
    }
  }

  const handleConfirmDownload = async (entry: WorldCatalogEntry) => {
    setConfirmDownload(null)
    const installed = await useWorldStore.getState().downloadPack(entry)
    if (installed) {
      setUnwrappedPack(installed)
      toast.success(`Unwrapped ${installed.abbreviation} — ${installed.name}`, {
        description: "Verified SHA-256 checksum & unpacked offline. Ready to browse chapters & verses!",
      })
    } else {
      const err = useWorldStore.getState().downloadProgressByPackId[entry.id]?.error
      if (err) {
        toast.error(`Download issue for ${entry.abbreviation}`, { description: err })
      }
    }
  }

  const handleAcceptImport = async () => {
    const installed = await useWorldStore.getState().acceptImportPack()
    if (installed) {
      setUnwrappedPack(installed)
      toast.success(`Unwrapped ${installed.abbreviation} (${installed.name})`, {
        description: `Verified ${installed.verseCount.toLocaleString()} verses in quarantine — saved 100% offline.`,
      })
    }
  }

  const handleDeletePack = async (pack: WorldPackManifest) => {
    if (confirmDeleteId !== pack.id) {
      setConfirmDeleteId(pack.id)
      return
    }
    setConfirmDeleteId(null)
    await useWorldStore.getState().deletePack(pack.id)
    toast.info(`Removed ${pack.abbreviation} (${pack.name}) from World Mode`)
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => useWorldStore.getState().setPickerOpen(open)}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <GlobeIcon className="size-4.5" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold">
                  World Mode — Languages &amp; Offline Packs
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Choose a language first (or tap a country as a shortcut) to load cleared regional Bible packs.
                </DialogDescription>
              </div>
            </div>

            {enabled && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => {
                  void useWorldStore.getState().toggleWorldMode(false)
                  useWorldStore.getState().setPickerOpen(false)
                }}
              >
                Exit to Default Lifestone
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="space-y-4">
          {/* 3-Step Human-Friendly Flow Strip */}
          <div className="grid grid-cols-3 gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-2.5 text-[0.68rem]">
            <div className="space-y-0.5">
              <p className="font-semibold text-emerald-300">1. Country / Language</p>
              <p className="text-muted-foreground">Pick your language or tap a country shortcut.</p>
            </div>
            <div className="space-y-0.5 border-l border-border/60 pl-2">
              <p className="font-semibold text-emerald-300">2. Download &amp; Unwrap</p>
              <p className="text-muted-foreground">Unpacks once onto your PC — 100% offline forever.</p>
            </div>
            <div className="space-y-0.5 border-l border-border/60 pl-2">
              <p className="font-semibold text-emerald-300">3. Chapters &amp; Normal Exit</p>
              <p className="text-muted-foreground">Browse books &amp; verses, or return safely to Normal Mode.</p>
            </div>
          </div>

          {/* Unwrapped & Ready Banner */}
          {unwrappedPack && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2.5">
                <CheckCircle2Icon className="size-4.5 shrink-0 text-emerald-400" />
                <div>
                  <p className="font-semibold text-foreground">
                    Pack Unwrapped &amp; Saved Offline: {unwrappedPack.name} ({unwrappedPack.abbreviation})
                  </p>
                  <p className="text-[0.68rem] text-emerald-200/85">
                    {unwrappedPack.bookCount} books · {unwrappedPack.verseCount.toLocaleString()} verses ready offline. You can return to Normal Mode anytime and your pack stays saved.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  className="h-7 gap-1.5 bg-emerald-600 text-xs text-white hover:bg-emerald-500"
                  onClick={() => {
                    setUnwrappedPack(null)
                    useWorldStore.getState().setPickerOpen(false)
                  }}
                >
                  <BookOpenIcon className="size-3.5" />
                  Open Chapters &amp; Verses
                </Button>
              </div>
            </div>
          )}

          {/* Transparent STT capability notice */}
          <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/25 px-3 py-2 text-xs text-muted-foreground">
            <MicIcon className="size-3.5 shrink-0 text-amber-400" />
            <span>
              <strong className="text-foreground/90">English speech recognition:</strong> Live voice detection listens in English and automatically displays matching verses in your active World Mode pack.
            </span>
          </div>

          {/* Language-first Picker */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-foreground">
                  1. Language ({languageChoices.length})
                </span>
                {selectedCountryMeta && (
                  <span className="text-[0.68rem] text-emerald-400">
                    Suggested for {selectedCountryMeta.name}
                  </span>
                )}
              </div>
              <Input
                value={languageSearch}
                onChange={(e) => setLanguageSearch(e.target.value)}
                placeholder="Search language (e.g. Hausa, Igbo, Spanish)..."
                className="h-6.5 w-56 text-xs"
              />
            </div>
            <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pr-1">
              <Button
                size="xs"
                variant={language === null ? "default" : "outline"}
                className="h-7 text-xs"
                onClick={() => void useWorldStore.getState().selectLanguage(null)}
              >
                All Languages
              </Button>
              {languageChoices.slice(0, languageSearch.trim() ? 60 : 28).map((lang) => {
                const isSelected = language?.toLowerCase() === lang.code.toLowerCase()
                const isSuggested =
                  selectedCountryMeta?.suggestedLanguages.includes(lang.code) ?? false
                return (
                  <Button
                    key={lang.code}
                    size="xs"
                    variant={isSelected ? "default" : "outline"}
                    className={`h-7 gap-1.5 text-xs ${
                      !isSelected && isSuggested ? "border-emerald-500/40 bg-emerald-500/5" : ""
                    }`}
                    onClick={() => void useWorldStore.getState().selectLanguage(lang.code)}
                  >
                    <span>{lang.nativeName}</span>
                    <span className="font-mono text-[0.625rem] opacity-70 uppercase">
                      {lang.code}
                    </span>
                    {lang.installedCount > 0 && (
                      <Badge variant="secondary" className="h-4 px-1 text-[0.6rem]">
                        {lang.installedCount}
                      </Badge>
                    )}
                  </Button>
                )
              })}
            </div>
          </div>

          {/* Country Shortcut Picker */}
          <div className="space-y-2 rounded-lg border border-border/60 bg-muted/15 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Country Shortcut (optional — suggests local languages)
              </span>
              <Input
                value={countrySearch}
                onChange={(e) => setCountrySearch(e.target.value)}
                placeholder="Filter country (e.g. Nigeria, Brazil)..."
                className="h-6.5 w-48 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {country && (
                <Button
                  size="xs"
                  variant="ghost"
                  className="h-6 px-2 text-[0.68rem] text-muted-foreground"
                  onClick={() => void handleSelectCountry(null)}
                >
                  Clear Country
                </Button>
              )}
              {filteredCountries.slice(0, 12).map((c) => {
                const active = country?.toUpperCase() === c.code.toUpperCase()
                return (
                  <Button
                    key={c.code}
                    size="xs"
                    variant={active ? "secondary" : "ghost"}
                    className={`h-6 px-2 text-[0.68rem] ${
                      active ? "border border-emerald-500/40 text-emerald-400" : ""
                    }`}
                    onClick={() => void handleSelectCountry(c.code)}
                  >
                    <span className="font-mono opacity-70">{c.code}</span>
                    <span>{c.name}</span>
                  </Button>
                )
              })}
            </div>
          </div>

          {/* Quarantine Inspection Error or Preview Card */}
          {importError && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive">
              <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-semibold">Imported pack blocked by security check</p>
                <p className="opacity-90">{importError}</p>
              </div>
              <Button
                size="icon-xs"
                variant="ghost"
                className="h-6 w-6"
                onClick={() => useWorldStore.getState().clearImportState()}
              >
                <XIcon className="size-3.5" />
              </Button>
            </div>
          )}

          {importPreview && (
            <div className="space-y-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheckIcon className="size-4 text-emerald-400" />
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      Quarantine Verified: {importPreview.inspection.manifest.name} ({importPreview.inspection.manifest.abbreviation})
                    </p>
                    <p className="text-[0.68rem] text-muted-foreground">
                      From <span className="font-mono">{importPreview.originalFilename}</span> ·{" "}
                      {importPreview.inspection.manifest.bookCount} books ·{" "}
                      {importPreview.inspection.manifest.verseCount.toLocaleString()} verses ·{" "}
                      v{importPreview.inspection.manifest.packVersion}
                      {importPreview.replacesExistingVersion
                        ? ` (replaces v${importPreview.replacesExistingVersion})`
                        : ""}
                    </p>
                  </div>
                </div>
                <Badge variant="outline" className="text-[0.65rem]">
                  {getCoverageBadgeLabel(importPreview.inspection.manifest.coverage).label}
                </Badge>
              </div>

              <div className="rounded border border-border/60 bg-background/60 p-2 text-[0.7rem] text-muted-foreground space-y-1">
                <p className="text-foreground/90 font-medium">
                  Credit: {importPreview.inspection.manifest.creditText}
                </p>
                <p>
                  License: {importPreview.inspection.manifest.licenseName} · Source:{" "}
                  <span className="font-mono">{importPreview.inspection.manifest.sourceUrl}</span>
                </p>
                <p>
                  Books: {importPreview.inspection.sampleBooks.join(", ")}
                  {importPreview.inspection.manifest.bookCount >
                  importPreview.inspection.sampleBooks.length
                    ? "…"
                    : ""}
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() => void useWorldStore.getState().rejectImportPreview()}
                >
                  Discard
                </Button>
                <Button
                  size="sm"
                  className="h-7 gap-1.5 text-xs"
                  onClick={() => void handleAcceptImport()}
                >
                  <ShieldCheckIcon className="size-3.5" />
                  Trust &amp; Install Pack
                </Button>
              </div>
            </div>
          )}

          {/* Download Size + Mobile Data Confirmation Prompt */}
          {confirmDownload && (
            <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
              <div className="flex items-start gap-2">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-amber-400" />
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    Download {confirmDownload.abbreviation} — {confirmDownload.name}?
                  </p>
                  <p className="text-muted-foreground">
                    Size: <strong>{formatBytesCompact(confirmDownload.sizeBytes)}</strong> ·{" "}
                    {confirmDownload.bookCount} books ({getCoverageBadgeLabel(confirmDownload.coverage).label}).
                    Avoid cellular mobile data if you are on a metered connection. Works 100% offline once downloaded.
                  </p>
                  <p className="text-[0.68rem] text-muted-foreground">
                    Credit: {confirmDownload.creditText}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() => setConfirmDownload(null)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="h-7 gap-1.5 text-xs"
                  onClick={() => void handleConfirmDownload(confirmDownload)}
                >
                  <DownloadIcon className="size-3.5" />
                  Confirm ({formatBytesCompact(confirmDownload.sizeBytes)})
                </Button>
              </div>
            </div>
          )}

          {/* Packs List (Installed + Catalog) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-foreground">
                  2. Bible Packs ({visibleInstalledPacks.length} installed, {visibleDownloadablePacks.length} available)
                </span>
                {catalogFromCache && (
                  <Badge variant="outline" className="gap-1 text-[0.625rem] text-amber-400">
                    <WifiOffIcon className="size-2.5" />
                    Cached Offline Catalog
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  size="xs"
                  variant="outline"
                  className="h-7 gap-1 text-xs"
                  disabled={isInspectingImport}
                  onClick={() => void handleBrowseImportFile()}
                  title="Safely inspect and import a .sqlite Bible pack from USB drive or WhatsApp"
                >
                  {isInspectingImport ? (
                    <Loader2Icon className="size-3 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <FolderInputIcon className="size-3" />
                  )}
                  Import Pack (.sqlite)
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  className="h-7 gap-1 text-xs"
                  disabled={isCatalogLoading}
                  onClick={() => void useWorldStore.getState().fetchCatalog(true)}
                >
                  <RefreshCwIcon
                    className={`size-3 ${
                      isCatalogLoading ? "animate-spin motion-reduce:animate-none" : ""
                    }`}
                  />
                  Refresh Catalog
                </Button>
              </div>
            </div>

            {catalogError && !catalogFromCache && (
              <div className="rounded-md border border-border/60 bg-muted/20 px-2.5 py-1.5 text-[0.7rem] text-muted-foreground">
                Catalog note: {catalogError}
              </div>
            )}

            <ScrollArea className="h-64 rounded-lg border border-border/70 bg-muted/10 p-2">
              <div className="space-y-2">
                {/* Installed Packs */}
                {visibleInstalledPacks.map((pack) => {
                  const isActive = enabled && activePackId === pack.id
                  const catalogMatch = catalogById.get(pack.id)
                  const hasUpdate =
                    catalogMatch && compareSemver(catalogMatch.packVersion, pack.packVersion) > 0
                  const cov = getCoverageBadgeLabel(pack.coverage)

                  return (
                    <div
                      key={pack.id}
                      className={`rounded-lg border p-2.5 transition-colors motion-reduce:transition-none ${
                        isActive
                          ? "border-emerald-500/50 bg-emerald-500/10"
                          : "border-border/60 bg-card/60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-foreground">
                              {pack.abbreviation}
                            </span>
                            <span className="truncate text-xs font-medium text-foreground">
                              {pack.name}
                            </span>
                            <Badge variant="outline" className="h-4 px-1.5 text-[0.6rem]">
                              {cov.label}
                            </Badge>
                            <Badge variant="secondary" className="h-4 px-1.5 text-[0.6rem]">
                              Offline · v{pack.packVersion}
                            </Badge>
                          </div>
                          <p className="text-[0.68rem] text-muted-foreground">
                            {pack.languageName} · {pack.bookCount} books ·{" "}
                            {pack.verseCount.toLocaleString()} verses · {pack.licenseName}
                          </p>
                          <p className="line-clamp-1 text-[0.65rem] text-muted-foreground/80">
                            {pack.creditText}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {hasUpdate && catalogMatch && (
                            <Button
                              size="xs"
                              variant="outline"
                              className="h-7 gap-1 border-amber-500/40 text-xs text-amber-400"
                              onClick={() => setConfirmDownload(catalogMatch)}
                            >
                              Update v{catalogMatch.packVersion}
                            </Button>
                          )}
                          <Button
                            size="xs"
                            variant={isActive ? "secondary" : "default"}
                            className="h-7 gap-1 text-xs"
                            onClick={async () => {
                              if (!enabled) {
                                await useWorldStore.getState().toggleWorldMode(true)
                              }
                              await useWorldStore.getState().selectActivePack(pack.id)
                              useWorldStore.getState().setPickerOpen(false)
                            }}
                          >
                            {isActive ? (
                              <>
                                <CheckCircle2Icon className="size-3 text-emerald-400" />
                                Active
                              </>
                            ) : (
                              <>
                                <BookOpenIcon className="size-3" />
                                Use Pack
                              </>
                            )}
                          </Button>
                          <Button
                            size="icon-xs"
                            variant={confirmDeleteId === pack.id ? "destructive" : "ghost"}
                            className="h-7 w-7"
                            title={
                              confirmDeleteId === pack.id
                                ? "Click again to delete this pack"
                                : "Remove pack"
                            }
                            onClick={() => void handleDeletePack(pack)}
                          >
                            <Trash2Icon className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  )
                })}

                {/* Downloadable Catalog Packs (cleared === true only) */}
                {visibleDownloadablePacks.slice(0, 80).map((entry) => {
                  const prog = progressByPack[entry.id]
                  const isDownloading =
                    prog?.status === "downloading" || prog?.status === "verifying"
                  const isPaused = prog?.status === "cancelled"
                  const pct =
                    prog && prog.totalBytes > 0
                      ? Math.min(100, Math.round((prog.downloadedBytes / prog.totalBytes) * 100))
                      : 0
                  const cov = getCoverageBadgeLabel(entry.coverage)

                  return (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-border/60 bg-card/40 p-2.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-foreground">
                              {entry.abbreviation}
                            </span>
                            <span className="truncate text-xs font-medium text-foreground">
                              {entry.name}
                            </span>
                            <Badge variant="outline" className="h-4 px-1.5 text-[0.6rem]">
                              {cov.label}
                            </Badge>
                            <Badge variant="outline" className="h-4 px-1.5 text-[0.6rem]">
                              {formatBytesCompact(entry.sizeBytes)}
                            </Badge>
                          </div>
                          <p className="text-[0.68rem] text-muted-foreground">
                            {entry.languageName} · {entry.bookCount} books · {entry.licenseName} · v{entry.packVersion}
                          </p>
                          <p className="line-clamp-1 text-[0.65rem] text-muted-foreground/80">
                            {entry.creditText}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {isDownloading ? (
                            <Button
                              size="xs"
                              variant="outline"
                              className="h-7 gap-1 text-xs"
                              onClick={() => void useWorldStore.getState().cancelDownload(entry.id)}
                            >
                              <PauseIcon className="size-3" />
                              Pause ({pct}%)
                            </Button>
                          ) : (
                            <Button
                              size="xs"
                              variant="outline"
                              className="h-7 gap-1 text-xs"
                              onClick={() => setConfirmDownload(entry)}
                            >
                              <DownloadIcon className="size-3" />
                              {isPaused ? `Resume (${pct}%)` : "Download"}
                            </Button>
                          )}
                        </div>
                      </div>

                      {(isDownloading || isPaused || prog?.status === "failed") && prog && (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full bg-emerald-500 transition-[width] motion-reduce:transition-none"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <p className="text-[0.65rem] text-muted-foreground">
                            {prog.status === "verifying"
                              ? "Verifying SHA-256 checksum & SQLite signature..."
                              : prog.status === "cancelled"
                              ? `Paused at ${formatBytesCompact(prog.downloadedBytes)} / ${formatBytesCompact(prog.totalBytes)}. Click Resume anytime.`
                              : prog.status === "failed"
                              ? prog.error ?? "Download failed."
                              : `${formatBytesCompact(prog.downloadedBytes)} / ${formatBytesCompact(prog.totalBytes)} (${pct}%)`}
                          </p>
                        </div>
                      )}
                    </div>
                  )
                })}

                {visibleDownloadablePacks.length > 80 && (
                  <p className="px-2 py-1 text-center text-[0.68rem] text-muted-foreground">
                    Showing 80 of {visibleDownloadablePacks.length} packs — choose a language or country filter above to narrow results.
                  </p>
                )}

                {visibleInstalledPacks.length === 0 && visibleDownloadablePacks.length === 0 && (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    No cleared packs found for this language yet. Choose <strong>All Languages</strong> or click <strong>Import Pack (.sqlite)</strong> to verify and load a pack from USB or WhatsApp.
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
