import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}))

import { invoke } from "@tauri-apps/api/core"
import { useSessionStore, type SavedSessionData, type SessionSummary } from "./session-store"
import { useBroadcastStore } from "./broadcast-store"
import { useQueueStore } from "./queue-store"
import { useDetectionStore } from "./detection-store"

const mockedInvoke = vi.mocked(invoke)

describe("session-store", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useSessionStore.setState({
      sessionsDir: "",
      sessions: [],
      activeSession: null,
      draftSessionName: "Sunday Service",
      isDialogOpen: false,
      dialogMode: "startup",
      hasInitialized: false,
      isLoading: false,
      isSaving: false,
      lastError: null,
    })
    useBroadcastStore.setState({
      mediaLibrary: [],
      mediaQueue: [],
      currentMedia: null,
      currentMediaIndex: -1,
    })
    useQueueStore.getState().clearQueue()
    useDetectionStore.getState().clearDetections()
  })

  it("opens startup chooser when saved sessions exist on Desktop", async () => {
    const mockSummary: SessionSummary = {
      id: "s1",
      name: "Sunday Morning",
      dateLabel: "2026-11-21",
      folderName: "2026-11-21_09-00_Sunday-Morning",
      folderPath: "C:\\Users\\User\\Desktop\\Lifestone Sessions\\2026-11-21_09-00_Sunday-Morning",
      createdAt: 1000,
      updatedAt: 2000,
      mediaCount: 2,
      pinnedCount: 3,
      detectionsCount: 4,
    }
    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "ensure_sessions_dir") return "C:\\Users\\User\\Desktop\\Lifestone Sessions"
      if (cmd === "list_sessions") return [mockSummary]
      return null
    })

    await useSessionStore.getState().initOnStartup()

    const state = useSessionStore.getState()
    expect(state.sessionsDir).toContain("Lifestone Sessions")
    expect(state.sessions).toHaveLength(1)
    expect(state.isDialogOpen).toBe(true)
    expect(state.dialogMode).toBe("startup")
  })

  it("saves ONLY Media Bucket items along with pinned scriptures and detections", async () => {
    useBroadcastStore.setState({
      mediaLibrary: [
        {
          id: "m1",
          type: "image",
          path: "C:\\Photos\\slide1.png",
          name: "slide1.png",
          createdAt: 100,
        },
      ],
    })
    useQueueStore.getState().addItem({
      id: "q1",
      verse: {
        id: 1,
        translation_id: 1,
        book_number: 43,
        book_name: "John",
        chapter: 3,
        verse: 16,
        text: "For God so loved the world...",
      },
      reference: "John 3:16",
      added_at: 200,
      source: "manual",
    })
    useDetectionStore.getState().addDetection({
      verse_ref: "Psalm 23:1",
      book_number: 19,
      book_name: "Psalms",
      chapter: 23,
      verse: 1,
      confidence: 0.96,
      source: "direct",
      matched_text: "Psalm 23:1",
    })

    const savedSummary: SessionSummary = {
      id: "sess-saved",
      name: "Midweek Prayer",
      dateLabel: "2026-11-21",
      folderName: "2026-11-21_18-00_Midweek-Prayer",
      folderPath: "C:\\Users\\User\\Desktop\\Lifestone Sessions\\2026-11-21_18-00_Midweek-Prayer",
      createdAt: 300,
      updatedAt: 300,
      mediaCount: 1,
      pinnedCount: 1,
      detectionsCount: 1,
    }

    const canonicalLoaded: SavedSessionData = {
      ...savedSummary,
      mediaItems: [
        {
          id: "m1",
          type: "image",
          path: "C:\\Users\\User\\Desktop\\Lifestone Sessions\\2026-11-21_18-00_Midweek-Prayer\\media\\slide1.png",
          name: "slide1.png",
          createdAt: 100,
          relativeMediaFile: "slide1.png",
        },
      ],
      pinnedScriptures: useQueueStore.getState().items,
      detections: useDetectionStore.getState().detections,
    }

    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "save_session") return savedSummary
      if (cmd === "load_session") return canonicalLoaded
      if (cmd === "list_sessions") return [savedSummary]
      return null
    })

    const result = await useSessionStore.getState().saveCurrentSession("Midweek Prayer")
    expect(result?.folderName).toBe("2026-11-21_18-00_Midweek-Prayer")
    expect(mockedInvoke).toHaveBeenCalledWith(
      "save_session",
      expect.objectContaining({
        payload: expect.objectContaining({
          name: "Midweek Prayer",
          mediaItems: [expect.objectContaining({ id: "m1", name: "slide1.png" })],
          pinnedScriptures: [expect.objectContaining({ id: "q1", reference: "John 3:16" })],
          detections: [expect.objectContaining({ verse_ref: "Psalm 23:1" })],
        }),
      })
    )
    expect(useBroadcastStore.getState().mediaLibrary[0].path).toContain("Lifestone Sessions")
  })

  it("resumes a session and populates Media Bucket, pinned scriptures, and detections", async () => {
    const loaded: SavedSessionData = {
      id: "s-resume",
      name: "Youth Vigil",
      dateLabel: "2026-11-20",
      folderName: "2026-11-20_22-00_Youth-Vigil",
      folderPath: "C:\\Users\\User\\Desktop\\Lifestone Sessions\\2026-11-20_22-00_Youth-Vigil",
      createdAt: 1000,
      updatedAt: 2000,
      mediaItems: [
        {
          id: "vid-1",
          type: "video",
          path: "C:\\Users\\User\\Desktop\\Lifestone Sessions\\2026-11-20_22-00_Youth-Vigil\\media\\intro.mp4",
          name: "intro.mp4",
          createdAt: 1000,
        },
      ],
      pinnedScriptures: [
        {
          id: "q-resumed",
          verse: {
            id: 2,
            translation_id: 11,
            book_number: 1,
            book_name: "Génesis",
            chapter: 1,
            verse: 1,
            text: "En el principio creó Dios los cielos y la tierra.",
          },
          reference: "Génesis 1:1",
          added_at: 1100,
          source: "manual",
        },
      ],
      detections: [
        {
          verse_ref: "Juan 3:16",
          book_number: 43,
          book_name: "Juan",
          chapter: 3,
          verse: 16,
          confidence: 0.99,
          source: "direct",
          matched_text: "Juan 3:16",
        },
      ],
    }

    mockedInvoke.mockResolvedValueOnce(loaded)

    await useSessionStore.getState().resumeSession("2026-11-20_22-00_Youth-Vigil")

    expect(useBroadcastStore.getState().mediaLibrary).toHaveLength(1)
    expect(useBroadcastStore.getState().mediaLibrary[0].name).toBe("intro.mp4")
    expect(useQueueStore.getState().items).toHaveLength(1)
    expect(useQueueStore.getState().items[0].reference).toBe("Génesis 1:1")
    expect(useDetectionStore.getState().detections).toHaveLength(1)
    expect(useDetectionStore.getState().detections[0].verse_ref).toBe("Juan 3:16")
    expect(useSessionStore.getState().activeSession?.folderName).toBe(
      "2026-11-20_22-00_Youth-Vigil"
    )
    expect(useSessionStore.getState().isDialogOpen).toBe(false)
  })

  it("falls back gracefully to KJV when resuming a session saved with a removed translation", async () => {
    const { useBibleStore } = await import("./bible-store")
    useBibleStore.setState({
      translations: [
        { id: 1, abbreviation: "KJV", title: "King James Version", language: "en", license: "Public Domain" },
        { id: 11, abbreviation: "NTBT", title: "Nueva Traducción BibliaTodo", language: "es", license: "BibliaTodo" },
      ],
      activeTranslationId: 11,
    })

    const loaded: SavedSessionData = {
      id: "s-old-niv",
      name: "Old NIV Service",
      dateLabel: "2026-11-10",
      folderName: "2026-11-10_09-00_Old-NIV-Service",
      folderPath: "C:\\Users\\User\\Desktop\\Lifestone Sessions\\2026-11-10_09-00_Old-NIV-Service",
      createdAt: 1000,
      updatedAt: 2000,
      activeTranslationId: 2, // NIV (excluded in public build)
      mediaItems: [],
      pinnedScriptures: [],
      detections: [],
    }

    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "load_session") return loaded
      if (cmd === "set_active_translation") return 1
      return null
    })

    await useSessionStore.getState().resumeSession("2026-11-10_09-00_Old-NIV-Service")

    expect(useBibleStore.getState().activeTranslationId).toBe(1)
    expect(mockedInvoke).toHaveBeenCalledWith("set_active_translation", { translationId: 1 })
  })

  it("startNewSession clears Media Bucket, pinned scriptures, and detections", () => {
    useBroadcastStore.setState({
      mediaLibrary: [
        { id: "m1", type: "image", path: "x.png", name: "x.png", createdAt: 1 },
      ],
    })
    useQueueStore.getState().addItem({
      id: "q1",
      verse: {
        id: 1,
        translation_id: 1,
        book_number: 1,
        book_name: "Genesis",
        chapter: 1,
        verse: 1,
        text: "In the beginning...",
      },
      reference: "Genesis 1:1",
      added_at: 1,
      source: "manual",
    })
    useDetectionStore.getState().addDetection({
      verse_ref: "John 1:1",
      book_number: 43,
      book_name: "John",
      chapter: 1,
      verse: 1,
      confidence: 0.95,
      source: "direct",
      matched_text: "John 1:1",
    })

    useSessionStore.getState().startNewSession("Fresh Service")

    expect(useBroadcastStore.getState().mediaLibrary).toHaveLength(0)
    expect(useQueueStore.getState().items).toHaveLength(0)
    expect(useDetectionStore.getState().detections).toHaveLength(0)
    expect(useSessionStore.getState().activeSession).toBeNull()
    expect(useSessionStore.getState().draftSessionName).toBe("Fresh Service")
  })

  it("saves World Mode session metadata and falls back to Default Lifestone when saved pack is missing", async () => {
    const { useBibleStore } = await import("./bible-store")
    const { useWorldStore } = await import("./world-store")

    useWorldStore.setState({
      enabled: true,
      language: "yo",
      country: "NG",
      activePackId: "yor-open",
      activeSyntheticId: 1045000,
      installedPacks: [],
    })
    useBibleStore.setState({
      translations: [
        { id: 1, abbreviation: "KJV", title: "King James Version", language: "en", license: "Public Domain" },
      ],
      activeTranslationId: 1045000,
    })

    let capturedPayload: Record<string, unknown> | null = null
    mockedInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === "save_session") {
        capturedPayload = (args as { payload: Record<string, unknown> }).payload
        return {
          id: "w-1",
          name: "Lagos Sunday Service",
          dateLabel: "2026-11-23",
          folderName: "2026-11-23_09-00_Lagos-Sunday-Service",
          folderPath: "C:\\Sessions\\Lagos",
          createdAt: 1000,
          updatedAt: 2000,
          mediaCount: 0,
          pinnedCount: 0,
          detectionsCount: 0,
          activeTranslationId: 1045000,
          worldModeEnabled: true,
          worldPackId: "yor-open",
          worldLanguage: "yo",
          worldCountry: "NG",
        }
      }
      if (cmd === "list_sessions") return []
      return null
    })

    const saved = await useSessionStore.getState().saveCurrentSession("Lagos Sunday Service")
    expect(saved?.worldModeEnabled).toBe(true)
    expect(saved?.worldPackId).toBe("yor-open")
    expect(capturedPayload?.worldModeEnabled).toBe(true)
    expect(capturedPayload?.worldPackId).toBe("yor-open")

    // Resume on a device where "yor-open" pack was removed -> graceful fallback to Default Lifestone
    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "load_session") {
        return {
          id: "w-1",
          name: "Lagos Sunday Service",
          dateLabel: "2026-11-23",
          folderName: "2026-11-23_09-00_Lagos-Sunday-Service",
          folderPath: "C:\\Sessions\\Lagos",
          createdAt: 1000,
          updatedAt: 2000,
          activeTranslationId: 1045000,
          worldModeEnabled: true,
          worldPackId: "yor-open",
          worldLanguage: "yo",
          worldCountry: "NG",
          mediaItems: [],
          pinnedScriptures: [],
          detections: [],
        }
      }
      if (cmd === "world_set_mode") {
        return {
          enabled: false,
          language: "yo",
          country: "NG",
          activePackId: "yor-open",
          activeSyntheticId: null,
          installedPacks: [],
          catalogUrl: "",
          packsDir: "",
        }
      }
      if (cmd === "list_translations") {
        return [
          { id: 1, abbreviation: "KJV", title: "King James Version", language: "en", license: "Public Domain" },
        ]
      }
      if (cmd === "get_active_translation") return 1
      return null
    })

    const resumed = await useSessionStore.getState().resumeSession("2026-11-23_09-00_Lagos-Sunday-Service")
    expect(resumed).not.toBeNull()
    expect(useWorldStore.getState().enabled).toBe(false)
    expect(useBibleStore.getState().activeTranslationId).toBe(1)
    expect(useSessionStore.getState().lastNotice).toContain("yor-open")
  })
})
