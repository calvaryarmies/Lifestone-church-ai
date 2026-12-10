import "./styles/scripture-fonts.css"
import { createRoot } from "react-dom/client"
import { useRef, useEffect, useCallback, useState } from "react"
import { invoke, convertFileSrc } from "@tauri-apps/api/core"
import { readFile } from "@tauri-apps/plugin-fs"
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow"
import { emit, emitTo, listen } from "@tauri-apps/api/event"
import { renderVerse } from "@/lib/verse-renderer"
import {
  acquireThemeVideo,
  type ThemeVideoHandle,
} from "@/lib/theme-video-pool"
import type { BroadcastTheme, VerseRenderData, MediaItem } from "@/types/broadcast"
import type { NdiConfigEventPayload, NdiFrameRequest } from "@/types"

function uint8ToBase64(bytes: Uint8Array | Uint8ClampedArray): string {
  const CHUNK = 0x8000
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(
      String.fromCharCode.apply(
        null,
        bytes.subarray(i, i + CHUNK) as unknown as number[]
      )
    )
  }
  return btoa(parts.join(""))
}

const OUTPUT_ID = (() => {
  const param = new URLSearchParams(window.location.search).get("output")
  if (param) return param
  try {
    const label = getCurrentWebviewWindow().label
    if (label.includes("alt")) return "alt"
  } catch {}
  return "main"
})()

interface BroadcastPayload {
  theme: BroadcastTheme
  verse: VerseRenderData | null
  outputId?: string
}

interface MediaUpdatePayload {
  media: MediaItem | null
  isPlaying: boolean
  base64Data?: string
  outputId?: string
  isMuted?: boolean
  playbackMode?: 'loop' | 'play-once'
}

function resolveMediaSrc(media: MediaItem | null): string {
  if (!media) return ""
  if (media.assetUrl) return media.assetUrl
  if (!media.path) return ""
  if (/^(https?|blob|data):/i.test(media.path)) return media.path
  try {
    return convertFileSrc(media.path)
  } catch (e) {
    console.error("[resolveMediaSrc] failed:", e)
    return media.path
  }
}

function useMediaSrc(media: MediaItem | null): string {
  const [src, setSrc] = useState("")

  useEffect(() => {
    let cancelled = false
    let blobUrl = ""

    const load = async () => {
      if (!media) {
        if (!cancelled) setSrc("")
        return
      }

      if (media.assetUrl) {
        if (!cancelled) setSrc(media.assetUrl)
        return
      }

      if (!media.path) {
        if (!cancelled) setSrc("")
        return
      }

      if (/^(https?|blob|data):/i.test(media.path)) {
        if (!cancelled) setSrc(media.path)
        return
      }

      try {
        if (media.type === "video") {
          const bytes = await readFile(media.path)
          const ext = media.path.split(".").pop()?.toLowerCase() || "mp4"
          const mimeMap: Record<string, string> = {
            mp4: "video/mp4",
            mov: "video/quicktime",
            avi: "video/x-msvideo",
            mkv: "video/x-matroska",
            webm: "video/webm",
            ogv: "video/ogg",
            m4v: "video/mp4",
          }
          blobUrl = URL.createObjectURL(
            new Blob([bytes], { type: mimeMap[ext] || "video/mp4" })
          )
          if (!cancelled) setSrc(blobUrl)
        } else {
          const url = convertFileSrc(media.path)
          if (!cancelled) setSrc(url)
        }
      } catch (e) {
        console.error("[useMediaSrc] Failed:", media.path, e)
        if (!cancelled) setSrc("")
      }
    }

    load()

    return () => {
      cancelled = true
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [media?.id, media?.type, media?.path, media?.assetUrl])

  return src
}

// ── Subtle drifting golden light motes shown only on standby ───────────────
const STANDBY_PARTICLES = [
  { left: "18%", top: "78%", size: 3, dx: "-14px", dy: "-90px", dur: 11, delay: -2.0 },
  { left: "28%", top: "68%", size: 2.5, dx: "16px", dy: "-110px", dur: 13, delay: -6.5 },
  { left: "36%", top: "82%", size: 3.5, dx: "-10px", dy: "-100px", dur: 10.5, delay: -4.2 },
  { left: "44%", top: "72%", size: 2, dx: "12px", dy: "-85px", dur: 14, delay: -8.8 },
  { left: "54%", top: "76%", size: 3, dx: "-16px", dy: "-105px", dur: 12, delay: -1.3 },
  { left: "63%", top: "66%", size: 2.5, dx: "14px", dy: "-95px", dur: 13.5, delay: -9.4 },
  { left: "72%", top: "80%", size: 3.5, dx: "-12px", dy: "-115px", dur: 11.5, delay: -5.1 },
  { left: "82%", top: "74%", size: 2.5, dx: "10px", dy: "-90px", dur: 15, delay: -10.2 },
  { left: "24%", top: "48%", size: 2, dx: "18px", dy: "-80px", dur: 12.5, delay: -3.7 },
  { left: "76%", top: "46%", size: 2.5, dx: "-18px", dy: "-85px", dur: 13, delay: -7.6 },
] as const

// ── Encouraging scripture verse carousel shown on standby ──────────────────
const STANDBY_VERSES = [
  { text: "I can do all things through Christ who strengthens me.",       ref: "Philippians 4:13" },
  { text: "The LORD is my shepherd; I shall not want.",                   ref: "Psalm 23:1"       },
  { text: "For God so loved the world that He gave His only Son.",        ref: "John 3:16"        },
  { text: "Trust in the LORD with all your heart.",                       ref: "Proverbs 3:5"     },
  { text: "Be strong and courageous. Do not be afraid.",                  ref: "Joshua 1:9"       },
  { text: "The joy of the LORD is your strength.",                        ref: "Nehemiah 8:10"    },
  { text: "With God all things are possible.",                            ref: "Matthew 19:26"    },
  { text: "He gives power to the faint, and strength to the powerless.",  ref: "Isaiah 40:29"     },
]

function StandbyVerseCarousel() {
  const [idx, setIdx] = useState(0)
  const [visible, setVisible] = useState(true)
  const DISPLAY_MS = 6000
  const FADE_MS = 800

  useEffect(() => {
    const cycle = setInterval(() => {
      setVisible(false)
      setTimeout(() => {
        setIdx((i) => (i + 1) % STANDBY_VERSES.length)
        setVisible(true)
      }, FADE_MS)
    }, DISPLAY_MS)
    return () => clearInterval(cycle)
  }, [])

  const verse = STANDBY_VERSES[idx]
  return (
    <div
      className="sb-anim"
      style={{
        position: "relative",
        zIndex: 2,
        maxWidth: "clamp(260px, 78vw, 1120px)",
        textAlign: "center",
        transition: `opacity ${FADE_MS}ms ease, transform ${FADE_MS}ms ease`,
        opacity: visible ? 1 : 0,
        transform: visible ? "translate3d(0, 0, 0)" : "translate3d(0, 8px, 0)",
      }}
    >
      <div style={{
        fontSize: "clamp(0.9rem, min(1.85vw, 2.25vh), 2.15rem)",
        fontWeight: 400,
        fontStyle: "italic",
        color: "rgba(226, 232, 240, 0.95)",
        lineHeight: 1.6,
        marginBottom: "clamp(6px, 1vh, 18px)",
        fontFamily: "Georgia, 'Times New Roman', serif",
        textShadow: "0 2px 16px rgba(0,0,0,0.7)",
      }}>
        {verse.text}
      </div>
      <div style={{
        fontSize: "clamp(0.65rem, min(1.05vw, 1.35vh), 1.3rem)",
        fontWeight: 600,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
        color: "rgba(234, 179, 8, 0.88)",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}>
        — {verse.ref}
      </div>
    </div>
  )
}

export function BroadcastCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const mediaContainerRef = useRef<HTMLDivElement>(null)
  const latestData = useRef<BroadcastPayload | null>(null)
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map())
  const ndiConfigRef = useRef<NdiConfigEventPayload>({
    active: false,
    fps: 24,
    width: 1920,
    height: 1080,
  })
  const ndiCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const lastPushRef = useRef(0)
  const pushingRef = useRef(false)
  const hideControlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [currentMedia, setCurrentMedia] = useState<MediaItem | null>(null)
  const [mediaReady, setMediaReady] = useState(false)
  const [mediaMuted, setMediaMuted] = useState(true)
  const [mediaLoop, setMediaLoop] = useState(true)
  const [mediaPlaying, setMediaPlaying] = useState(true)
  const [activeVerse, setActiveVerse] = useState<VerseRenderData | null>(null)
  const [activeTheme, setActiveTheme] = useState<BroadcastTheme | null>(null)
  const [showControls, setShowControls] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const currentMediaRef = useRef<MediaItem | null>(null)
  const themeVideoRef = useRef<ThemeVideoHandle | null>(null)
  const [themeVideoReady, setThemeVideoReady] = useState(false)
  const [themeVideoSrc, setThemeVideoSrc] = useState<string | null>(null)

  useEffect(() => {
    currentMediaRef.current = currentMedia
  }, [currentMedia])

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = mediaMuted
    }
  }, [mediaMuted])

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.loop = mediaLoop
    }
  }, [mediaLoop])

  useEffect(() => {
    if (videoRef.current) {
      if (mediaPlaying) {
        videoRef.current.play().catch(() => {})
      } else {
        videoRef.current.pause()
      }
    }
  }, [mediaPlaying])

  const mediaSrc = useMediaSrc(currentMedia)

  // Wake and auto-hide floating control bar on mouse movement
  const handleMouseMove = useCallback(() => {
    setShowControls(true)
    if (hideControlsTimer.current) clearTimeout(hideControlsTimer.current)
    hideControlsTimer.current = setTimeout(() => {
      setShowControls(false)
    }, 3200)
  }, [])

  // Window control actions
  const handleMinimize = useCallback(async () => {
    try {
      const win = getCurrentWebviewWindow()
      await win.minimize()
    } catch (e) {
      console.warn("Minimize error:", e)
    }
  }, [])

  const handleToggleFullscreen = useCallback(async () => {
    try {
      const win = getCurrentWebviewWindow()
      const current = await win.isFullscreen().catch(() => false)
      await win.setFullscreen(!current)
      setIsFullscreen(!current)
    } catch (e) {
      console.warn("Fullscreen toggle error:", e)
    }
  }, [])

  const handleClose = useCallback(async () => {
    try {
      // Hide the window immediately — 0ms lag
      const win = getCurrentWebviewWindow()
      await win.hide().catch(() => {})
      invoke("close_broadcast_window", { outputId: OUTPUT_ID }).catch(() => {})
    } catch (e) {
      console.warn("Close window error:", e)
    }
  }, [])

  // Draw scripture verse or theme background to canvas
  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const container = mediaContainerRef.current
    if (!canvas || !container) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const w = container.clientWidth
    const h = container.clientHeight
    if (w === 0 || h === 0) return

    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    ctx.clearRect(0, 0, w, h)

    const payload = latestData.current
    if (!payload?.theme) {
      return
    }

    const { theme, verse } = payload
    // When media is active (image/video), display the media clean without scripture text overlay
    const shouldDrawText = !!verse && !currentMedia

    if (shouldDrawText) {
      const scale = w / theme.resolution.width
      const useDomVideoLayer =
        !ndiConfigRef.current.active &&
        theme.background.type === "video" &&
        Boolean(theme.background.video?.url) &&
        Boolean(themeVideoSrc)
      renderVerse(ctx, theme, verse, {
        scale,
        imageCache: imageCacheRef.current,
        videoElement: themeVideoRef.current?.getElement() ?? null,
        skipBackground: useDomVideoLayer,
      })
    }
  }, [currentMedia, themeVideoSrc])

  const preloadBackgroundImage = useCallback(
    (theme: BroadcastTheme) => {
      const bg = theme.background
      if (bg.type !== "image" || !bg.image?.url) return
      const url = bg.image.url
      if (imageCacheRef.current.has(url)) return
      const img = new Image()
      img.onload = () => {
        imageCacheRef.current.set(url, img)
        draw()
      }
      img.onerror = () => console.warn("[broadcast-output] bg failed:", url)
      img.src = url
    },
    [draw]
  )

  const pushNdiFrame = useCallback(async () => {
    if (!ndiConfigRef.current.active || pushingRef.current) return
    pushingRef.current = true
    try {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext("2d")
      if (!ctx) return

      const tw = ndiConfigRef.current.width
      const th = ndiConfigRef.current.height
      let sc = ctx,
        sw = canvas.width,
        sh = canvas.height

      if (canvas.width !== tw || canvas.height !== th) {
        const nc = ndiCanvasRef.current ?? document.createElement("canvas")
        nc.width = tw
        nc.height = th
        const nx = nc.getContext("2d")
        if (!nx) return
        nx.drawImage(canvas, 0, 0, tw, th)
        ndiCanvasRef.current = nc
        sc = nx
        sw = tw
        sh = th
      }

      const id = sc.getImageData(0, 0, sw, sh)
      await invoke("push_ndi_frame", {
        request: {
          outputId: OUTPUT_ID,
          width: sw,
          height: sh,
          rgbaBase64: uint8ToBase64(id.data),
        } as NdiFrameRequest,
      })
      lastPushRef.current = Date.now()
    } catch (e) {
      console.warn("[broadcast-output] NDI push failed", e)
    } finally {
      pushingRef.current = false
    }
  }, [])

  const pushNdiBurst = useCallback(() => {
    void pushNdiFrame()
    setTimeout(() => void pushNdiFrame(), 150)
    setTimeout(() => void pushNdiFrame(), 300)
  }, [pushNdiFrame])

  const themeVideoUrl =
    !currentMedia &&
    activeTheme?.background.type === "video" &&
    activeTheme.background.video?.url
      ? activeTheme.background.video.url
      : ""
  const themeVideoLoop = activeTheme?.background.video?.loop ?? true
  const themeVideoMuted = activeTheme?.background.video?.muted ?? true

  useEffect(() => {
    if (!themeVideoUrl) {
      themeVideoRef.current?.release()
      themeVideoRef.current = null
      setThemeVideoReady(false)
      setThemeVideoSrc(null)
      return
    }

    const handle = acquireThemeVideo(themeVideoUrl, {
      loop: themeVideoLoop,
      muted: themeVideoMuted,
      controlAudio: true,
      onReady: () => {
        setThemeVideoReady(true)
        setThemeVideoSrc(handle.getPlayableUrl())
        draw()
        pushNdiBurst()
      },
    })
    themeVideoRef.current = handle
    if (handle.getPlayableUrl()) {
      setThemeVideoSrc(handle.getPlayableUrl())
    }
    if (handle.isReady()) {
      setThemeVideoReady(true)
    }

    return () => {
      handle.release()
      if (themeVideoRef.current === handle) {
        themeVideoRef.current = null
      }
    }
  }, [themeVideoUrl, themeVideoLoop, themeVideoMuted, draw, pushNdiBurst])

  useEffect(() => {
    themeVideoRef.current?.syncPlayback({
      loop: themeVideoLoop,
      muted: themeVideoMuted,
      controlAudio: true,
    })
  }, [themeVideoLoop, themeVideoMuted])

  // Theme Background Video NDI render tick (when NDI is active, composite video onto canvas at ~20fps;
  // when NDI is inactive, the GPU-accelerated DOM <video> layer renders smoothly at 60fps with zero CPU loop!)
  useEffect(() => {
    if (
      !ndiConfigRef.current.active ||
      !activeVerse ||
      currentMedia ||
      !themeVideoUrl ||
      !themeVideoReady
    ) {
      return
    }

    let rafId: number
    let lastDraw = 0
    const tick = (now: number) => {
      if (now - lastDraw >= 33) {
        lastDraw = now
        draw()
        if (
          ndiConfigRef.current.active &&
          Date.now() - lastPushRef.current >= 50
        ) {
          void pushNdiFrame()
        }
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [
    activeVerse,
    currentMedia,
    themeVideoUrl,
    themeVideoReady,
    draw,
    pushNdiFrame,
  ])

  // Video render tick
  useEffect(() => {
    if (!latestData.current?.verse) return
    if (currentMedia?.type !== "video" || !mediaReady) return

    let rafId: number
    const tick = () => {
      draw()
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [currentMedia, mediaReady, draw])

  // Setup listeners and bidirectional sync
  useEffect(() => {
    const currentWindow = getCurrentWebviewWindow()
    currentWindow.isFullscreen().then(setIsFullscreen).catch(() => {})

    const handleVerseUpdate = (payload: BroadcastPayload) => {
      if (payload.outputId && payload.outputId !== OUTPUT_ID) return
      latestData.current = payload
      setActiveVerse(payload.verse)
      setActiveTheme(payload.theme)
      preloadBackgroundImage(payload.theme)
      draw()
      pushNdiBurst()
    }

    // Listen locally to window events
    const unlistenWindowVerse = currentWindow.listen<BroadcastPayload>(
      "broadcast:verse-update",
      (event) => handleVerseUpdate(event.payload)
    )

    // Also listen to global broadcast events
    const unlistenGlobalVerse = listen<BroadcastPayload>(
      "broadcast:verse-update",
      (event) => handleVerseUpdate(event.payload)
    )

    const unlistenNdiConfig = currentWindow.listen<NdiConfigEventPayload>(
      "broadcast:ndi-config",
      (event) => {
        ndiConfigRef.current = event.payload
        if (event.payload.active) pushNdiBurst()
      }
    )

    const handleMediaUpdate = (payload: MediaUpdatePayload) => {
      if (payload.outputId && payload.outputId !== OUTPUT_ID) return

      const isMuted = payload.isMuted ?? payload.media?.isMuted ?? true
      const playbackMode = payload.playbackMode ?? payload.media?.playbackMode ?? "loop"
      const shouldLoop = playbackMode !== "play-once"
      const shouldPlay = payload.isPlaying ?? true

      setMediaMuted(isMuted)
      setMediaLoop(shouldLoop)
      setMediaPlaying(shouldPlay)

      // Direct, immediate DOM update on video element for strongest playback grip
      if (videoRef.current) {
        videoRef.current.muted = isMuted
        videoRef.current.loop = shouldLoop
        if (!shouldPlay) {
          videoRef.current.pause()
        } else if (payload.media && videoRef.current.paused) {
          videoRef.current.play().catch(() => {})
        }
      }

      // If media hasn't changed (same id, or both null), do NOT reset mediaReady or reload
      const prevMedia = currentMediaRef.current
      if (prevMedia && payload.media && prevMedia.id === payload.media.id && (prevMedia.assetUrl === payload.media.assetUrl || !payload.media.assetUrl)) {
        return
      }

      setCurrentMedia(payload.media)
      setMediaReady(false)
    }

    const unlistenWindowMedia = currentWindow.listen<MediaUpdatePayload>(
      "broadcast:media-update",
      (event) => handleMediaUpdate(event.payload)
    )

    const unlistenGlobalMedia = listen<MediaUpdatePayload>(
      "broadcast:media-update",
      (event) => handleMediaUpdate(event.payload)
    )

    // Handshake burst: Announce ready to main window repeatedly until initial theme/verse arrives
    const announceReady = () => {
      console.log("[broadcast-output] Announcing ready for output:", OUTPUT_ID)
      void currentWindow.emitTo("main", "broadcast:output-ready", { output: OUTPUT_ID }).catch((e) => {
        console.warn("[broadcast-output] emitTo main failed:", e)
      })
      void emit("broadcast:output-ready", { output: OUTPUT_ID }).catch((e) => {
        console.warn("[broadcast-output] global emit failed:", e)
      })
    }

    // Announce immediately, then retry every 300ms for up to 10 seconds
    announceReady()
    let retryCount = 0
    const syncInterval = setInterval(() => {
      if (!latestData.current && retryCount < 33) {
        retryCount++
        announceReady()
      } else {
        clearInterval(syncInterval)
      }
    }, 300)

    // Check NDI status
    void invoke<{ active: boolean; width: number; height: number; fps: number } | null>(
      "get_ndi_status",
      { outputId: OUTPUT_ID }
    )
      .then((status) => {
        if (status?.active) {
          ndiConfigRef.current = {
            active: true,
            fps: status.fps,
            width: status.width,
            height: status.height,
          }
        }
      })
      .catch(() => {})

    // Keyboard shortcuts: Escape to exit fullscreen, F11 to toggle
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        currentWindow.isFullscreen().then((fs) => {
          if (fs) {
            void currentWindow.setFullscreen(false)
            setIsFullscreen(false)
          } else {
            void handleMinimize()
          }
        }).catch(() => {})
      } else if (e.key === "F11") {
        e.preventDefault()
        void handleToggleFullscreen()
      }
    }

    window.addEventListener("keydown", handleKeyDown)

    return () => {
      clearInterval(syncInterval)
      window.removeEventListener("keydown", handleKeyDown)
      unlistenWindowVerse.then((fn) => fn())
      unlistenGlobalVerse.then((fn) => fn())
      unlistenNdiConfig.then((fn) => fn())
      unlistenWindowMedia.then((fn) => fn())
      unlistenGlobalMedia.then((fn) => fn())
    }
  }, [draw, preloadBackgroundImage, pushNdiBurst, handleMinimize, handleToggleFullscreen])

  // Periodic NDI frame push
  useEffect(() => {
    const timer = setInterval(() => {
      if (!ndiConfigRef.current.active) return
      if (Date.now() - lastPushRef.current > 2000) void pushNdiFrame()
    }, 2000)
    return () => clearInterval(timer)
  }, [pushNdiFrame])

  // Resize listener to re-draw canvas
  useEffect(() => {
    const handleResize = () => draw()
    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [draw])

  return (
    <div
      ref={mediaContainerRef}
      onMouseMove={handleMouseMove}
      onDoubleClick={handleToggleFullscreen}
      style={{
        width: "100vw",
        height: "100vh",
        position: "relative",
        background: activeTheme?.background?.color || "radial-gradient(ellipse at center, #0d121f 0%, #05070b 70%, #000000 100%)",
        overflow: "hidden",
        cursor: showControls ? "default" : "none",
      }}
    >
      {/* Theme Motion Video Layer (plays smoothly behind live Scripture overlay when a verse is active) */}
      {activeVerse &&
        !currentMedia &&
        themeVideoSrc &&
        activeTheme?.background.type === "video" &&
        activeTheme.background.video && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              overflow: "hidden",
              background: "#090d16",
              pointerEvents: "none",
            }}
          >
            {activeTheme.background.video.fit === "contain" && (
              <video
                key={`${themeVideoSrc}-proj-ambient`}
                src={themeVideoSrc}
                muted
                playsInline
                loop={activeTheme.background.video.loop}
                autoPlay
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  opacity: 0.45,
                  filter: `blur(24px) brightness(${Math.max(
                    0.2,
                    (activeTheme.background.video.brightness / 100) * 0.55
                  )})`,
                }}
              />
            )}
            <video
              key={`${themeVideoSrc}-proj-main`}
              src={themeVideoSrc}
              muted={activeTheme.background.video.muted}
              playsInline
              loop={activeTheme.background.video.loop}
              autoPlay
              preload="auto"
              onLoadedData={(e) => {
                e.currentTarget.play().catch(() => {})
                draw()
              }}
              style={{
                position: "relative",
                width: "100%",
                height: "100%",
                display: "block",
                objectFit:
                  activeTheme.background.video.fit === "stretch"
                    ? "fill"
                    : activeTheme.background.video.fit === "cover"
                      ? "cover"
                      : "contain",
                filter: `brightness(${
                  activeTheme.background.video.brightness / 100
                })${
                  activeTheme.background.video.blur > 0
                    ? ` blur(${activeTheme.background.video.blur}px)`
                    : ""
                }`,
              }}
            />
            {activeTheme.background.video.tint && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  backgroundColor: activeTheme.background.video.tint,
                }}
              />
            )}
          </div>
        )}

      {/* Media Layer (Image Background) */}
      {currentMedia?.type === "image" && (
        <img
          src={mediaSrc}
          alt="broadcast"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
          crossOrigin="anonymous"
          onLoad={() => {
            setMediaReady(true)
            draw()
            pushNdiBurst()
          }}
          onError={() => {
            console.error("[broadcast-output] img error")
            setMediaReady(false)
          }}
        />
      )}

      {/* Media Layer (Video Background) */}
      {currentMedia?.type === "video" && mediaSrc && (
        <video
          ref={videoRef}
          key={mediaSrc}
          src={mediaSrc}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
          muted={mediaMuted}
          playsInline
          loop={mediaLoop}
          preload="auto"
          autoPlay={mediaPlaying}
          onCanPlay={(e) => {
            setMediaReady(true)
            if (mediaPlaying) {
              e.currentTarget.play().catch(() => {})
            }
          }}
          onLoadedData={(e) => {
            setMediaReady(true)
            if (mediaPlaying) {
              e.currentTarget.play().catch(() => {})
            }
            draw()
            pushNdiBurst()
          }}
          onEnded={(e) => {
            if (!mediaLoop) {
              e.currentTarget.pause()
            }
          }}
          onError={() => {
            setMediaReady(false)
          }}
        />
      )}

      {/* ── Standby Screen: centered animated logo inside concentric rings + scripture carousel ── */}
      {!activeVerse && !currentMedia && (
        <div
          className="sb-idle-root sb-anim"
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            overflow: "hidden",
            padding: "clamp(20px, 4vh, 72px) clamp(20px, 4vw, 80px)",
            boxSizing: "border-box",
            background:
              "radial-gradient(ellipse 80% 65% at 50% 42%, rgba(20, 30, 55, 0.86) 0%, rgba(4, 6, 14, 1) 82%)",
            animation: "sb-stage-enter 0.95s cubic-bezier(0.22, 1, 0.36, 1) both",
          }}
        >
          {/* ── GPU-composited CSS animations (transform & opacity only, idle screen only) ── */}
          <style>{`
            @keyframes sb-stage-enter {
              from { opacity: 0; transform: scale(0.975); }
              to   { opacity: 1; transform: scale(1); }
            }
            @keyframes sb-halo-spin {
              from { transform: rotate(0deg); }
              to   { transform: rotate(360deg); }
            }
            @keyframes sb-ripple {
              0%   { transform: scale(0.68); opacity: 0; }
              18%  { opacity: 0.44; }
              100% { transform: scale(2.45); opacity: 0; }
            }
            @keyframes sb-glow-breathe {
              0%, 100% { opacity: 0.48; transform: scale(0.94); }
              50%      { opacity: 0.92; transform: scale(1.14); }
            }
            @keyframes sb-logo-float {
              0%, 100% { transform: translate3d(0, 0px, 0); }
              50%      { transform: translate3d(0, -10px, 0); }
            }
            @keyframes sb-logo-breathe {
              0%, 100% { transform: scale(1); }
              50%      { transform: scale(1.038); }
            }
            @keyframes sb-sheen-sweep {
              0%, 62% { transform: translate3d(-165%, 0, 0) rotate(22deg); opacity: 0; }
              72%     { opacity: 0.45; }
              88%     { opacity: 0.45; }
              100%    { transform: translate3d(185%, 0, 0) rotate(22deg); opacity: 0; }
            }
            @keyframes sb-particle-rise {
              0%   { transform: translate3d(0, 0, 0) scale(0.65); opacity: 0; }
              18%  { opacity: 0.78; }
              82%  { opacity: 0.55; }
              100% { transform: translate3d(var(--sb-dx, 0px), var(--sb-dy, -90px), 0) scale(1); opacity: 0; }
            }
            @keyframes sb-dot-ping {
              0%   { transform: scale(1); opacity: 0.7; }
              70%  { transform: scale(2.4); opacity: 0; }
              100% { transform: scale(2.4); opacity: 0; }
            }
            @media (prefers-reduced-motion: reduce) {
              .sb-anim {
                animation: none !important;
                transition: none !important;
              }
              .sb-ripple-ring {
                animation: none !important;
                opacity: 0.16 !important;
                transform: scale(1.45) !important;
              }
              .sb-ripple-ring-outer {
                animation: none !important;
                opacity: 0.09 !important;
                transform: scale(1.95) !important;
              }
              .sb-particle,
              .sb-sheen,
              .sb-dot-halo {
                display: none !important;
              }
            }
          `}</style>

          {/* ── Deep background ambient glow ── */}
          <div style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            background: "radial-gradient(ellipse 58% 48% at 50% 38%, rgba(99, 102, 241, 0.17) 0%, transparent 72%)",
          }} />

          {/* ── Subtle drifting golden particles ── */}
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
            {STANDBY_PARTICLES.map((p, i) => (
              <span
                key={i}
                className="sb-particle sb-anim"
                style={{
                  position: "absolute",
                  left: p.left,
                  top: p.top,
                  width: `clamp(${p.size}px, ${(p.size * 0.16).toFixed(2)}vmin, ${p.size * 2.2}px)`,
                  height: `clamp(${p.size}px, ${(p.size * 0.16).toFixed(2)}vmin, ${p.size * 2.2}px)`,
                  borderRadius: "50%",
                  background: "radial-gradient(circle, #fef08a 0%, #f59e0b 65%, transparent 100%)",
                  willChange: "transform, opacity",
                  animation: `sb-particle-rise ${p.dur}s ease-in-out ${p.delay}s infinite`,
                  ["--sb-dx" as string]: p.dx,
                  ["--sb-dy" as string]: p.dy,
                }}
              />
            ))}
          </div>

          {/* ── Centered Logo Emblem Stage inside Concentric Light Rings ── */}
          <div
            style={{
              position: "relative",
              width: "clamp(108px, min(24vw, 18vh), 320px)",
              height: "clamp(108px, min(24vw, 18vh), 320px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: "clamp(20px, 3.2vh, 52px)",
              flexShrink: 0,
              zIndex: 1,
            }}
          >
            {/* Rotating soft conic light-ray halo behind logo */}
            <div
              className="sb-anim"
              style={{
                position: "absolute",
                width: "335%",
                height: "335%",
                borderRadius: "50%",
                background:
                  "conic-gradient(from 0deg, transparent 0%, rgba(251,191,36,0.14) 8%, transparent 18%, rgba(129,140,248,0.09) 32%, transparent 44%, rgba(251,191,36,0.15) 58%, transparent 70%, rgba(129,140,248,0.08) 84%, transparent 100%)",
                WebkitMaskImage:
                  "radial-gradient(circle, rgba(0,0,0,1) 18%, rgba(0,0,0,0.45) 48%, transparent 72%)",
                maskImage:
                  "radial-gradient(circle, rgba(0,0,0,1) 18%, rgba(0,0,0,0.45) 48%, transparent 72%)",
                willChange: "transform",
                animation: "sb-halo-spin 42s linear infinite",
                pointerEvents: "none",
              }}
            />

            {/* Expanding concentric ripple rings of light */}
            <div
              className="sb-anim sb-ripple-ring"
              style={{
                position: "absolute",
                width: "142%",
                height: "142%",
                borderRadius: "50%",
                border: "1.5px solid rgba(251, 191, 36, 0.34)",
                willChange: "transform, opacity",
                animation: "sb-ripple 9.6s cubic-bezier(0.16, 0.65, 0.35, 1) 0s infinite",
                pointerEvents: "none",
              }}
            />
            <div
              className="sb-anim sb-ripple-ring-outer"
              style={{
                position: "absolute",
                width: "142%",
                height: "142%",
                borderRadius: "50%",
                border: "1.5px solid rgba(251, 191, 36, 0.28)",
                willChange: "transform, opacity",
                animation: "sb-ripple 9.6s cubic-bezier(0.16, 0.65, 0.35, 1) -3.2s infinite",
                pointerEvents: "none",
              }}
            />
            <div
              className="sb-anim sb-ripple-ring-outer"
              style={{
                position: "absolute",
                width: "142%",
                height: "142%",
                borderRadius: "50%",
                border: "1px solid rgba(165, 180, 252, 0.24)",
                willChange: "transform, opacity",
                animation: "sb-ripple 9.6s cubic-bezier(0.16, 0.65, 0.35, 1) -6.4s infinite",
                pointerEvents: "none",
              }}
            />

            {/* Delicate static inner framing ring (anchors emblem in all motion modes) */}
            <div
              style={{
                position: "absolute",
                width: "130%",
                height: "130%",
                borderRadius: "50%",
                border: "1px solid rgba(251, 191, 36, 0.16)",
                pointerEvents: "none",
              }}
            />

            {/* Breathing golden glow pulse behind logo */}
            <div
              className="sb-anim"
              style={{
                position: "absolute",
                width: "215%",
                height: "215%",
                borderRadius: "50%",
                background:
                  "radial-gradient(circle, rgba(251,191,36,0.42) 0%, rgba(234,179,8,0.16) 42%, rgba(99,102,241,0.06) 62%, transparent 74%)",
                willChange: "transform, opacity",
                animation: "sb-glow-breathe 6.5s ease-in-out infinite",
                pointerEvents: "none",
              }}
            />

            {/* Gentle vertical float + breathing scale + rounded mask (no square edges, no top-left pinning) */}
            <div
              className="sb-anim"
              style={{
                position: "relative",
                width: "100%",
                height: "100%",
                willChange: "transform",
                animation: "sb-logo-float 7.5s ease-in-out infinite",
              }}
            >
              <div
                className="sb-anim"
                style={{
                  position: "relative",
                  width: "100%",
                  height: "100%",
                  borderRadius: "24%",
                  overflow: "hidden",
                  border: "1.5px solid rgba(251, 191, 36, 0.38)",
                  boxShadow:
                    "0 14px 44px rgba(0, 0, 0, 0.65), 0 0 28px rgba(234, 179, 8, 0.28)",
                  willChange: "transform",
                  animation: "sb-logo-breathe 6.5s ease-in-out infinite",
                }}
              >
                <img
                  src="/lifestone-logo.png"
                  alt="Lifestone Church AI"
                  style={{
                    position: "relative",
                    top: "auto",
                    left: "auto",
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    display: "block",
                    transform: "scale(1.04)",
                    userSelect: "none",
                  }}
                />
                {/* Soft diagonal light-ray sweep across emblem */}
                <div
                  className="sb-sheen sb-anim"
                  style={{
                    position: "absolute",
                    inset: "-35%",
                    background:
                      "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.06) 35%, rgba(254,240,138,0.42) 50%, rgba(255,255,255,0.06) 65%, transparent 100%)",
                    willChange: "transform, opacity",
                    animation: "sb-sheen-sweep 10s ease-in-out infinite",
                    pointerEvents: "none",
                  }}
                />
              </div>
            </div>
          </div>

          {/* ── LIFESTONE wordmark ── */}
          <div style={{
            position: "relative",
            zIndex: 2,
            fontSize: "clamp(1.6rem, min(3.8vw, 4.4vh), 4.4rem)",
            fontWeight: 800,
            letterSpacing: "0.3em",
            textIndent: "0.3em",
            textTransform: "uppercase",
            color: "#ffffff",
            textShadow: "0 2px 24px rgba(0,0,0,0.85)",
            marginBottom: "clamp(4px, 0.9vh, 14px)",
            fontFamily: "system-ui, -apple-system, sans-serif",
            background: "linear-gradient(135deg, #ffffff 22%, #fde68a 52%, #ffffff 82%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
          }}>
            LIFESTONE
          </div>

          {/* ── Tagline ── */}
          <div style={{
            position: "relative",
            zIndex: 2,
            fontSize: "clamp(0.68rem, min(1.25vw, 1.5vh), 1.45rem)",
            fontWeight: 500,
            letterSpacing: "0.22em",
            textTransform: "uppercase",
            color: "rgba(148, 163, 184, 0.8)",
            marginBottom: "clamp(20px, 3.5vh, 52px)",
            textAlign: "center",
            fontFamily: "system-ui, -apple-system, sans-serif",
          }}>
            Real-time Bible for Live Worship
          </div>

          {/* ── Rotating encouraging scripture carousel ── */}
          <StandbyVerseCarousel />

          {/* ── Live-ready badge ── */}
          <div style={{
            position: "relative",
            zIndex: 2,
            display: "flex",
            alignItems: "center",
            gap: "clamp(8px, 0.8vw, 14px)",
            padding: "clamp(7px, 0.9vh, 13px) clamp(18px, 2vw, 32px)",
            borderRadius: 9999,
            border: "1px solid rgba(255, 255, 255, 0.12)",
            backgroundColor: "rgba(10, 16, 36, 0.78)",
            backdropFilter: "blur(14px)",
            marginTop: "clamp(20px, 3.5vh, 52px)",
          }}>
            <span style={{ position: "relative", width: 9, height: 9, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
              <span
                className="sb-dot-halo sb-anim"
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: "50%",
                  backgroundColor: "#22c55e",
                  willChange: "transform, opacity",
                  animation: "sb-dot-ping 2.4s cubic-bezier(0, 0, 0.2, 1) infinite",
                }}
              />
              <span style={{
                position: "relative",
                width: 9,
                height: 9,
                borderRadius: "50%",
                backgroundColor: "#22c55e",
                display: "inline-block",
              }} />
            </span>
            <span style={{
              fontSize: "clamp(0.62rem, min(0.95vw, 1.2vh), 1.15rem)",
              fontWeight: 600,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: "#e2e8f0",
              fontFamily: "system-ui, -apple-system, sans-serif",
            }}>
              {OUTPUT_ID === "alt" ? "Alt Projector" : "Program Output"} · Connected & Ready
            </span>
          </div>
        </div>
      )}

      {/* Canvas Layer (Renders Live Verses) */}
      <canvas
        ref={canvasRef}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
        }}
      />

      {/* Floating Top-Right Window Controls (Minimize, Maximize, Close) */}
      <div
        style={{
          position: "absolute",
          top: 16,
          right: 16,
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 10px",
          borderRadius: 10,
          backgroundColor: "rgba(15, 23, 42, 0.82)",
          border: "1px solid rgba(255, 255, 255, 0.12)",
          backdropFilter: "blur(16px)",
          boxShadow: "0 8px 32px rgba(0, 0, 0, 0.6)",
          opacity: showControls ? 1 : 0,
          transform: showControls ? "translateY(0)" : "translateY(-8px)",
          transition: "opacity 0.25s ease, transform 0.25s ease",
          zIndex: 50,
          pointerEvents: showControls ? "auto" : "none",
        }}
      >
        <span
          style={{
            fontSize: "0.6875rem",
            color: "#94a3b8",
            fontWeight: 600,
            paddingRight: 8,
            borderRight: "1px solid rgba(255, 255, 255, 0.1)",
            letterSpacing: "0.05em",
          }}
        >
          {OUTPUT_ID === "alt" ? "ALT" : "PROJECTOR"}
        </span>

        {/* Minimize Button */}
        <button
          onClick={handleMinimize}
          title="Minimize window"
          style={{
            width: 28,
            height: 28,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "transparent",
            border: "none",
            borderRadius: 6,
            color: "#cbd5e1",
            cursor: "pointer",
            transition: "background-color 0.15s, color 0.15s",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.1)"
            e.currentTarget.style.color = "#ffffff"
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = "transparent"
            e.currentTarget.style.color = "#cbd5e1"
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>

        {/* Maximize / Fullscreen Button */}
        <button
          onClick={handleToggleFullscreen}
          title={isFullscreen ? "Restore window (F11)" : "Maximize fullscreen (F11)"}
          style={{
            width: 28,
            height: 28,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "transparent",
            border: "none",
            borderRadius: 6,
            color: "#cbd5e1",
            cursor: "pointer",
            transition: "background-color 0.15s, color 0.15s",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.1)"
            e.currentTarget.style.color = "#ffffff"
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = "transparent"
            e.currentTarget.style.color = "#cbd5e1"
          }}
        >
          {isFullscreen ? (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <rect x="4" y="4" width="16" height="16" rx="2" />
            </svg>
          ) : (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="15 3 21 3 21 9" />
              <polyline points="9 21 3 21 3 15" />
              <line x1="21" y1="3" x2="14" y2="10" />
              <line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          )}
        </button>

        {/* Close Button */}
        <button
          onClick={handleClose}
          title="Close projector window (Esc)"
          style={{
            width: 28,
            height: 28,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "transparent",
            border: "none",
            borderRadius: 6,
            color: "#f87171",
            cursor: "pointer",
            transition: "background-color 0.15s, color 0.15s",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(239, 68, 68, 0.2)"
            e.currentTarget.style.color = "#ffffff"
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = "transparent"
            e.currentTarget.style.color = "#f87171"
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>
  )
}

const root = document.getElementById("broadcast-root")!
createRoot(root).render(<BroadcastCanvas />)