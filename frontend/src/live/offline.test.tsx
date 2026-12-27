import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball, MatchDetails } from '../types'
import OfflineBanner, { timeText } from './OfflineBanner'
import * as store from './snapshot'
import { bowl, makeBall, makeDetails, server, sockets, startFakeServer } from './testServer'
import { useMatchSocket, type Status } from './useMatchSocket'
import { useSaveSnapshot } from './useSaveSnapshot'

const SAVED_AT = new Date('2026-01-01T21:42:00').getTime()

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(0) // No random part in the waiting time.
  startFakeServer(5)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const seqs = (balls: Ball[]) => balls.map((ball) => ball.seq)

/** Puts balls 1 to lastSeq on this "device". */
function haveSaved(lastSeq: number) {
  const balls = Array.from({ length: lastSeq }, (_, i) => makeBall(i + 1))
  return vi
    .spyOn(store, 'loadSnapshot')
    .mockResolvedValue({ matchId: 'demo', updatedAt: SAVED_AT, details: makeDetails(lastSeq), balls })
}

/** Opens the page while the server cannot be reached. */
async function openOffline() {
  server.down = true
  const { result } = renderHook(() => useMatchSocket('demo'))
  await pass(0)
  return result
}

test('without a network the saved match is shown, marked as offline with its time', async () => {
  haveSaved(5)
  const result = await openOffline()
  expect(seqs(result.current.balls)).toEqual([1, 2, 3, 4, 5])
  expect(result.current.details?.match.lastSeq).toBe(5)
  expect(result.current.offline).toBe(true)
  expect(result.current.updatedAt).toBe(SAVED_AT)
  expect(result.current.status).not.toBe('live')
  expect(result.current.error).toBeNull()
})

test('back online it continues after the last saved ball, without a gap or a repeat', async () => {
  haveSaved(3)
  const result = await openOffline()
  bowl()
  server.down = false
  await pass(500)
  expect(sockets[0].url).toContain('since=3')
  await act(async () => sockets[0].sendHello(6))
  // The old balls are still alone on the screen, so the banner must stay.
  expect(result.current.status).toBe('catching up')
  expect(result.current.offline).toBe(true)
  await act(async () => server.balls.slice(2).forEach((ball) => sockets[0].send(ball)))
  expect(seqs(result.current.balls)).toEqual([1, 2, 3, 4, 5, 6])
  expect(result.current.status).toBe('live')
  expect(result.current.offline).toBe(false)
  expect(result.current.caughtUp).toBe(3)
  expect(result.current.updatedAt).toBeGreaterThan(SAVED_AT)
})

test('if the saved balls are too old, the reset replaces them with the newest ones', async () => {
  haveSaved(5)
  const result = await openOffline()
  server.balls = [makeBall(9000), makeBall(9001)]
  server.down = false
  await pass(500)
  await act(async () => {
    sockets[0].sendHello(9001)
    sockets[0].send({ type: 'reset', oldestSeq: 9000 })
  })
  await pass(0)
  expect(sockets[1].url).toContain('since=9001')
  await act(async () => sockets[1].sendHello(9001))
  expect(seqs(result.current.balls)).toEqual([9000, 9001])
  expect(result.current.skipped).toBe(true)
  expect(result.current.offline).toBe(false)
  await pass(5000)
  expect(sockets).toHaveLength(2) // And it does not start over again.
})

test('with a network the saved match is not used', async () => {
  const load = haveSaved(3)
  const { result } = renderHook(() => useMatchSocket('demo'))
  await pass(0)
  await act(async () => sockets[0].sendHello(5))
  await pass(10_000)
  expect(load).not.toHaveBeenCalled()
  expect(seqs(result.current.balls)).toEqual([1, 2, 3, 4, 5])
  expect(result.current.offline).toBe(false)
})

test('if the server does not answer for 3 seconds, the saved match is shown while the request goes on', async () => {
  haveSaved(3)
  const answer = globalThis.fetch
  vi.stubGlobal('fetch', async (path: string) => {
    await new Promise((resolve) => setTimeout(resolve, 5000))
    return answer(path)
  })
  const { result } = renderHook(() => useMatchSocket('demo'))
  await pass(2999)
  expect(result.current.balls).toEqual([])
  await pass(1)
  expect(seqs(result.current.balls)).toEqual([1, 2, 3])
  expect(result.current.offline).toBe(true)
  await pass(7000)
  await act(async () => sockets[0].sendHello(5))
  expect(seqs(result.current.balls)).toEqual([1, 2, 3, 4, 5])
  expect(result.current.offline).toBe(false)
})

test('without anything saved, the error is shown and it keeps trying', async () => {
  vi.spyOn(store, 'loadSnapshot').mockResolvedValue(null)
  const result = await openOffline()
  expect(result.current.error?.code).toBe('NETWORK')
  expect(result.current.offline).toBe(false)
  server.down = false
  await pass(500)
  expect(seqs(result.current.balls)).toEqual([1, 2, 3, 4, 5])
})

test('a browser without IndexedDB saves nothing and has nothing saved, without an error', async () => {
  // This simulated browser has none, so here the real functions meet a missing one.
  expect('indexedDB' in globalThis).toBe(false)
  await store.saveSnapshot({ matchId: 'demo', updatedAt: 1, details: makeDetails(1), balls: [] })
  expect(await store.loadSnapshot('demo')).toBeNull()
})

test('it saves with every new scorecard, when the connection is lost and when the page is hidden', () => {
  const save = vi.spyOn(store, 'saveSnapshot').mockResolvedValue()
  const balls = Array.from({ length: 100 }, (_, i) => makeBall(i + 1))
  type Props = { details: MatchDetails | null; status: Status; balls: Ball[] }
  const { rerender } = renderHook(
    (props: Props) => useSaveSnapshot('demo', props.details, props.balls, 1234, props.status),
    { initialProps: { details: null, status: 'connecting', balls: [] } as Props },
  )
  expect(save).not.toHaveBeenCalled()

  const details = makeDetails(100)
  rerender({ details, status: 'live', balls })
  expect(save).toHaveBeenCalledTimes(1)
  expect(save.mock.lastCall![0]).toMatchObject({ matchId: 'demo', updatedAt: 1234, details })
  expect(seqs(save.mock.lastCall![0].balls)).toEqual(seqs(balls.slice(40)))

  // A normal ball alone is no reason to write to the disk.
  const more = [...balls, makeBall(101)]
  rerender({ details, status: 'live', balls: more })
  expect(save).toHaveBeenCalledTimes(1)

  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  expect(save).toHaveBeenCalledTimes(2)
  expect(save.mock.lastCall![0].balls.at(-1)!.seq).toBe(101)

  rerender({ details, status: 'offline', balls: more })
  expect(save).toHaveBeenCalledTimes(3)

  // The scorecard of the hello is newer than the balls until all missed ones are there.
  rerender({ details: makeDetails(120), status: 'catching up', balls: more })
  expect(save).toHaveBeenCalledTimes(3)
})

test('the banner names the time, and the day if it was not today', () => {
  vi.setSystemTime(SAVED_AT + 60_000)
  render(<OfflineBanner updatedAt={SAVED_AT} />)
  expect(screen.getByText(/^Offline, last updated 9:42\sPM$/)).toBeTruthy()
  expect(timeText(SAVED_AT, new Date('2026-01-02T08:00:00'))).toMatch(/^1 Jan, 9:42\sPM$/)
})
