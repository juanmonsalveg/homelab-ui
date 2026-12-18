import {
  onlineManager,
  useQuery,
  type QueryClient,
} from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createConnection } from './connection.js'
import { HomelabProvider } from './HomelabProvider.js'
import { HomelabQueryProvider } from './HomelabQueryProvider.js'
import { HomelabShell } from './HomelabShell.js'
import type { Person } from './people.js'
import { createQueryClient } from './queryClient.js'
import type { SavedQueriesStorage } from './savedQueries.js'

function memoryStorage() {
  const items = new Map<string, string>()
  const storage: SavedQueriesStorage = {
    getItem: vi.fn(async (key: string) => items.get(key)),
    setItem: vi.fn(async (key: string, value: string) => {
      items.set(key, value)
    }),
    removeItem: vi.fn(async (key: string) => {
      items.delete(key)
    }),
  }
  return { storage, items }
}

const never = () => new Promise<never>(() => {})
const ana: Person = { id: '1', username: 'ana', displayName: 'Ana' }
const luis: Person = { id: '2', username: 'luis', displayName: '' }

interface Answers {
  me?: () => Promise<Person>
  lists?: () => Promise<string>
}

function Page({ me = never, lists = never }: Answers) {
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: me,
    staleTime: Infinity,
  })
  const listsQuery = useQuery({ queryKey: ['lists'], queryFn: lists })
  return (
    <>
      <p>Me: {meQuery.data?.username ?? 'unknown'}</p>
      <p>Lists: {listsQuery.data ?? 'loading'}</p>
    </>
  )
}

function renderApp({
  storage,
  buster = 'build-1',
  answers = {},
  client = createQueryClient(),
}: {
  storage: SavedQueriesStorage
  buster?: string
  answers?: Answers
  client?: QueryClient
}) {
  const result = render(
    <HomelabQueryProvider
      client={client}
      buster={buster}
      storage={storage}
      throttleMs={0}
    >
      <Page {...answers} />
    </HomelabQueryProvider>,
  )
  return { ...result, client }
}

/** Renders once with these answers, waits until both are saved, and unmounts. */
async function saveAs(storage: SavedQueriesStorage, me: Person, lists: string) {
  const first = renderApp({
    storage,
    answers: { me: async () => me, lists: async () => lists },
  })
  await screen.findByText(`Lists: ${lists}`)
  await waitFor(() => {
    expect(storage.setItem).toHaveBeenLastCalledWith(
      'homelab:query-cache',
      expect.stringContaining(lists),
    )
  })
  first.unmount()
}

describe('HomelabQueryProvider', () => {
  afterEach(() => {
    onlineManager.setOnline(true)
  })

  it('restores the saved data before anything is fetched', async () => {
    const { storage } = memoryStorage()
    await saveAs(storage, ana, 'Groceries')

    renderApp({ storage })

    expect(await screen.findByText('Lists: Groceries')).toBeInTheDocument()
    expect(screen.getByText('Me: ana')).toBeInTheDocument()
  })

  it('keeps a screen opened offline saved, as the success it last was', async () => {
    const { storage, items } = memoryStorage()
    await saveAs(storage, ana, 'Groceries')

    // Offline: the refetch fails, and the screen keeps its data.
    const offline = renderApp({
      storage,
      answers: {
        lists: async () => {
          throw new TypeError('Failed to fetch')
        },
      },
    })
    await waitFor(() => {
      expect(offline.client.getQueryState(['lists'])?.status).toBe('error')
    })
    await waitFor(() => {
      expect(storage.setItem).toHaveBeenLastCalledWith(
        'homelab:query-cache',
        expect.stringContaining('Groceries'),
      )
    })
    offline.unmount()

    const saved = JSON.parse(items.get('homelab:query-cache')!) as {
      clientState: {
        queries: { queryKey: unknown[]; state: { status: string } }[]
      }
    }
    const lists = saved.clientState.queries.find(
      (q) => q.queryKey[0] === 'lists',
    )
    expect(lists?.state.status).toBe('success')

    // Opened offline again: still there.
    renderApp({ storage })
    expect(await screen.findByText('Lists: Groceries')).toBeInTheDocument()
  })

  it('drops what another build saved', async () => {
    const { storage } = memoryStorage()
    await saveAs(storage, ana, 'Groceries')

    renderApp({ storage, buster: 'build-2' })

    await waitFor(() => {
      expect(storage.getItem).toHaveBeenCalledTimes(2)
    })
    expect(screen.getByText('Lists: loading')).toBeInTheDocument()
  })

  it('checks who I am again after restoring, though it never goes stale', async () => {
    const { storage } = memoryStorage()
    await saveAs(storage, ana, 'Groceries')
    const me = vi.fn(async () => ana)

    renderApp({ storage, answers: { me } })

    await waitFor(() => {
      expect(me).toHaveBeenCalledOnce()
    })
    expect(screen.getByText('Lists: Groceries')).toBeInTheDocument()
  })

  it("drops someone else's data, saved and cached, once I turn out to be another user", async () => {
    const { storage, items } = memoryStorage()
    await saveAs(storage, ana, 'Groceries')

    renderApp({ storage, answers: { me: async () => luis } })

    expect(await screen.findByText('Me: luis')).toBeInTheDocument()
    expect(screen.getByText('Lists: loading')).toBeInTheDocument()
    expect(storage.removeItem).toHaveBeenCalledWith('homelab:query-cache')
    await waitFor(() => {
      expect(items.get('homelab:query-cache')).not.toContain('Groceries')
    })
  })

  it('follows the connection, so queries refetch when it comes back', async () => {
    const { storage } = memoryStorage()
    const connection = createConnection({
      probe: never,
      isOnline: () => true,
    })
    const lists = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('Groceries')
      .mockResolvedValueOnce('Groceries and chores')
    render(
      <HomelabQueryProvider
        client={createQueryClient()}
        buster="build-1"
        storage={storage}
        connection={connection}
        throttleMs={0}
      >
        <Page lists={lists} />
      </HomelabQueryProvider>,
    )
    await screen.findByText('Lists: Groceries')

    act(() => {
      connection.report('unreachable')
    })
    expect(onlineManager.isOnline()).toBe(false)

    act(() => {
      connection.report('online')
    })
    expect(onlineManager.isOnline()).toBe(true)
    expect(
      await screen.findByText('Lists: Groceries and chores'),
    ).toBeInTheDocument()
  })
})

describe("the shell's Log out", () => {
  function renderShell(storage: SavedQueriesStorage) {
    const client = createQueryClient()
    render(
      <HomelabProvider env="test">
        <HomelabQueryProvider
          client={client}
          buster="build-1"
          storage={storage}
          throttleMs={0}
        >
          <HomelabShell
            appName="Todo"
            user={{ name: 'Ana', username: 'ana' }}
            // A hash, which jsdom can navigate to.
            logoutUrl="#logged-out"
          >
            <Page lists={async () => 'Groceries'} />
          </HomelabShell>
        </HomelabQueryProvider>
      </HomelabProvider>,
    )
    return client
  }

  function logOut(init?: MouseEventInit) {
    fireEvent.click(screen.getByRole('button', { name: "Ana's account" }))
    const panel = screen.getByRole('dialog', { name: "Ana's account" })
    fireEvent.click(within(panel).getByRole('link', { name: 'Log out' }), init)
  }

  afterEach(() => {
    location.hash = ''
  })

  it('forgets the saved data and the cache before leaving', async () => {
    const { storage, items } = memoryStorage()
    const client = renderShell(storage)
    await screen.findByText('Lists: Groceries')
    await waitFor(() => {
      expect(items.get('homelab:query-cache')).toContain('Groceries')
    })

    logOut()

    await waitFor(() => {
      expect(location.hash).toBe('#logged-out')
    })
    expect(storage.removeItem).toHaveBeenCalledWith('homelab:query-cache')
    // The emptied cache may be saved again, but with nothing of mine in it.
    expect(items.get('homelab:query-cache') ?? '').not.toContain('Groceries')
    expect(client.getQueryData(['lists'])).toBeUndefined()
  })

  it('leaves them alone for a click that opens another tab', async () => {
    const { storage } = memoryStorage()
    const client = renderShell(storage)
    await screen.findByText('Lists: Groceries')

    logOut({ ctrlKey: true })

    expect(storage.removeItem).not.toHaveBeenCalled()
    expect(client.getQueryData(['lists'])).toBe('Groceries')
  })
})
