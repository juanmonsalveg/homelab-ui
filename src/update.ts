// A new version of the app, waiting for the shell's Reload (README.md §8). The app registers its
// service worker through registerHomelabSW, passing vite-plugin-pwa's registerSW, which only exists
// in the app's own build.
import { useSyncExternalStore } from 'react'

/** How often an open app looks for a new version, besides when it returns to the foreground. */
export const updateCheckMs = 60 * 60 * 1000

/** The part of vite-plugin-pwa's `registerSW` (from `virtual:pwa-register`) this uses. */
export type RegisterSW = (options: {
  immediate?: boolean
  onNeedRefresh?: () => void
  onRegisteredSW?: (
    swScriptUrl: string,
    registration: ServiceWorkerRegistration | undefined,
  ) => void
}) => (reloadPage?: boolean) => Promise<void>

export interface AppUpdate {
  /** True once a new version is installed and waiting. */
  ready: () => boolean
  subscribe: (listener: () => void) => () => void
  /** Lets the new version take over, and reloads the page into it. */
  reload: () => Promise<void>
}

/** The browser APIs it uses, injectable for tests. */
export interface UpdateEnv {
  /** Where to listen for the page coming back to the foreground. */
  document: Pick<Document, 'addEventListener' | 'visibilityState'>
}

/**
 * Registers the app's service worker and keeps "a new version is waiting" for the shell
 * (HomelabShell's `update`). An open app looks for one hourly and when it returns to the foreground,
 * since an installed one can stay open for days.
 */
export function registerHomelabSW(
  registerSW: RegisterSW,
  env: UpdateEnv = { document },
): AppUpdate {
  let ready = false
  const listeners = new Set<() => void>()

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh: () => {
      if (ready) return
      ready = true
      for (const listener of listeners) listener()
    },
    onRegisteredSW: (_, registration) => {
      if (!registration) return
      // Offline, or with the login expired (sw.js is behind Authelia too), the check fails. The
      // next one tries again.
      const check = () => {
        registration.update().catch(() => {})
      }
      setInterval(check, updateCheckMs)
      env.document.addEventListener('visibilitychange', () => {
        if (env.document.visibilityState === 'visible') check()
      })
    },
  })

  return {
    ready: () => ready,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    reload: () => updateSW(true),
  }
}

/** Whether a new version is waiting, in the shell given one (HomelabShell's `update`). */
export function useAppUpdateReady(update: AppUpdate | undefined): boolean {
  return useSyncExternalStore(
    update?.subscribe ?? noSubscribe,
    update?.ready ?? never,
  )
}

const noSubscribe = () => () => {}
const never = () => false
