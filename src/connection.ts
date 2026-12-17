// Whether the app can reach its server (README.md §3): the API client reports each request's
// outcome here, the shell's banner says when it can't, and an app turns its writes off meanwhile.
import { createContext, useContext, useSyncExternalStore } from 'react'

/** `offline`: the device has no connection. `unreachable`: it has one, but the server doesn't answer. */
export type ConnectionStatus = 'online' | 'offline' | 'unreachable'

/** How often to try /healthz while not online. */
export const connectionProbeMs = 15_000

export interface ConnectionEnv {
  /** Resolves true when the server answers at all, false when nothing does. */
  probe: () => Promise<boolean>
  isOnline: () => boolean
}

export interface Connection {
  status: () => ConnectionStatus
  subscribe: (listener: () => void) => () => void
  /** What a request just found out. */
  report: (status: ConnectionStatus) => void
  /** Tries /healthz now, as when the browser says it's back online. */
  check: () => Promise<void>
}

/**
 * The connection state. It starts online, and while it isn't, probes /healthz every
 * connectionProbeMs until the server answers.
 */
export function createConnection(env: ConnectionEnv): Connection {
  let status: ConnectionStatus = 'online'
  const listeners = new Set<() => void>()
  let timer: ReturnType<typeof setInterval> | undefined

  function report(next: ConnectionStatus) {
    if (next === 'online') {
      clearInterval(timer)
      timer = undefined
    } else {
      timer ??= setInterval(() => {
        void check()
      }, connectionProbeMs)
    }
    if (next === status) return
    status = next
    for (const listener of listeners) listener()
  }

  async function check() {
    if (await env.probe()) report('online')
    else report(env.isOnline() ? 'unreachable' : 'offline')
  }

  return {
    status: () => status,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    report,
    check,
  }
}

export const ConnectionContext = createContext<Connection | null>(null)

/**
 * The connection state of the shell's client (HomelabShell's `connection`). Outside a shell given
 * one, such as in a component test, it's always online.
 */
export function useConnection(): ConnectionStatus {
  const connection = useContext(ConnectionContext)
  return useSyncExternalStore(
    connection?.subscribe ?? noSubscribe,
    connection?.status ?? alwaysOnline,
  )
}

const noSubscribe = () => () => {}
const alwaysOnline = (): ConnectionStatus => 'online'
