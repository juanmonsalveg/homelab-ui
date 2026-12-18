import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HomelabProvider } from './HomelabProvider.js'
import { HomelabShell } from './HomelabShell.js'
import type { Locale } from './locale.js'
import {
  registerHomelabSW,
  updateCheckMs,
  type RegisterSW,
  type UpdateEnv,
} from './update.js'

type Options = Parameters<RegisterSW>[0]

function setup() {
  let options: Options = {}
  const updateSW = vi.fn(async () => {})
  const registerSW = vi.fn<RegisterSW>((given) => {
    options = given
    return updateSW
  })
  const page = new EventTarget()
  const env: UpdateEnv & { visibilityState: DocumentVisibilityState } = {
    visibilityState: 'visible',
    document: {
      addEventListener: page.addEventListener.bind(page),
      get visibilityState() {
        return env.visibilityState
      },
    },
  }
  const update = registerHomelabSW(registerSW, env)
  const registration = {
    update: vi.fn(async () => {}),
  } as unknown as ServiceWorkerRegistration & {
    update: ReturnType<typeof vi.fn>
  }
  return {
    update,
    updateSW,
    registerSW,
    options: () => options,
    registration,
    env,
    showPage: () => page.dispatchEvent(new Event('visibilitychange')),
  }
}

describe('registerHomelabSW', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('registers at once, with nothing waiting yet', () => {
    const { update, registerSW, options } = setup()

    expect(registerSW).toHaveBeenCalledOnce()
    expect(options().immediate).toBe(true)
    expect(update.ready()).toBe(false)
  })

  it('says when a new version is waiting, once', () => {
    const { update, options } = setup()
    const listener = vi.fn()
    update.subscribe(listener)

    options().onNeedRefresh?.()
    options().onNeedRefresh?.()

    expect(update.ready()).toBe(true)
    expect(listener).toHaveBeenCalledOnce()
  })

  it('reloads into the new version', async () => {
    const { update, updateSW } = setup()

    await update.reload()

    expect(updateSW).toHaveBeenCalledWith(true)
  })

  it('looks for a new version hourly', () => {
    const { options, registration } = setup()
    options().onRegisteredSW?.('/sw.js', registration)

    vi.advanceTimersByTime(updateCheckMs - 1)
    expect(registration.update).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(registration.update).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(updateCheckMs)
    expect(registration.update).toHaveBeenCalledTimes(2)
  })

  it('looks for one when the app comes back to the foreground, not when it leaves', () => {
    const { options, registration, env, showPage } = setup()
    options().onRegisteredSW?.('/sw.js', registration)

    env.visibilityState = 'hidden'
    showPage()
    expect(registration.update).not.toHaveBeenCalled()

    env.visibilityState = 'visible'
    showPage()
    expect(registration.update).toHaveBeenCalledOnce()
  })

  it('shrugs off a check that fails, offline or logged out', async () => {
    const { options, registration, env, showPage } = setup()
    registration.update.mockRejectedValue(new TypeError('Failed to fetch'))
    options().onRegisteredSW?.('/sw.js', registration)

    env.visibilityState = 'visible'
    showPage()
    await vi.advanceTimersByTimeAsync(0)

    expect(registration.update).toHaveBeenCalledOnce()
  })

  it('checks nothing without a registration', () => {
    const { options } = setup()

    expect(() => {
      options().onRegisteredSW?.('/sw.js', undefined)
      vi.advanceTimersByTime(updateCheckMs)
    }).not.toThrow()
  })
})

describe("the shell's update bar", () => {
  function renderShell(locale: Locale = 'en') {
    const s = setup()
    render(
      <HomelabProvider env="test" defaultLocale={locale}>
        <HomelabShell appName="Todo" logoutUrl="#logged-out" update={s.update}>
          <p>The page</p>
        </HomelabShell>
      </HomelabProvider>,
    )
    return s
  }

  it('shows nothing while no version waits', () => {
    renderShell()

    expect(
      screen.queryByRole('button', { name: 'Reload' }),
    ).not.toBeInTheDocument()
  })

  it('offers Reload once a new version waits, and reloads into it', () => {
    const { options, updateSW } = renderShell()

    act(() => {
      options().onNeedRefresh?.()
    })
    expect(screen.getByText('A new version is ready.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(updateSW).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('never reloads on its own', () => {
    vi.useFakeTimers()
    const { options, updateSW } = renderShell()

    act(() => {
      options().onNeedRefresh?.()
    })
    vi.advanceTimersByTime(updateCheckMs * 2)

    expect(updateSW).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('speaks Spanish', () => {
    const { options } = renderShell('es')

    act(() => {
      options().onNeedRefresh?.()
    })
    expect(screen.getByText('Hay una versión nueva.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recargar' })).toBeInTheDocument()
  })
})
