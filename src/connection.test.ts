import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  connectionProbeMs,
  createConnection,
  type ConnectionEnv,
} from './connection.js'

function setup(probeAnswers: boolean[] = [], online = true) {
  const answers = [...probeAnswers]
  const env = {
    probe: vi.fn<ConnectionEnv['probe']>(async () => answers.shift() ?? false),
    isOnline: vi.fn(() => online),
  }
  const connection = createConnection(env)
  const changes = vi.fn()
  connection.subscribe(changes)
  return { env, connection, changes }
}

describe('createConnection', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts online, without probing', async () => {
    const { connection, env } = setup()

    expect(connection.status()).toBe('online')
    await vi.advanceTimersByTimeAsync(connectionProbeMs * 3)
    expect(env.probe).not.toHaveBeenCalled()
  })

  it('tells its listeners when the status changes, and only then', () => {
    const { connection, changes } = setup()

    connection.report('online')
    expect(changes).not.toHaveBeenCalled()
    connection.report('offline')
    connection.report('offline')
    expect(changes).toHaveBeenCalledTimes(1)
    connection.report('unreachable')
    expect(changes).toHaveBeenCalledTimes(2)
    expect(connection.status()).toBe('unreachable')
  })

  it('stops telling a listener once it unsubscribes', () => {
    const { connection } = setup()
    const listener = vi.fn()
    const unsubscribe = connection.subscribe(listener)

    unsubscribe()
    connection.report('offline')
    expect(listener).not.toHaveBeenCalled()
  })

  it('probes while not online, until the server answers', async () => {
    const { connection, env } = setup([false, true])

    connection.report('unreachable')
    await vi.advanceTimersByTimeAsync(connectionProbeMs - 1)
    expect(env.probe).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(env.probe).toHaveBeenCalledTimes(1)
    expect(connection.status()).toBe('unreachable')

    await vi.advanceTimersByTimeAsync(connectionProbeMs)
    expect(env.probe).toHaveBeenCalledTimes(2)
    expect(connection.status()).toBe('online')

    await vi.advanceTimersByTimeAsync(connectionProbeMs * 3)
    expect(env.probe).toHaveBeenCalledTimes(2)
  })

  it('stops probing when a request gets through first', async () => {
    const { connection, env } = setup()

    connection.report('offline')
    connection.report('online')
    await vi.advanceTimersByTimeAsync(connectionProbeMs * 3)
    expect(env.probe).not.toHaveBeenCalled()
  })

  it('keeps one probe going through several reports', async () => {
    const { connection, env } = setup()

    connection.report('offline')
    connection.report('unreachable')
    connection.report('offline')
    await vi.advanceTimersByTimeAsync(connectionProbeMs)
    expect(env.probe).toHaveBeenCalledTimes(1)
  })

  it('says offline or unreachable when a check gets no answer, by the device', async () => {
    const offline = setup([false], false)
    await offline.connection.check()
    expect(offline.connection.status()).toBe('offline')

    const away = setup([false], true)
    await away.connection.check()
    expect(away.connection.status()).toBe('unreachable')
  })
})
