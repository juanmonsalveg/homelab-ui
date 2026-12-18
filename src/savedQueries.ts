// The saved query cache's shared pieces (README.md §4): HomelabQueryProvider saves the cache, and
// the shell's Log out forgets it.
import { createContext, useContext } from 'react'

/** How long a saved cache is good for, and how long an unused query stays cached (createQueryClient). */
export const savedQueriesMaxAgeMs = 7 * 24 * 60 * 60 * 1000

/** Where the cache is saved: IndexedDB unless set, for tests. */
export interface SavedQueriesStorage {
  getItem: (key: string) => Promise<string | null | undefined>
  setItem: (key: string, value: string) => Promise<void>
  removeItem: (key: string) => Promise<void>
}

/** Forgets the saved cache and empties the query cache, as Log out does. */
export const ForgetSavedQueriesContext = createContext<
  (() => Promise<void>) | null
>(null)

/** What Log out calls before leaving, when the app saves its queries. */
export function useForgetSavedQueries(): (() => Promise<void>) | null {
  return useContext(ForgetSavedQueriesContext)
}
