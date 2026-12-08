/**
 * use-hdmi-monitor.ts
 *
 * Polls Tauri's availableMonitors() AND Win32 physical display diagnostics to detect
 * when a new display (e.g. a projector or TV via HDMI) is connected in either
 * Extended mode OR Windows Duplicate (Mirror) mode while the app is open.
 */

import { useState, useEffect, useRef, useCallback } from "react"
import { invoke } from "@tauri-apps/api/core"
import { availableMonitors, type Monitor } from "@tauri-apps/api/window"

interface HdmiDisplayDiagnosticsDto {
  logicalMonitorCount: number
  physicalDisplayCount: number
  isDuplicateMode: boolean
}

export interface HdmiMonitorState {
  monitors: Monitor[]
  prevMonitorCount: number
  physicalDisplayCount: number
  isDuplicateMode: boolean
  hdmiDetected: boolean
  projectorMonitor: { monitor: Monitor; index: number } | null
  dismissHdmi: () => void
  refresh: () => Promise<void>
  switchToExtendMode: () => Promise<void>
}

const POLL_INTERVAL_MS = 2500

export function useHdmiMonitor(): HdmiMonitorState {
  const [monitors, setMonitors] = useState<Monitor[]>([])
  const [prevMonitorCount, setPrevMonitorCount] = useState(0)
  const [physicalDisplayCount, setPhysicalDisplayCount] = useState(1)
  const [isDuplicateMode, setIsDuplicateMode] = useState(false)
  const [hdmiDetected, setHdmiDetected] = useState(false)

  const lastCountRef = useRef(0)
  const lastPhysicalRef = useRef(1)
  const lastDuplicateRef = useRef(false)
  const initialLoadRef = useRef(true)

  const fetchMonitors = useCallback(async (): Promise<Monitor[]> => {
    try {
      return await availableMonitors()
    } catch {
      return []
    }
  }, [])

  const fetchDiagnostics = useCallback(
    async (fallbackCount: number): Promise<HdmiDisplayDiagnosticsDto> => {
      try {
        return await invoke<HdmiDisplayDiagnosticsDto>("get_hdmi_display_diagnostics")
      } catch {
        return {
          logicalMonitorCount: fallbackCount,
          physicalDisplayCount: fallbackCount,
          isDuplicateMode: false,
        }
      }
    },
    []
  )

  const refresh = useCallback(async () => {
    const result = await fetchMonitors()
    const diag = await fetchDiagnostics(result.length)
    const prevLogical = lastCountRef.current
    const prevPhysical = lastPhysicalRef.current
    const prevDup = lastDuplicateRef.current

    if (!initialLoadRef.current) {
      // Trigger HDMI prompt when a new extended display OR a new duplicate/mirrored HDMI display appears
      if (
        result.length > prevLogical ||
        diag.physicalDisplayCount > prevPhysical ||
        (diag.isDuplicateMode && !prevDup)
      ) {
        setHdmiDetected(true)
      }
    } else if (result.length > 1 || diag.isDuplicateMode) {
      // External display already plugged in on launch (Extended or Duplicate)
      setHdmiDetected(true)
    }

    if (result.length !== prevLogical) {
      setPrevMonitorCount(prevLogical)
      lastCountRef.current = result.length
    }
    lastPhysicalRef.current = diag.physicalDisplayCount
    lastDuplicateRef.current = diag.isDuplicateMode

    setMonitors(result)
    setPhysicalDisplayCount(diag.physicalDisplayCount)
    setIsDuplicateMode(diag.isDuplicateMode)
    initialLoadRef.current = false
  }, [fetchMonitors, fetchDiagnostics])

  const switchToExtendMode = useCallback(async () => {
    try {
      await invoke("set_windows_display_extend_mode")
      // Give Windows DisplaySwitch ~1.6s to split the displays, then re-poll twice
      setTimeout(() => {
        void refresh()
      }, 1400)
      setTimeout(() => {
        void refresh()
      }, 2800)
    } catch (err) {
      console.warn("[useHdmiMonitor] Failed switching Windows to Extend mode:", err)
    }
  }, [refresh])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const id = setInterval(() => {
      void refresh()
    }, POLL_INTERVAL_MS)
    return () => clearInterval(id)
  }, [refresh])

  const dismissHdmi = useCallback(() => setHdmiDetected(false), [])

  const projectorMonitor = (() => {
    if (monitors.length < 2) return null
    const idx = monitors.length - 1
    return { monitor: monitors[idx], index: idx }
  })()

  return {
    monitors,
    prevMonitorCount,
    physicalDisplayCount,
    isDuplicateMode,
    hdmiDetected,
    projectorMonitor,
    dismissHdmi,
    refresh,
    switchToExtendMode,
  }
}
