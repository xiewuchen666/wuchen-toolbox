import { isTauri } from '@tauri-apps/api/core'
import { relaunch } from '@tauri-apps/plugin-process'
import { check, type Update } from '@tauri-apps/plugin-updater'
import { useRef, useState } from 'react'

type UpdateStatus =
  | { phase: 'idle' | 'checking' | 'current' | 'restarting' | 'restart-required' }
  | { phase: 'available'; version: string; notes?: string; installFailed?: boolean }
  | { phase: 'downloading'; percent?: number }
  | { phase: 'installing' | 'check-failed' }

export function useAppUpdate() {
  const [status, setStatus] = useState<UpdateStatus>({ phase: 'idle' })
  const pending = useRef<Update | null>(null)
  const busy = useRef(false)

  async function checkForUpdate() {
    if (!isTauri() || busy.current) return
    busy.current = true
    setStatus({ phase: 'checking' })
    try {
      await pending.current?.close().catch(() => undefined)
      pending.current = null
      const update = await check({ timeout: 20_000 })
      pending.current = update
      setStatus(update
        ? { phase: 'available', version: update.version, notes: update.body }
        : { phase: 'current' })
    } catch (error) {
      console.error('Update check failed', error)
      setStatus({ phase: 'check-failed' })
    } finally {
      busy.current = false
    }
  }

  async function restartApp() {
    setStatus({ phase: 'restarting' })
    try {
      await relaunch()
    } catch (error) {
      console.error('App restart failed', error)
    }
    setStatus({ phase: 'restart-required' })
  }

  async function installUpdate() {
    const update = pending.current
    if (!update || busy.current) return
    busy.current = true
    setStatus({ phase: 'downloading' })
    let total: number | undefined
    let downloaded = 0
    let percent: number | undefined
    try {
      await update.downloadAndInstall((progress) => {
        if (progress.event === 'Started') total = progress.data.contentLength
        if (progress.event === 'Progress' && total) {
          downloaded += progress.data.chunkLength
          const next = Math.min(100, Math.floor(downloaded / total * 100))
          if (next !== percent) {
            percent = next
            setStatus({ phase: 'downloading', percent })
          }
        }
        if (progress.event === 'Finished') setStatus({ phase: 'installing' })
      }, { timeout: 300_000 })
    } catch (error) {
      console.error('Update installation failed', error)
      setStatus({ phase: 'available', version: update.version, notes: update.body, installFailed: true })
      busy.current = false
      return
    }
    pending.current = null
    await update.close().catch(() => undefined)
    await restartApp()
    busy.current = false
  }

  return { status, checkForUpdate, installUpdate, restartApp, desktop: isTauri() }
}
