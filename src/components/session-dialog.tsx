import { useEffect, useState } from "react"
import { toast } from "sonner"
import {
  FolderArchiveIcon,
  FolderPlusIcon,
  SaveIcon,
  PlayIcon,
  Trash2Icon,
  CalendarIcon,
  ImageIcon,
  BookmarkIcon,
  SparklesIcon,
  FolderOpenIcon,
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
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  useBroadcastStore,
  useDetectionStore,
  useQueueStore,
  useSessionStore,
} from "@/stores"
import { formatLocalDateParts } from "@/stores/session-store"

function formatSavedTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  } catch {
    return ""
  }
}

export function SessionDialog() {
  const isDialogOpen = useSessionStore((s) => s.isDialogOpen)
  const dialogMode = useSessionStore((s) => s.dialogMode)
  const sessionsDir = useSessionStore((s) => s.sessionsDir)
  const sessions = useSessionStore((s) => s.sessions)
  const activeSession = useSessionStore((s) => s.activeSession)
  const draftSessionName = useSessionStore((s) => s.draftSessionName)
  const isLoading = useSessionStore((s) => s.isLoading)
  const isSaving = useSessionStore((s) => s.isSaving)
  const lastError = useSessionStore((s) => s.lastError)

  const mediaCount = useBroadcastStore((s) => s.mediaLibrary.length)
  const pinnedCount = useQueueStore((s) => s.items.length)
  const detectionsCount = useDetectionStore((s) => s.detections.length)

  const [sessionTitleInput, setSessionTitleInput] = useState(draftSessionName)
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<string | null>(null)

  useEffect(() => {
    void useSessionStore.getState().initOnStartup()
  }, [])

  useEffect(() => {
    if (isDialogOpen) {
      setSessionTitleInput(
        activeSession?.name || draftSessionName || formatLocalDateParts().defaultTitle
      )
      setConfirmDeleteFolder(null)
    }
  }, [isDialogOpen, activeSession, draftSessionName])

  const hasCurrentWork = mediaCount > 0 || pinnedCount > 0 || detectionsCount > 0

  const handleSave = async (saveAsNew = false) => {
    const saved = await useSessionStore
      .getState()
      .saveCurrentSession(sessionTitleInput, { saveAsNew })
    if (saved) {
      toast.success(`Session saved to Desktop`, {
        description: `${saved.folderName} (${saved.mediaCount} media, ${saved.pinnedCount} pinned, ${saved.detectionsCount} detections)`,
      })
    } else {
      toast.error("Could not save session", {
        description: useSessionStore.getState().lastError ?? "Please try again.",
      })
    }
  }

  const handleResume = async (folderName: string) => {
    const data = await useSessionStore.getState().resumeSession(folderName)
    if (data) {
      const notice = useSessionStore.getState().lastNotice
      if (notice) {
        toast.warning("Resumed with Translation Fallback", {
          description: notice,
        })
      } else {
        toast.success(`Resumed "${data.name}"`, {
          description: `Restored ${data.mediaItems.length} media item(s), ${data.pinnedScriptures.length} pinned scripture(s), and ${data.detections.length} detection(s).`,
        })
      }
    } else {
      toast.error("Could not load session", {
        description: useSessionStore.getState().lastError ?? "Session folder may be missing.",
      })
    }
  }

  const handleStartNew = () => {
    const freshTitle = formatLocalDateParts().defaultTitle
    useSessionStore.getState().startNewSession(
      dialogMode === "startup" ? sessionTitleInput || freshTitle : freshTitle
    )
    toast.info("Started a fresh service session", {
      description: "Media Bucket, Pinned Scriptures, and Detections are ready for your service.",
    })
  }

  const handleDelete = async (folderName: string) => {
    if (confirmDeleteFolder !== folderName) {
      setConfirmDeleteFolder(folderName)
      return
    }
    const ok = await useSessionStore.getState().deleteSession(folderName)
    setConfirmDeleteFolder(null)
    if (ok) {
      toast.info("Deleted saved session folder")
    }
  }

  return (
    <Dialog
      open={isDialogOpen}
      onOpenChange={(open) => {
        if (!open) useSessionStore.getState().closeDialog()
      }}
    >
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <FolderArchiveIcon className="size-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-base font-semibold">
                {dialogMode === "startup"
                  ? "Resume a Previous Service or Start New"
                  : "Service Sessions & Desktop Backup"}
              </DialogTitle>
              <DialogDescription className="truncate text-xs text-muted-foreground">
                Saved in{" "}
                <span className="font-mono text-[0.7rem] text-foreground/80">
                  {sessionsDir || "Desktop/Lifestone Sessions"}
                </span>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {/* Current Session Save / Start New Card */}
          <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-foreground">
                  {dialogMode === "startup"
                    ? "New Service Session"
                    : activeSession
                    ? `Active: ${activeSession.name}`
                    : "Current Unsaved Session"}
                </span>
                {activeSession && dialogMode !== "startup" && (
                  <Badge variant="outline" className="font-mono text-[0.65rem]">
                    {activeSession.dateLabel}
                  </Badge>
                )}
              </div>

              {dialogMode !== "startup" && (
                <div className="flex items-center gap-2 text-[0.7rem] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <ImageIcon className="size-3 text-cyan-400" />
                    {mediaCount} Media
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <BookmarkIcon className="size-3 text-amber-400" />
                    {pinnedCount} Pinned
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <SparklesIcon className="size-3 text-emerald-400" />
                    {detectionsCount} Detections
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={sessionTitleInput}
                onChange={(e) => setSessionTitleInput(e.target.value)}
                placeholder="e.g. Sunday Morning Service"
                className="h-8 text-xs"
              />

              {dialogMode === "startup" ? (
                <Button
                  size="sm"
                  onClick={handleStartNew}
                  className="h-8 shrink-0 gap-1.5 text-xs"
                >
                  <FolderPlusIcon className="size-3.5" />
                  Start New Session
                </Button>
              ) : (
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    size="sm"
                    onClick={() => void handleSave(false)}
                    disabled={isSaving}
                    className="h-8 gap-1.5 text-xs"
                  >
                    {isSaving ? (
                      <Loader2Icon className="size-3.5 animate-spin" />
                    ) : (
                      <SaveIcon className="size-3.5" />
                    )}
                    {activeSession ? "Update Saved" : "Save Session"}
                  </Button>
                  {activeSession && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleSave(true)}
                      disabled={isSaving}
                      className="h-8 text-xs"
                      title="Save a new dated folder copy on Desktop"
                    >
                      Save New Copy
                    </Button>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[0.7rem] text-muted-foreground">
              <span>
                Copies only your <strong>Media Bucket</strong> files plus{" "}
                <strong>Pinned Scriptures</strong> &amp; <strong>Detections</strong> into a dated
                folder on your Desktop.
              </span>
              {dialogMode !== "startup" && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleStartNew}
                  className="h-6 shrink-0 gap-1 px-2 text-[0.7rem] text-muted-foreground hover:text-foreground"
                  title={
                    hasCurrentWork
                      ? "Clear current workspace and start a brand-new session"
                      : "Start a new session"
                  }
                >
                  <FolderPlusIcon className="size-3" />
                  New Blank
                </Button>
              )}
            </div>
          </div>

          {lastError && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {lastError}
            </div>
          )}

          {/* Dated Trail of Saved Sessions */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <FolderOpenIcon className="size-3.5" />
                <span>Saved Sessions Trail ({sessions.length})</span>
              </div>
              {isLoading && <Loader2Icon className="size-3.5 animate-spin text-muted-foreground" />}
            </div>

            {sessions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border/70 p-6 text-center text-xs text-muted-foreground">
                No saved sessions yet. Add files to your Media Bucket, pin scriptures, or detect
                verses during service, then click <strong>Save Session</strong> to archive it to
                your Desktop.
              </div>
            ) : (
              <ScrollArea className="h-60 rounded-lg border border-border/70 bg-muted/10 p-2">
                <div className="space-y-2">
                  {sessions.map((s) => {
                    const isCurrent = activeSession?.folderName === s.folderName
                    return (
                      <div
                        key={s.folderName}
                        className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 transition-colors ${
                          isCurrent
                            ? "border-amber-500/40 bg-amber-500/5"
                            : "border-border/60 bg-card/60 hover:border-border"
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-semibold text-foreground">
                              {s.name}
                            </span>
                            {isCurrent && (
                              <Badge
                                variant="secondary"
                                className="h-4 px-1.5 text-[0.6rem] text-amber-400"
                              >
                                Active
                              </Badge>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[0.68rem] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <CalendarIcon className="size-2.5" />
                              {formatSavedTime(s.updatedAt)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <ImageIcon className="size-2.5 text-cyan-400" />
                              {s.mediaCount} media
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <BookmarkIcon className="size-2.5 text-amber-400" />
                              {s.pinnedCount} pinned
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <SparklesIcon className="size-2.5 text-emerald-400" />
                              {s.detectionsCount} detections
                            </span>
                          </div>
                          <div className="truncate font-mono text-[0.62rem] text-muted-foreground/75">
                            {s.folderName}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            size="sm"
                            variant={isCurrent ? "outline" : "default"}
                            className="h-7 gap-1 px-2.5 text-xs"
                            disabled={isLoading}
                            onClick={() => void handleResume(s.folderName)}
                          >
                            <PlayIcon className="size-3" />
                            Resume
                          </Button>
                          <Button
                            size="icon-xs"
                            variant={
                              confirmDeleteFolder === s.folderName ? "destructive" : "ghost"
                            }
                            className="h-7 w-7"
                            title={
                              confirmDeleteFolder === s.folderName
                                ? "Click again to confirm delete"
                                : "Delete saved session folder"
                            }
                            onClick={() => void handleDelete(s.folderName)}
                          >
                            <Trash2Icon className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </ScrollArea>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
