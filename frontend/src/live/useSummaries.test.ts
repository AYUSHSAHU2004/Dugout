import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { makeSummary, server, sockets, startFakeServer } from './testServer'
import { useMatchSocket } from './useMatchSocket'
import { useSummaries } from './useSummaries'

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

/** The two hooks together, as in MatchPage. */
async function openPage() {
  const { result } = renderHook(() => {
    const live = useMatchSocket('demo')
    return useSummaries('demo', live.connections, live.summaries)
  })
  await pass(0)
  await act(async () => sockets[0].sendHello(5))
  return () => result.current.map((summary) => summary.afterSeq)
}

test('old summaries come with the page and new ones over the WebSocket, each once', async () => {
  server.summaries = [makeSummary(2)]
  const shown = await openPage()
  expect(shown()).toEqual([2])
  await act(async () => sockets[0].send(makeSummary(5)))
  await act(async () => sockets[0].send(makeSummary(5)))
  expect(shown()).toEqual([2, 5])
})

test('a summary that was missed while offline is there after the reconnect', async () => {
  server.summaries = [makeSummary(2)]
  const shown = await openPage()
  await act(async () => sockets[0].breakConnection())
  server.summaries = [makeSummary(2), makeSummary(5)]
  await pass(500)
  await act(async () => sockets[1].sendHello(5))
  expect(shown()).toEqual([2, 5])
})
