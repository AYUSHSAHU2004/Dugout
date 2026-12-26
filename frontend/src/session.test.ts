import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useSession } from './session'
import type { Session } from './types'

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function makeSession(secondsLeft: number): Session {
  const payload = btoa(JSON.stringify({ exp: Date.now() / 1000 + secondsLeft }))
  return { token: `header.${payload}.signature`, user: { id: 1, email: 'fan@example.com', name: 'Fan', role: 'fan' } }
}

test('a login survives a page reload and ends when the token expires', () => {
  const first = renderHook(useSession)
  act(() => first.result.current.logIn(makeSession(60)))
  first.unmount()

  const { result } = renderHook(useSession)
  expect(result.current.session?.user.name).toBe('Fan')
  act(() => vi.advanceTimersByTime(59_000))
  expect(result.current.session).not.toBeNull()
  act(() => vi.advanceTimersByTime(1000))
  expect(result.current.session).toBeNull()
  expect(result.current.expired).toBe(true)
  expect(localStorage).toHaveLength(0)
})

test('a normal logout does not say that the login expired', () => {
  const { result } = renderHook(useSession)
  act(() => result.current.logIn(makeSession(60)))
  act(() => result.current.logOut())
  expect(result.current.session).toBeNull()
  expect(result.current.expired).toBe(false)
})

test('a damaged saved login is ignored', () => {
  localStorage.setItem('dugout.session', '{"token":"nonsense"}')
  expect(renderHook(useSession).result.current.session).toBeNull()
})
