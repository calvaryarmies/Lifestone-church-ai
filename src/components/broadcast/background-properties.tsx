import { useEffect, useState } from "react"
import { AlertCircleIcon, FilmIcon, RepeatIcon, VolumeXIcon } from "lucide-react"
import { useBroadcastStore } from "@/stores/broadcast-store"
import {
  pickThemeBackgroundImage,
  pickThemeBackgroundVideo,
} from "@/lib/theme-designer-files"
import {
  acquireThemeVideo,
  extractThemeVideoFileName,
} from "@/lib/theme-video-pool"
import { Slider } from "@/components/ui/slider"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"

function parseColorOpacity(color: string): { hex: string; opacity: number } {
  if (color.length === 9 && color.startsWith("#")) {
    const alphaHex = color.slice(7, 9)
    const alpha = parseInt(alphaHex, 16) / 255
    return { hex: color.slice(0, 7), opacity: Math.round(alpha * 100) }
  }
  if (color.length === 7 && color.startsWith("#")) {
    return { hex: color, opacity: 100 }
  }
  return { hex: color || "#000000", opacity: 100 }
}

function buildColorWithOpacity(hex: string, opacity: number): string {
  if (opacity >= 100) return hex
  const alphaHex = Math.round((opacity / 100) * 255)
    .toString(16)
    .padStart(2, "0")
  return `${hex}${alphaHex}`
}

function SolidSection() {
  const draftTheme = useBroadcastStore((s) => s.draftTheme)
  const update = useBroadcastStore((s) => s.updateDraftNested)

  if (!draftTheme) return null

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium text-muted-foreground">Background Color</label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={draftTheme.background.color}
          onChange={(e) => update("background.color", e.target.value)}
          className="h-7 w-8 cursor-pointer rounded border border-input bg-transparent p-0.5"
        />
        <Input
          value={draftTheme.background.color}
          onChange={(e) => {
            const v = e.target.value
            if (/^#[0-9a-fA-F]{6}$/.test(v)) {
              update("background.color", v)
            }
          }}
          className="w-24 font-mono"
        />
      </div>
    </div>
  )
}

function GradientSection() {
  const draftTheme = useBroadcastStore((s) => s.draftTheme)
  const update = useBroadcastStore((s) => s.updateDraftNested)

  if (!draftTheme || !draftTheme.background.gradient) return null

  const gradient = draftTheme.background.gradient
  const stop0 = gradient.stops[0] ?? { color: "#000000", position: 0 }
  const stop1 = gradient.stops[1] ?? { color: "#ffffff", position: 100 }

  return (
    <div className="flex flex-col gap-3">
      {/* Gradient Type */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Gradient Type</label>
        <Select
          value={gradient.type}
          onValueChange={(v) => update("background.gradient.type", v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="linear">Linear</SelectItem>
            <SelectItem value="radial">Radial</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Angle (only for linear) */}
      {gradient.type === "linear" && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-muted-foreground">Angle</label>
            <span className="text-xs tabular-nums text-muted-foreground">{gradient.angle}&deg;</span>
          </div>
          <Slider
            min={0}
            max={360}
            step={1}
            value={[gradient.angle]}
            onValueChange={([v]) => update("background.gradient.angle", v)}
          />
        </div>
      )}

      {/* Color Stop 1 */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Color Stop 1</label>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={stop0.color}
            onChange={(e) => update("background.gradient.stops.0.color", e.target.value)}
            className="h-7 w-8 cursor-pointer rounded border border-input bg-transparent p-0.5"
          />
          <Input
            value={stop0.color}
            onChange={(e) => {
              const v = e.target.value
              if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                update("background.gradient.stops.0.color", v)
              }
            }}
            className="w-20 font-mono"
          />
        </div>
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-muted-foreground">Position</label>
          <span className="text-xs tabular-nums text-muted-foreground">{stop0.position}%</span>
        </div>
        <Slider
          min={0}
          max={100}
          step={1}
          value={[stop0.position]}
          onValueChange={([v]) => update("background.gradient.stops.0.position", v)}
        />
      </div>

      {/* Color Stop 2 */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Color Stop 2</label>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={stop1.color}
            onChange={(e) => update("background.gradient.stops.1.color", e.target.value)}
            className="h-7 w-8 cursor-pointer rounded border border-input bg-transparent p-0.5"
          />
          <Input
            value={stop1.color}
            onChange={(e) => {
              const v = e.target.value
              if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                update("background.gradient.stops.1.color", v)
              }
            }}
            className="w-20 font-mono"
          />
        </div>
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-muted-foreground">Position</label>
          <span className="text-xs tabular-nums text-muted-foreground">{stop1.position}%</span>
        </div>
        <Slider
          min={0}
          max={100}
          step={1}
          value={[stop1.position]}
          onValueChange={([v]) => update("background.gradient.stops.1.position", v)}
        />
      </div>
    </div>
  )
}

function ImageSection() {
  const draftTheme = useBroadcastStore((s) => s.draftTheme)
  const update = useBroadcastStore((s) => s.updateDraftNested)

  if (!draftTheme || !draftTheme.background.image) return null

  const image = draftTheme.background.image
  const tint = image.tint ? parseColorOpacity(image.tint) : { hex: "#000000", opacity: 50 }

  return (
    <div className="flex flex-col gap-3">
      {/* Image Source */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Background Image</label>
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => {
            void (async () => {
              const dataUrl = await pickThemeBackgroundImage()
              if (dataUrl) update("background.image.url", dataUrl)
            })()
          }}
        >
          Change Image
        </Button>
      </div>

      {/* Fit Mode */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Fit Mode</label>
        <Select
          value={image.fit}
          onValueChange={(v) => update("background.image.fit", v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="cover">Cover</SelectItem>
            <SelectItem value="contain">Contain</SelectItem>
            <SelectItem value="stretch">Stretch</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Effects */}
      <div className="flex flex-col gap-3 border-t pt-3">
        <h4 className="text-xs font-semibold">Effects</h4>

        {/* Blur */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-muted-foreground">Blur</label>
            <span className="text-xs tabular-nums text-muted-foreground">{image.blur}px</span>
          </div>
          <Slider
            min={0}
            max={50}
            step={1}
            value={[image.blur]}
            onValueChange={([v]) => update("background.image.blur", v)}
          />
        </div>

        {/* Brightness */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-muted-foreground">Brightness</label>
            <span className="text-xs tabular-nums text-muted-foreground">{image.brightness}%</span>
          </div>
          <Slider
            min={0}
            max={200}
            step={1}
            value={[image.brightness]}
            onValueChange={([v]) => update("background.image.brightness", v)}
          />
        </div>
      </div>

      {/* Color Overlay */}
      <div className="flex flex-col gap-3 border-t pt-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold">Color Overlay</h4>
          <input
            type="checkbox"
            checked={image.tint !== null}
            onChange={(e) => {
              if (e.target.checked) {
                update("background.image.tint", buildColorWithOpacity("#000000", 50))
              } else {
                update("background.image.tint", null)
              }
            }}
            className="h-4 w-4 rounded border-input accent-primary"
          />
        </div>

        {image.tint !== null && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={tint.hex}
                onChange={(e) =>
                  update("background.image.tint", buildColorWithOpacity(e.target.value, tint.opacity))
                }
                className="h-7 w-8 cursor-pointer rounded border border-input bg-transparent p-0.5"
              />
              <Input
                value={tint.hex}
                onChange={(e) => {
                  const v = e.target.value
                  if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                    update("background.image.tint", buildColorWithOpacity(v, tint.opacity))
                  }
                }}
                className="w-20 font-mono"
              />
            </div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-muted-foreground">Opacity</label>
              <span className="text-xs tabular-nums text-muted-foreground">{tint.opacity}%</span>
            </div>
            <Slider
              min={0}
              max={100}
              step={1}
              value={[tint.opacity]}
              onValueChange={([v]) =>
                update("background.image.tint", buildColorWithOpacity(tint.hex, v))
              }
            />
          </div>
        )}
      </div>
    </div>
  )
}

function VideoSection() {
  const draftTheme = useBroadcastStore((s) => s.draftTheme)
  const update = useBroadcastStore((s) => s.updateDraftNested)
  const [pickingError, setPickingError] = useState<string | null>(null)
  const [previewSrc, setPreviewSrc] = useState<string | null>(null)
  const [decodeError, setDecodeError] = useState<string | null>(null)
  const [videoDims, setVideoDims] = useState<string | null>(null)

  const video = draftTheme?.background.video ?? null
  const videoUrl = video?.url ?? ""
  const videoLoop = video?.loop ?? true

  useEffect(() => {
    if (!videoUrl) {
      setPreviewSrc(null)
      setDecodeError(null)
      setVideoDims(null)
      return
    }

    const syncFromHandle = (h: ReturnType<typeof acquireThemeVideo>) => {
      setPreviewSrc(h.getPlayableUrl())
      setDecodeError(h.getError())
      const el = h.getElement()
      if (el && el.videoWidth > 0 && el.videoHeight > 0) {
        setVideoDims(`${el.videoWidth}×${el.videoHeight}`)
      }
    }

    const handle = acquireThemeVideo(videoUrl, {
      loop: videoLoop,
      muted: true,
      controlAudio: false,
      onReady: () => syncFromHandle(handle),
    })
    syncFromHandle(handle)

    return () => {
      handle.release()
    }
  }, [videoUrl, videoLoop])

  if (!draftTheme || !video) return null

  const hasTint = video.tint !== null
  const tint = video.tint
    ? parseColorOpacity(video.tint)
    : { hex: "#000000", opacity: 22 }
  const displayName = extractThemeVideoFileName(video.url)

  const handleChooseVideo = async () => {
    setPickingError(null)
    try {
      const savedPath = await pickThemeBackgroundVideo()
      if (savedPath) {
        update("background.video.url", savedPath)
      }
    } catch (err) {
      setPickingError(
        err instanceof Error ? err.message : "Failed to import motion video."
      )
    }
  }

  const applyDimPreset = (
    brightness: number,
    blur: number,
    tintHex: string | null
  ) => {
    update("background.video.brightness", brightness)
    update("background.video.blur", blur)
    update("background.video.tint", tintHex)
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Motion Video Picker + Live Miniature Preview */}
      <div className="flex min-w-0 flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">
          Motion Background Video
        </label>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void handleChooseVideo()}
          className="w-full min-w-0 justify-center gap-1.5"
        >
          <FilmIcon className="size-3.5 shrink-0 text-primary" />
          <span className="truncate">
            {video.url ? "Change Motion Video" : "Choose Motion Video"}
          </span>
        </Button>

        {video.url ? (
          <div className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-2">
            {/* Live miniature 16:9 video preview */}
            {previewSrc && !decodeError ? (
              <div className="relative aspect-video w-full overflow-hidden rounded-md border border-border/60 bg-black">
                <video
                  key={previewSrc}
                  src={previewSrc}
                  muted
                  loop={video.loop}
                  autoPlay
                  playsInline
                  className="h-full w-full"
                  style={{
                    objectFit:
                      video.fit === "stretch"
                        ? "fill"
                        : video.fit === "cover"
                          ? "cover"
                          : "contain",
                    filter: `brightness(${video.brightness / 100}) blur(${Math.min(8, video.blur * 0.25)}px)`,
                  }}
                />
                {video.tint && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: video.tint }}
                  />
                )}
                <span className="pointer-events-none absolute right-1.5 bottom-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[0.55rem] text-emerald-300">
                  {videoDims ? `${videoDims} · LIVE` : "LOADING…"}
                </span>
              </div>
            ) : null}

            <div className="flex min-w-0 flex-col gap-0.5 px-0.5">
              <span className="truncate text-[0.6875rem] font-medium text-emerald-300">
                {displayName}
              </span>
              {decodeError ? (
                <span className="flex items-start gap-1 text-[0.625rem] text-amber-300">
                  <AlertCircleIcon className="mt-0.5 size-3 shrink-0" />
                  <span>{decodeError}</span>
                </span>
              ) : (
                <span className="text-[0.625rem] text-emerald-200/80">
                  Playing on loop · Scripture overlays cleanly on top
                </span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-[0.65rem] leading-relaxed text-muted-foreground">
            Choose an MP4, WebM, or MOV worship loop. Lifestone frames it
            cleanly without harsh cut-offs and overlays live Scriptures on top.
          </p>
        )}

        {pickingError && (
          <p className="text-[0.65rem] text-destructive">{pickingError}</p>
        )}
      </div>

      {/* Quick Dimming Presets (2x2 clean grid — zero right clipping!) */}
      <div className="flex min-w-0 flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">
          Video Visibility &amp; Scripture Contrast
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => applyDimPreset(96, 0, "#0000001f")}
            className="min-w-0 text-[0.625rem]"
          >
            Vivid Bright
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => applyDimPreset(82, 0, "#00000038")}
            className="min-w-0 text-[0.625rem]"
          >
            Balanced (Default)
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => applyDimPreset(74, 6, "#00000047")}
            className="min-w-0 text-[0.625rem]"
          >
            Soft Blur
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => applyDimPreset(58, 0, "#0000006b")}
            className="min-w-0 text-[0.625rem]"
          >
            Deep Dim
          </Button>
        </div>
      </div>

      {/* Fit Mode */}
      <div className="flex min-w-0 flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">
          Framing &amp; Fit
        </label>
        <Select
          value={video.fit}
          onValueChange={(v) => update("background.video.fit", v)}
        >
          <SelectTrigger className="w-full min-w-0 overflow-hidden [&>span]:truncate">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="contain">
              Full Frame — No Cut-Off
            </SelectItem>
            <SelectItem value="cover">Cover — Fill Edge-to-Edge</SelectItem>
            <SelectItem value="stretch">Stretch to Screen</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Video Brightness / Dimming */}
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="truncate text-xs font-medium text-muted-foreground">
            Video Brightness
          </label>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {video.brightness}%
          </span>
        </div>
        <Slider
          min={20}
          max={100}
          step={1}
          value={[video.brightness]}
          onValueChange={([v]) => update("background.video.brightness", v)}
        />
      </div>

      {/* Blur */}
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="truncate text-xs font-medium text-muted-foreground">
            Soft Blur
          </label>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {video.blur}px
          </span>
        </div>
        <Slider
          min={0}
          max={40}
          step={1}
          value={[video.blur]}
          onValueChange={([v]) => update("background.video.blur", v)}
        />
      </div>

      {/* Dark Scrim Tint Overlay */}
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <label className="truncate text-xs font-medium text-muted-foreground">
            Dim Scrim Overlay
          </label>
          <input
            type="checkbox"
            checked={hasTint}
            onChange={(e) => {
              if (e.target.checked) {
                update("background.video.tint", "#00000038")
              } else {
                update("background.video.tint", null)
              }
            }}
            className="h-4 w-4 shrink-0 rounded border-input accent-primary"
          />
        </div>
        {hasTint && (
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={tint.hex}
                onChange={(e) =>
                  update(
                    "background.video.tint",
                    buildColorWithOpacity(e.target.value, tint.opacity)
                  )
                }
                className="h-7 w-8 shrink-0 cursor-pointer rounded border border-input bg-transparent p-0.5"
              />
              <Input
                value={tint.hex}
                onChange={(e) => {
                  const v = e.target.value
                  if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                    update(
                      "background.video.tint",
                      buildColorWithOpacity(v, tint.opacity)
                    )
                  }
                }}
                className="w-22 min-w-0 font-mono"
              />
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {tint.opacity}%
              </span>
            </div>
            <Slider
              min={0}
              max={85}
              step={1}
              value={[tint.opacity]}
              onValueChange={([v]) =>
                update(
                  "background.video.tint",
                  buildColorWithOpacity(tint.hex, v)
                )
              }
            />
          </div>
        )}
      </div>

      {/* Loop & Mute Controls */}
      <div className="flex min-w-0 flex-col gap-2 rounded-md border border-border/60 bg-muted/20 p-2.5">
        <label className="flex min-w-0 cursor-pointer items-center justify-between gap-2 text-xs">
          <span className="flex min-w-0 items-center gap-1.5 truncate text-foreground">
            <RepeatIcon className="size-3 shrink-0 text-muted-foreground" />
            <span className="truncate">Loop Video Continuously</span>
          </span>
          <input
            type="checkbox"
            checked={video.loop}
            onChange={(e) => update("background.video.loop", e.target.checked)}
            className="h-4 w-4 shrink-0 rounded border-input accent-primary"
          />
        </label>

        <label className="flex min-w-0 cursor-pointer items-center justify-between gap-2 text-xs">
          <span className="flex min-w-0 items-center gap-1.5 truncate text-foreground">
            <VolumeXIcon className="size-3 shrink-0 text-muted-foreground" />
            <span className="truncate">Mute Video Audio</span>
          </span>
          <input
            type="checkbox"
            checked={video.muted}
            onChange={(e) => update("background.video.muted", e.target.checked)}
            className="h-4 w-4 shrink-0 rounded border-input accent-primary"
          />
        </label>
      </div>
    </div>
  )
}

function TransparentSection() {
  return (
    <div className="rounded-md border border-dashed p-3">
      <p className="text-xs text-muted-foreground">
        Background is transparent for NDI overlay mode
      </p>
    </div>
  )
}

function TextBoxSection() {
  const draftTheme = useBroadcastStore((s) => s.draftTheme)
  const update = useBroadcastStore((s) => s.updateDraftNested)

  if (!draftTheme) return null

  const textBox = draftTheme.textBox
  const { hex: boxColorHex } = parseColorOpacity(textBox.color)

  return (
    <div className="flex flex-col gap-3 border-t pt-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold">Text Box</h4>
        <input
          type="checkbox"
          checked={textBox.enabled}
          onChange={(e) => {
            update("textBox.enabled", e.target.checked)
            if (e.target.checked && textBox.opacity === 0) {
              update("textBox.opacity", 0.5)
            }
          }}
          className="h-4 w-4 rounded border-input accent-primary"
        />
      </div>

      {textBox.enabled && (
        <div className="flex flex-col gap-3">
          {/* Color */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">Color</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={boxColorHex}
                onChange={(e) => update("textBox.color", e.target.value)}
                className="h-7 w-8 cursor-pointer rounded border border-input bg-transparent p-0.5"
              />
              <Input
                value={boxColorHex}
                onChange={(e) => {
                  const v = e.target.value
                  if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                    update("textBox.color", v)
                  }
                }}
                className="w-20 font-mono"
              />
            </div>
          </div>

          {/* Opacity */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-muted-foreground">Opacity</label>
              <span className="text-xs tabular-nums text-muted-foreground">{Math.round(textBox.opacity * 100)}%</span>
            </div>
            <Slider
              min={0}
              max={100}
              step={1}
              value={[Math.round(textBox.opacity * 100)]}
              onValueChange={([v]) => update("textBox.opacity", v / 100)}
            />
          </div>

          {/* Border Radius */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-muted-foreground">Border Radius</label>
              <span className="text-xs tabular-nums text-muted-foreground">{textBox.borderRadius}px</span>
            </div>
            <Slider
              min={0}
              max={50}
              step={1}
              value={[textBox.borderRadius]}
              onValueChange={([v]) => update("textBox.borderRadius", v)}
            />
          </div>

          {/* Padding */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-muted-foreground">Padding</label>
              <span className="text-xs tabular-nums text-muted-foreground">{textBox.padding}px</span>
            </div>
            <Slider
              min={0}
              max={100}
              step={1}
              value={[textBox.padding]}
              onValueChange={([v]) => update("textBox.padding", v)}
            />
          </div>
        </div>
      )}
    </div>
  )
}

export function BackgroundProperties() {
  const draftTheme = useBroadcastStore((s) => s.draftTheme)
  const update = useBroadcastStore((s) => s.updateDraftNested)

  if (!draftTheme) return null

  const bgType = draftTheme.background.type

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Background Type */}
      <div className="flex min-w-0 flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Background Type</label>
        <Select
          value={bgType}
          onValueChange={(v) => {
            update("background.type", v)
            // Initialize gradient/image/video if switching to those types
            if (v === "gradient" && !draftTheme.background.gradient) {
              update("background.gradient", {
                type: "linear",
                angle: 180,
                stops: [
                  { color: "#000000", position: 0 },
                  { color: "#ffffff", position: 100 },
                ],
              })
            }
            if (v === "image" && !draftTheme.background.image) {
              update("background.image", {
                url: "",
                fit: "cover",
                blur: 0,
                brightness: 100,
                tint: null,
              })
            }
            if (v === "video") {
              if (!draftTheme.background.video) {
                update("background.video", {
                  url: "",
                  fit: "contain",
                  blur: 0,
                  brightness: 82,
                  tint: "#00000038",
                  loop: true,
                  muted: true,
                })
              }
              if (!draftTheme.verseText.shadow) {
                update("verseText.shadow", {
                  color: "#000000d9",
                  blur: 12,
                  x: 0,
                  y: 3,
                })
              }
            }
          }}
        >
          <SelectTrigger className="w-full min-w-0 overflow-hidden [&>span]:truncate">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="solid">Solid Color</SelectItem>
            <SelectItem value="gradient">Gradient</SelectItem>
            <SelectItem value="image">Image</SelectItem>
            <SelectItem value="video">Video (Motion Loop)</SelectItem>
            <SelectItem value="transparent">Transparent</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Conditional sections */}
      {bgType === "solid" && <SolidSection />}
      {bgType === "gradient" && <GradientSection />}
      {bgType === "image" && <ImageSection />}
      {bgType === "video" && <VideoSection />}
      {bgType === "transparent" && <TransparentSection />}

      {/* Text Box - always visible */}
      <TextBoxSection />
    </div>
  )
}
