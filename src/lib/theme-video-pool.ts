import { readFile } from "@tauri-apps/plugin-fs"

interface PooledThemeVideo {
  key: string
  blobUrl: string | null
  video: HTMLVideoElement | null
  ready: boolean
  failed: boolean
  refCount: number
  listeners: Set<() => void>
  cleanupTimer: ReturnType<typeof setTimeout> | null
}

const pool = new Map<string, PooledThemeVideo>()

const VIDEO_MIME_MAP: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
}

export function extractThemeVideoFileName(urlOrPath: string): string {
  if (!urlOrPath) return ""
  if (urlOrPath.startsWith("blob:") || urlOrPath.startsWith("data:")) {
    return "Custom Motion Video"
  }
  const normalized = urlOrPath.replace(/\\/g, "/")
  const base = normalized.split("/").pop() || normalized
  // Strip trailing -<13-digit-timestamp> before extension if imported into theme_media
  return base.replace(/-\d{11,15}(\.[a-z0-9]+)$/i, "$1")
}

async function resolvePlayableVideoSrc(urlOrPath: string): Promise<{ src: string; isOwnedBlob: boolean }> {
  if (/^(https?|blob|data):/i.test(urlOrPath)) {
    return { src: urlOrPath, isOwnedBlob: false }
  }
  const bytes = await readFile(urlOrPath)
  const ext = urlOrPath.split(".").pop()?.toLowerCase() || "mp4"
  const mime = VIDEO_MIME_MAP[ext] || "video/mp4"
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }))
  return { src: blobUrl, isOwnedBlob: true }
}

function notifyEntryListeners(entry: PooledThemeVideo) {
  for (const fn of entry.listeners) {
    try {
      fn()
    } catch {
      // ignore individual listener errors
    }
  }
}

function startLoadingEntry(entry: PooledThemeVideo, initialLoop: boolean, initialMuted: boolean) {
  if (typeof document === "undefined") return

  void (async () => {
    try {
      const { src, isOwnedBlob } = await resolvePlayableVideoSrc(entry.key)
      if (isOwnedBlob) {
        entry.blobUrl = src
      }
      // If entry was disposed while reading bytes, clean up immediately
      if (!pool.has(entry.key)) {
        if (isOwnedBlob) URL.revokeObjectURL(src)
        return
      }

      const video = document.createElement("video")
      video.playsInline = true
      video.preload = "auto"
      video.muted = initialMuted
      video.loop = initialLoop
      video.crossOrigin = "anonymous"

      const markReady = () => {
        if (!entry.ready && video.videoWidth > 0 && video.videoHeight > 0) {
          entry.ready = true
          notifyEntryListeners(entry)
        }
        if (video.paused) {
          video.play().catch(() => {})
        }
      }

      video.addEventListener("loadeddata", markReady)
      video.addEventListener("canplay", markReady)
      video.addEventListener("seeked", () => notifyEntryListeners(entry))
      video.addEventListener("ended", () => {
        if (video.loop) {
          video.currentTime = 0
          video.play().catch(() => {})
        }
      })
      video.addEventListener("error", () => {
        entry.failed = true
        console.warn("[theme-video-pool] Failed decoding video:", entry.key.slice(0, 120))
      })

      video.src = src
      entry.video = video
      video.load()
      video.play().catch(() => {})
    } catch (err) {
      entry.failed = true
      console.warn("[theme-video-pool] Failed reading video source:", entry.key.slice(0, 120), err)
    }
  })()
}

export interface AcquireThemeVideoOptions {
  loop?: boolean
  muted?: boolean
  /** Only true on the main Broadcast Projector window if user explicitly unmuted video audio */
  controlAudio?: boolean
  onReady?: () => void
}

export interface ThemeVideoHandle {
  getElement: () => HTMLVideoElement | null
  isReady: () => boolean
  syncPlayback: (opts: { loop: boolean; muted: boolean; controlAudio?: boolean }) => void
  release: () => void
}

export function acquireThemeVideo(
  urlOrPath: string,
  options: AcquireThemeVideoOptions = {}
): ThemeVideoHandle {
  const key = urlOrPath.trim()
  if (!key || typeof document === "undefined") {
    return {
      getElement: () => null,
      isReady: () => false,
      syncPlayback: () => {},
      release: () => {},
    }
  }

  let entry = pool.get(key)
  const loop = options.loop ?? true
  const muted = options.controlAudio ? (options.muted ?? true) : true

  if (!entry) {
    entry = {
      key,
      blobUrl: null,
      video: null,
      ready: false,
      failed: false,
      refCount: 0,
      listeners: new Set(),
      cleanupTimer: null,
    }
    pool.set(key, entry)
    startLoadingEntry(entry, loop, muted)
  }

  if (entry.cleanupTimer) {
    clearTimeout(entry.cleanupTimer)
    entry.cleanupTimer = null
  }

  entry.refCount += 1
  if (options.onReady) {
    entry.listeners.add(options.onReady)
  }

  if (entry.video) {
    entry.video.loop = loop
    if (options.controlAudio) {
      entry.video.muted = options.muted ?? true
    }
    if (entry.video.paused) {
      entry.video.play().catch(() => {})
    }
  }

  if (entry.ready && options.onReady) {
    queueMicrotask(() => options.onReady?.())
  }

  let released = false
  const activeEntry = entry

  return {
    getElement: () => (activeEntry.ready ? activeEntry.video : null),
    isReady: () => activeEntry.ready,
    syncPlayback: (next) => {
      if (!activeEntry.video) return
      activeEntry.video.loop = next.loop
      if (next.controlAudio) {
        activeEntry.video.muted = next.muted
      }
      if (activeEntry.video.paused) {
        activeEntry.video.play().catch(() => {})
      }
    },
    release: () => {
      if (released) return
      released = true
      if (options.onReady) {
        activeEntry.listeners.delete(options.onReady)
      }
      activeEntry.refCount = Math.max(0, activeEntry.refCount - 1)
      if (activeEntry.refCount === 0) {
        // Grace period before revoking so quick tab/theme switches don't re-read disk
        activeEntry.cleanupTimer = setTimeout(() => {
          if (activeEntry.refCount > 0) return
          pool.delete(key)
          if (activeEntry.video) {
            activeEntry.video.pause()
            activeEntry.video.removeAttribute("src")
            activeEntry.video.load()
            activeEntry.video = null
          }
          if (activeEntry.blobUrl) {
            URL.revokeObjectURL(activeEntry.blobUrl)
            activeEntry.blobUrl = null
          }
        }, 8000)
      }
    },
  }
}
