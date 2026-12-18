// The query cache, saved on the device so the app opens and reads offline on what it last loaded
// (README.md §4). It's saved to IndexedDB under one user, dropped on each new build, on another
// user and on Log out.
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import {
  onlineManager,
  type Query,
  type QueryClient,
} from '@tanstack/react-query'
import {
  PersistQueryClientProvider,
  type PersistedClient,
} from '@tanstack/react-query-persist-client'
import { del, get, set } from 'idb-keyval'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Connection } from './connection.js'
import type { Person } from './people.js'
import {
  ForgetSavedQueriesContext,
  savedQueriesMaxAgeMs,
  type SavedQueriesStorage,
} from './savedQueries.js'

const STORAGE_KEY = 'homelab:query-cache'
// createPeopleQueries' meQuery.
const ME_KEY = 'me'

const indexedDbStorage: SavedQueriesStorage = {
  getItem: (key) => get<string>(key),
  setItem: (key, value) => set(key, value),
  removeItem: (key) => del(key),
}

export interface HomelabQueryProviderProps {
  /** The app's query client (createQueryClient). */
  client: QueryClient
  /**
   * The build's id. A saved cache from another build is dropped, since the cached data's shape
   * can change between releases.
   */
  buster: string
  /** The API client's connection state: queries refetch when it comes back online. */
  connection?: Connection
  storage?: SavedQueriesStorage
  /** How long saving waits after a change, to batch them. 1 s unless set. */
  throttleMs?: number
  children: ReactNode
}

/**
 * TanStack Query's provider, with the cache saved to the device and restored when the app starts,
 * before any query runs (README.md §4).
 */
export function HomelabQueryProvider({
  client,
  buster,
  connection,
  storage = indexedDbStorage,
  throttleMs = 1000,
  children,
}: HomelabQueryProviderProps) {
  const [persister] = useState(() =>
    createAsyncStoragePersister({
      storage,
      key: STORAGE_KEY,
      throttleTime: throttleMs,
      serialize: (client) => JSON.stringify(asSucceeded(client)),
    }),
  )
  // The user the cache holds data for, once known: the restored /api/me, then the fetched one.
  const owner = useRef<string | undefined>(undefined)

  useEffect(() => {
    return client.getQueryCache().subscribe((event) => {
      if (
        event.type !== 'updated' ||
        event.action.type !== 'success' ||
        !isMe(event.query)
      ) {
        return
      }
      const username = (event.query.state.data as Person | undefined)?.username
      if (owner.current !== undefined && username !== owner.current) {
        // Someone else's data: drop it, saved and cached, and load this user's.
        void persister.removeClient()
        void client.resetQueries({ predicate: (query) => !isMe(query) })
      }
      owner.current = username
    })
  }, [client, persister])

  useEffect(() => {
    if (!connection) return
    // Queries refetch when this says the app is back, including from unreachable, where the browser
    // was online all along. Writes run regardless (networkMode: 'always').
    onlineManager.setEventListener((setOnline) => {
      setOnline(connection.status() === 'online')
      return connection.subscribe(() => {
        setOnline(connection.status() === 'online')
      })
    })
    return () => {
      onlineManager.setEventListener((setOnline) => {
        setOnline(true)
        return undefined
      })
    }
  }, [connection])

  const [forget] = useState(() => async () => {
    client.clear()
    owner.current = undefined
    await persister.removeClient()
  })

  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        buster,
        maxAge: savedQueriesMaxAgeMs,
        dehydrateOptions: { shouldDehydrateQuery: hasData },
      }}
      onSuccess={() => {
        const me = client.getQueryData<Person>([ME_KEY])
        if (!me) return
        owner.current = me.username
        // meQuery never goes stale on its own, so the restored answer is checked once.
        void client.invalidateQueries({ queryKey: [ME_KEY] })
      }}
    >
      <ForgetSavedQueriesContext value={forget}>
        {children}
      </ForgetSavedQueriesContext>
    </PersistQueryClientProvider>
  )
}

// A query whose last refetch failed is saved as the success it last was, with its data: an Error
// doesn't survive JSON, and restored as an error it would show one until the refetch answers.
function asSucceeded(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.map((query) =>
        query.state.status === 'error'
          ? {
              ...query,
              state: {
                ...query.state,
                status: 'success',
                error: null,
                errorUpdateCount: 0,
                fetchFailureCount: 0,
                fetchFailureReason: null,
              },
            }
          : query,
      ),
    },
  }
}

// TanStack Query saves only queries in the success state, and a refetch that fails offline leaves a
// query in the error state with its data kept. Saving only successes would drop each screen opened
// offline from the saved copy, so the next launch offline would have nothing for it.
function hasData(query: Query): boolean {
  return query.state.data !== undefined
}

function isMe(query: Query): boolean {
  return query.queryKey.length === 1 && query.queryKey[0] === ME_KEY
}
