import { create } from "zustand"
import { invoke } from "@tauri-apps/api/core"
import { useBroadcastStore } from "./broadcast-store"
import { useQueueStore } from "./queue-store"
import { useDetectionStore } from "./detection-store"
import { useBibleStore } from "./bible-store"
import { useWorldStore } from "./world-store"
import type { DetectionResult, QueueItem } from "@/types"
import type { MediaItem } from "@/types/broadcast"

export interface SessionMediaRecord {
  id: string
  type: "image" | "video"
  path: string
  name: string
  createdAt: number
  playbackMode?: "loop" | "play-once"
  isMuted?: boolean
  relativeMediaFile?: string
}

export interface SessionSummary {
  id: string
  name: string
  dateLabel: string
  folderName: string
  folderPath: string
  createdAt: number
  updatedAt: number
  mediaCount: number
  pinnedCount: number
  detectionsCount: number
  activeTranslationId?: number | null
  worldModeEnabled?: boolean
  worldPackId?: string | null
  worldLanguage?: string | null
  worldCountry?: string | null
}

export interface SavedSessionData {
  id: string
  name: string
  dateLabel: string
  folderName: string
  folderPath: string
  createdAt: number
  updatedAt: number
  activeTranslationId?: number | null
  worldModeEnabled?: boolean
  worldPackId?: string | null
  worldLanguage?: string | null
  worldCountry?: string | null
  mediaItems: SessionMediaRecord[]
  pinnedScriptures: QueueItem[]
  detections: DetectionResult[]
}

export type SessionDialogMode = "startup" | "manage"

export function formatLocalDateParts(now: Date = new Date()): {
  dateLabel: string
  timeLabel: string
  defaultTitle: string
} {
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, "0")
  const dd = String(now.getDate()).padStart(2, "0")
  const hh = String(now.getHours()).padStart(2, "0")
  const min = String(now.getMinutes()).padStart(2, "0")

  const weekday = now.toLocaleDateString("en-US", { weekday: "long" })
  const monthShort = now.toLocaleDateString("en-US", { month: "short" })

  return {
    dateLabel: `${yyyy}-${mm}-${dd}`,
    timeLabel: `${hh}-${min}`,
    defaultTitle: `${weekday} Service · ${monthShort} ${dd}`,
  }
}

interface SessionState {
  sessionsDir: string
  sessions: SessionSummary[]
  activeSession: SessionSummary | null
  draftSessionName: string
  isDialogOpen: boolean
  dialogMode: SessionDialogMode
  hasInitialized: boolean
  isLoading: boolean
  isSaving: boolean
  lastError: string | null
  lastNotice: string | null

  initOnStartup: () => Promise<void>
  refreshSessions: () => Promise<SessionSummary[]>
  openDialog: (mode?: SessionDialogMode) => void
  closeDialog: () => void
  setDraftSessionName: (name: string) => void
  startNewSession: (name?: string) => void
  saveCurrentSession: (
    name?: string,
    options?: { saveAsNew?: boolean }
  ) => Promise<SessionSummary | null>
  resumeSession: (folderName: string) => Promise<SavedSessionData | null>
  deleteSession: (folderName: string) => Promise<boolean>
}

export const useSessionStore = create<SessionState>((set, get) => ({
  sessionsDir: "",
  sessions: [],
  activeSession: null,
  draftSessionName: formatLocalDateParts().defaultTitle,
  isDialogOpen: false,
  dialogMode: "startup",
  hasInitialized: false,
  isLoading: false,
  isSaving: false,
  lastError: null,
  lastNotice: null,

  initOnStartup: async () => {
    if (get().hasInitialized) return
    set({ hasInitialized: true, isLoading: true, lastError: null })

    try {
      const dir = await invoke<string>("ensure_sessions_dir")
      const list = await invoke<SessionSummary[]>("list_sessions")
      set({
        sessionsDir: dir,
        sessions: list,
        isLoading: false,
        // Always prompt on launch when previous sessions exist so user chooses Resume vs Start New
        isDialogOpen: list.length > 0,
        dialogMode: "startup",
      })
    } catch (e) {
      set({
        isLoading: false,
        lastError: e instanceof Error ? e.message : String(e),
      })
    }
  },

  refreshSessions: async () => {
    set({ isLoading: true, lastError: null })
    try {
      const [dir, list] = await Promise.all([
        invoke<string>("ensure_sessions_dir"),
        invoke<SessionSummary[]>("list_sessions"),
      ])
      set({ sessionsDir: dir, sessions: list, isLoading: false })
      return list
    } catch (e) {
      set({
        isLoading: false,
        lastError: e instanceof Error ? e.message : String(e),
      })
      return get().sessions
    }
  },

  openDialog: (mode = "manage") => {
    set({ isDialogOpen: true, dialogMode: mode, lastError: null })
    void get().refreshSessions()
  },

  closeDialog: () => set({ isDialogOpen: false }),

  setDraftSessionName: (draftSessionName) => set({ draftSessionName }),

  startNewSession: (name) => {
    const cleanName = (name ?? "").trim() || formatLocalDateParts().defaultTitle
    // Clear only session workspace contents (Media Bucket, Pinned Scriptures, Detections)
    useBroadcastStore.setState({
      mediaLibrary: [],
      mediaQueue: [],
      currentMedia: null,
      currentMediaIndex: -1,
    })
    useQueueStore.getState().clearQueue()
    useDetectionStore.getState().clearDetections()

    set({
      activeSession: null,
      draftSessionName: cleanName,
      isDialogOpen: false,
      lastError: null,
    })
  },

  saveCurrentSession: async (name, options) => {
    set({ isSaving: true, lastError: null })
    try {
      const now = Date.now()
      const { dateLabel, timeLabel, defaultTitle } = formatLocalDateParts(new Date(now))
      const active = get().activeSession
      const saveAsNew = options?.saveAsNew ?? false
      const sessionName =
        (name ?? "").trim() ||
        (!saveAsNew && active?.name) ||
        get().draftSessionName.trim() ||
        defaultTitle

      // Capture ONLY the contents of the Media Bucket + Pinned Scriptures + Detections
      const mediaBucketItems = useBroadcastStore.getState().mediaLibrary
      const pinnedScriptures = useQueueStore.getState().items
      const detections = useDetectionStore.getState().detections
      const activeTranslationId = useBibleStore.getState().activeTranslationId
      const worldState = useWorldStore.getState()

      const mediaPayload: SessionMediaRecord[] = mediaBucketItems.map((m) => ({
        id: m.id,
        type: m.type,
        path: m.path,
        name: m.name,
        createdAt: m.createdAt,
        playbackMode: m.playbackMode,
        isMuted: m.isMuted,
      }))

      const saved = await invoke<SessionSummary>("save_session", {
        payload: {
          id: saveAsNew ? null : active?.id ?? null,
          name: sessionName,
          dateLabel: saveAsNew ? dateLabel : active?.dateLabel ?? dateLabel,
          timeLabel,
          existingFolderName: saveAsNew ? null : active?.folderName ?? null,
          createdAt: saveAsNew ? now : active?.createdAt ?? now,
          updatedAt: now,
          activeTranslationId,
          worldModeEnabled: worldState.enabled,
          worldPackId: worldState.enabled ? worldState.activePackId : null,
          worldLanguage: worldState.enabled ? worldState.language : null,
          worldCountry: worldState.enabled ? worldState.country : null,
          mediaItems: mediaPayload,
          pinnedScriptures,
          detections,
        },
      })

      // Reload canonical session paths so Media Bucket points to copied Desktop folder files
      try {
        const canonical = await invoke<SavedSessionData>("load_session", {
          folderName: saved.folderName,
        })
        const updatedLibrary: MediaItem[] = canonical.mediaItems.map((m) => ({
          id: m.id,
          type: m.type,
          path: m.path,
          name: m.name,
          createdAt: m.createdAt,
          playbackMode: m.playbackMode,
          isMuted: m.isMuted,
        }))
        useBroadcastStore.setState({ mediaLibrary: updatedLibrary })
      } catch {
        // Non-fatal: keep existing in-memory media items
      }

      const list = await invoke<SessionSummary[]>("list_sessions")
      set({
        activeSession: saved,
        draftSessionName: saved.name,
        sessions: list,
        isSaving: false,
      })
      return saved
    } catch (e) {
      set({
        isSaving: false,
        lastError: e instanceof Error ? e.message : String(e),
      })
      return null
    }
  },

  resumeSession: async (folderName) => {
    set({ isLoading: true, lastError: null })
    try {
      const data = await invoke<SavedSessionData>("load_session", { folderName })

      const restoredMedia: MediaItem[] = (data.mediaItems ?? []).map((m) => ({
        id: m.id,
        type: m.type,
        path: m.path,
        name: m.name,
        createdAt: m.createdAt,
        playbackMode: m.playbackMode,
        isMuted: m.isMuted,
      }))

      // Populate Media Bucket, Pinned Scriptures, and Detections
      useBroadcastStore.setState({
        mediaLibrary: restoredMedia,
        mediaQueue: [],
        currentMedia: null,
        currentMediaIndex: -1,
      })

      useQueueStore.setState({
        items: Array.isArray(data.pinnedScriptures) ? data.pinnedScriptures : [],
        activeIndex: null,
        highlightedId: null,
      })

      useDetectionStore
        .getState()
        .setDetections(Array.isArray(data.detections) ? data.detections : [])

      let fallbackNotice: string | null = null
      const worldStore = useWorldStore.getState()
      const savedPackId = data.worldPackId ?? null

      if (data.worldModeEnabled && savedPackId) {
        const hasInstalledPack = worldStore.installedPacks.some((p) => p.id === savedPackId)
        if (hasInstalledPack) {
          const dto = await invoke<{
            enabled: boolean
            language: string | null
            country: string | null
            activePackId: string | null
            activeSyntheticId: number | null
            installedPacks: typeof worldStore.installedPacks
            catalogUrl: string
            packsDir: string
          }>("world_set_mode", {
            enabled: true,
            language: data.worldLanguage ?? null,
            country: data.worldCountry ?? null,
            activePackId: savedPackId,
          }).catch(() => null)
          if (dto) {
            useWorldStore.getState().syncFromDto(dto)
            await useWorldStore.getState().refreshBibleViewsFromBackend().catch(() => {})
          }
        } else {
          // Saved World Pack is not installed on this device -> fall back cleanly to Default Lifestone
          const dto = await invoke<{
            enabled: boolean
            language: string | null
            country: string | null
            activePackId: string | null
            activeSyntheticId: number | null
            installedPacks: typeof worldStore.installedPacks
            catalogUrl: string
            packsDir: string
          }>("world_set_mode", {
            enabled: false,
            language: worldStore.language,
            country: worldStore.country,
            activePackId: worldStore.activePackId,
          }).catch(() => null)
          if (dto) {
            useWorldStore.getState().syncFromDto(dto)
          } else {
            useWorldStore.setState({ enabled: false })
          }
          await useWorldStore.getState().refreshBibleViewsFromBackend().catch(() => {})
          fallbackNotice = `Saved World Mode pack "${savedPackId}" is not installed on this device. Resumed in Default Lifestone.`
        }
      } else {
        if (worldStore.enabled) {
          const dto = await invoke<{
            enabled: boolean
            language: string | null
            country: string | null
            activePackId: string | null
            activeSyntheticId: number | null
            installedPacks: typeof worldStore.installedPacks
            catalogUrl: string
            packsDir: string
          }>("world_set_mode", {
            enabled: false,
            language: worldStore.language,
            country: worldStore.country,
            activePackId: worldStore.activePackId,
          }).catch(() => null)
          if (dto) {
            useWorldStore.getState().syncFromDto(dto)
          } else {
            useWorldStore.setState({ enabled: false })
          }
          await useWorldStore.getState().refreshBibleViewsFromBackend().catch(() => {})
        }

        const availableTranslations = useBibleStore.getState().translations
        if (availableTranslations.length > 0) {
          const requestedId =
            typeof data.activeTranslationId === "number" ? data.activeTranslationId : null
          const matched =
            requestedId !== null && availableTranslations.some((t) => t.id === requestedId)
          const resolvedId = matched
            ? requestedId
            : (availableTranslations.find((t) => t.abbreviation.toUpperCase() === "KJV")?.id ??
              availableTranslations[0].id)
          useBibleStore.getState().setActiveTranslation(resolvedId)
          void invoke("set_active_translation", { translationId: resolvedId }).catch(() => {})
        }
      }

      const summary: SessionSummary = {
        id: data.id,
        name: data.name,
        dateLabel: data.dateLabel,
        folderName: data.folderName,
        folderPath: data.folderPath,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        mediaCount: restoredMedia.length,
        pinnedCount: data.pinnedScriptures?.length ?? 0,
        detectionsCount: data.detections?.length ?? 0,
        activeTranslationId: data.activeTranslationId,
        worldModeEnabled: data.worldModeEnabled,
        worldPackId: data.worldPackId,
        worldLanguage: data.worldLanguage,
        worldCountry: data.worldCountry,
      }

      set({
        activeSession: summary,
        draftSessionName: data.name,
        isLoading: false,
        isDialogOpen: false,
        lastNotice: fallbackNotice,
      })
      return data
    } catch (e) {
      set({
        isLoading: false,
        lastError: e instanceof Error ? e.message : String(e),
      })
      return null
    }
  },

  deleteSession: async (folderName) => {
    try {
      await invoke("delete_session", { folderName })
      const list = await invoke<SessionSummary[]>("list_sessions")
      const current = get().activeSession
      set({
        sessions: list,
        activeSession: current?.folderName === folderName ? null : current,
      })
      return true
    } catch (e) {
      set({ lastError: e instanceof Error ? e.message : String(e) })
      return false
    }
  },
}))
