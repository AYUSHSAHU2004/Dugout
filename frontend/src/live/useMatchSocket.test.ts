import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { bowl, makeBall, server, sockets, startFakeServer } from './testServer'
import { useMatchSocket } from './useMatchSocket'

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

/** Lets time pass, together with everything that waits for it. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

/** Opens the match page: 5 balls over REST, then a live connection. */
async function openLive() {
  const { result } = renderHook(() => useMatchSocket('demo'))
  await pass(0)
  await act(async () => sockets[0].sendHello(5))
  return result
}

const seqs = (result: { current: ReturnType<typeof useMatchSocket> }) => result.current.balls.map((ball) => ball.seq)

test('the first connection continues after the last ball from REST', async () => {
  const result = await openLive()
  expect(sockets[0].url).toBe('ws://localhost:3000/ws?matchId=demo&since=5')
  expect(seqs(result)).toEqual([1, 2, 3, 4, 5])
  expect(result.current.status).toBe('live')
  expect(result.current.caughtUp).toBe(0)
})

test('a live ball is added, and the same or an older ball is ignored', async () => {
  const result = await openLive()
  const ball = bowl()
  await act(async () => {
    sockets[0].send(ball)
    sockets[0].send(ball)
    sockets[0].send(makeBall(3))
  })
  expect(seqs(result)).toEqual([1, 2, 3, 4, 5, 6])
})

test('a gap is filled over REST, in order and without a repeat', async () => {
  const result = await openLive()
  bowl()
  bowl()
  const eight = bowl()
  await act(async () => {
    sockets[0].send(eight)
    sockets[0].send(bowl()) // Ball 9 arrives while the request is running.
  })
  await pass(0)
  expect(server.ballRequests.filter((since) => since === 5)).toHaveLength(1)
  expect(seqs(result)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  expect(sockets).toHaveLength(1)
})

test('if a gap cannot be filled, a new connection asks for the missing balls', async () => {
  const result = await openLive()
  bowl()
  const seven = bowl()
  server.down = true
  await act(async () => sockets[0].send(seven))
  await pass(500)
  expect(sockets[1].url).toContain('since=5')
  expect(seqs(result)).toEqual([1, 2, 3, 4, 5])
})

test('a reconnect uses lastSeq and shows all missed balls once', async () => {
  const result = await openLive()
  await act(async () => sockets[0].send(bowl()))
  await act(async () => sockets[0].breakConnection())
  expect(result.current.status).toBe('connecting')
  expect(result.current.hasConnected).toBe(true)

  const missed = [bowl(), bowl()]
  await pass(500)
  expect(sockets[1].url).toContain('since=6')
  await act(async () => sockets[1].sendHello(8))
  expect(result.current.status).toBe('catching up')
  await act(async () => missed.forEach((ball) => sockets[1].send(ball)))
  expect(result.current.status).toBe('live')
  expect(result.current.caughtUp).toBe(2)
  expect(seqs(result)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])

  await pass(4000)
  expect(result.current.caughtUp).toBe(0)
})

test('the waiting time grows from 0.5 to 8 seconds and starts again after a success', async () => {
  await openLive()
  await act(async () => sockets[0].breakConnection())
  for (const wait of [500, 1000, 2000, 4000, 8000, 8000]) {
    const before = sockets.length
    await pass(wait - 1)
    expect(sockets).toHaveLength(before)
    await pass(1)
    expect(sockets).toHaveLength(before + 1)
    await act(async () => sockets.at(-1)!.breakConnection())
  }
  await pass(8000)
  await act(async () => sockets.at(-1)!.sendHello(5))
  await act(async () => sockets.at(-1)!.breakConnection())
  const before = sockets.length
  await pass(500)
  expect(sockets).toHaveLength(before + 1)
})

test('it reconnects at once when the browser is online again or the tab becomes visible', async () => {
  const result = await openLive()
  const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  await act(async () => window.dispatchEvent(new Event('offline')))
  expect(sockets[0].closedByClient).toBe(true)
  expect(result.current.status).toBe('offline')
  await pass(60_000)
  expect(sockets).toHaveLength(1)

  onLine.mockReturnValue(true)
  await act(async () => window.dispatchEvent(new Event('online')))
  expect(sockets).toHaveLength(2)

  await act(async () => sockets[1].breakConnection())
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(sockets).toHaveLength(3)

  // A healthy connection is left alone.
  await act(async () => sockets[2].sendHello(5))
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(sockets).toHaveLength(3)
})

test('a connection that goes silent is replaced', async () => {
  await openLive()
  await pass(10_000)
  await act(async () => sockets[0].send({ type: 'presence', count: 3 }))
  await pass(10_000)
  expect(sockets).toHaveLength(1)
  await pass(5000)
  expect(sockets[0].closedByClient).toBe(true)
  expect(sockets).toHaveLength(2)
})

test('after a reconnect, missing commentary is filled in without adding a row', async () => {
  const result = await openLive()
  await act(async () => sockets[0].breakConnection())
  server.balls[3].commentary = 'Pushed into the covers.'
  // Ball 6 is in the answer too, but it has not arrived over the socket yet.
  await pass(500)
  await act(async () => {
    sockets[1].sendHello(5)
    bowl({ commentary: 'Not shown yet.' })
  })
  await pass(0)
  expect(server.ballRequests.at(-1)).toBe(0)
  expect(seqs(result)).toEqual([1, 2, 3, 4, 5])
  expect(result.current.balls[3].commentary).toBe('Pushed into the covers.')
  expect(result.current.balls[2].commentary).toBeNull()
})

test('a line that was replaced while away is picked up, also for a ball from before the break', async () => {
  server.balls = server.balls.map((ball) => ({ ...ball, commentary: 'From the bank.' }))
  const result = await openLive()
  await act(async () => sockets[0].breakConnection())
  server.balls[3] = { ...server.balls[3], commentary: 'Live line.' }
  const missed = Array.from({ length: 20 }, () => bowl({ commentary: 'From the bank.' }))
  await pass(500)
  await act(async () => {
    sockets[1].sendHello(25)
    missed.forEach((ball) => sockets[1].send(ball))
  })
  await pass(0)
  expect(seqs(result)).toHaveLength(25)
  expect(result.current.balls[3].commentary).toBe('Live line.')
  expect(result.current.balls[2].commentary).toBe('From the bank.')
})

test('after a long time away, only the newest 100 balls are asked for again', async () => {
  await openLive()
  await act(async () => sockets[0].breakConnection())
  const missed = Array.from({ length: 200 }, () => bowl())
  await pass(500)
  await act(async () => {
    sockets[1].sendHello(205)
    missed.forEach((ball) => sockets[1].send(ball))
  })
  expect(server.ballRequests.at(-1)).toBe(105)
})

test('an old answer does not undo a line that came as a message in the meantime', async () => {
  server.balls = server.balls.map((ball) => ({ ...ball, commentary: 'From the bank.' }))
  const result = await openLive()
  await act(async () => sockets[0].breakConnection())
  await pass(500)
  await act(async () => {
    sockets[1].sendHello(5) // The request for the lines is on its way now.
    sockets[1].send({ type: 'commentary', matchId: 'demo', seq: 5, text: 'Live line.' })
  })
  await pass(0)
  expect(result.current.balls[4].commentary).toBe('Live line.')
})

test('a live commentary message replaces the line of its own ball and is not a ball', async () => {
  const result = await openLive()
  await act(async () => {
    sockets[0].send({ type: 'commentary', matchId: 'demo', seq: 5, text: 'Quick single.' })
    sockets[0].send({ type: 'commentary', matchId: 'demo', seq: 99, text: 'No such ball here.' })
  })
  expect(seqs(result)).toEqual([1, 2, 3, 4, 5])
  expect(result.current.balls[4].commentary).toBe('Quick single.')
  await act(async () => sockets[0].send({ type: 'commentary', matchId: 'demo', seq: 5, text: 'Even better.' }))
  expect(seqs(result)).toEqual([1, 2, 3, 4, 5])
  expect(result.current.balls[4].commentary).toBe('Even better.')
})

test('results and leaderboards are passed on, and every hello counts as a connection', async () => {
  const result = await openLive()
  expect(result.current.connections).toBe(1)
  const overResult = { type: 'over_result', matchId: 'demo', run: 1, innings: 1, over: 1, runs: 7, bucket: '6-10' }
  const rows = [{ rank: 1, userId: 3, name: 'Asha', points: 10, exact: 1, played: 1 }]
  await act(async () => {
    sockets[0].send(overResult)
    sockets[0].send({ type: 'leaderboard', matchId: 'demo', leaderboard: rows })
  })
  expect(result.current.overResult).toEqual(overResult)
  expect(result.current.leaderboard).toEqual(rows)

  await act(async () => sockets[0].breakConnection())
  await pass(500)
  await act(async () => sockets[1].sendHello(5))
  expect(result.current.connections).toBe(2)
})

test('unknown and broken messages are ignored', async () => {
  const result = await openLive()
  await act(async () => {
    sockets[0].send({ type: 'fireworks', seq: 1 })
    sockets[0].sendText('not json')
    sockets[0].sendText('null')
    sockets[0].send({ type: 'presence', count: 12 })
    sockets[0].send(bowl())
  })
  expect(result.current.fans).toBe(12)
  expect(seqs(result)).toEqual([1, 2, 3, 4, 5, 6])
  expect(result.current.status).toBe('live')
})

test('a reset starts again with the newest balls', async () => {
  const result = await openLive()
  await act(async () => sockets[0].breakConnection())
  server.balls = [makeBall(9000), makeBall(9001)]
  await pass(500)
  await act(async () => {
    sockets[1].sendHello(9001)
    sockets[1].send({ type: 'reset', oldestSeq: 9000 })
  })
  await pass(0)
  expect(sockets[2].url).toContain('since=9001')
  expect(seqs(result)).toEqual([9000, 9001])
  expect(result.current.skipped).toBe(true)
})

test('a server with a new database does not leave the feed stuck', async () => {
  const result = await openLive()
  await act(async () => sockets[0].breakConnection())
  server.balls = [makeBall(1), makeBall(2)]
  await pass(500)
  await act(async () => sockets[1].sendHello(2))
  await pass(0)
  expect(sockets[2].url).toContain('since=2')
  expect(seqs(result)).toEqual([1, 2])
})

test('a failed first load shows an error and works again by itself', async () => {
  server.down = true
  const { result } = renderHook(() => useMatchSocket('demo'))
  await pass(0)
  expect(result.current.error?.code).toBe('NETWORK')
  server.down = false
  await pass(500)
  expect(result.current.error).toBeNull()
  expect(seqs(result)).toEqual([1, 2, 3, 4, 5])
})

test('chat messages that arrive together are all kept', async () => {
  const result = await openLive()
  await act(async () => {
    sockets[0].send({ type: 'chat', id: 1, text: 'one' })
    sockets[0].send({ type: 'chat', id: 2, text: 'two' })
  })
  expect(result.current.chat.map((message) => message.text)).toEqual(['one', 'two'])
})
