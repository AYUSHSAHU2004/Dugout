import { vi } from 'vitest'
import type { Ball, InningsSummary, MatchDetails } from '../types'

export function makeBall(seq: number, changes: Partial<Ball> = {}): Ball {
  return {
    type: 'ball', matchId: 'demo', seq, run: 1, innings: 1, over: 1, ballInOver: seq, legal: true,
    batter: 'A1', nonStriker: 'A2', bowler: 'B7', runsBat: 1, extras: 0, extraType: null, runs: 1, wicket: null,
    shot: 'push', zone: 'covers',
    score: { battingTeam: 'Team A', runs: seq, wickets: 0, overs: '0.1', runRate: 6, target: null },
    commentary: null, ts: '2026-01-01T00:00:00Z',
    ...changes,
  }
}

export function makeSummary(afterSeq: number): InningsSummary {
  return {
    type: 'innings_summary', matchId: 'demo', run: 1, innings: 1, afterSeq, battingTeam: 'Team A',
    runs: 150, wickets: 7, overs: '20.0', outcome: 'Team B need 151 to win',
    highlights: [
      { kind: 'top_batter', text: 'A1 made 45 runs from 30 balls, and nobody made more.', source: 'template' },
      { kind: 'best_bowler', text: 'B7 was superb, with 3 wickets for 17 runs.', source: 'ai' },
      { kind: 'best_over', text: 'Over 5 brought 14 runs, and no other over brought more.', source: 'template' },
    ],
  }
}

export function makeDetails(lastSeq: number): MatchDetails {
  const score = { battingTeam: 'Team A', runs: lastSeq, wickets: 0, overs: '0.1', runRate: 6, target: null }
  return {
    match: { id: 'demo', title: 'Demo', teams: ['Team A', 'Team B'], status: 'live', score, lastSeq,
      nextPrediction: { run: 1, innings: 1, over: 2 } },
    result: null, striker: 'A1', nonStriker: 'A2', bowler: 'B7', scorecard: [],
  }
}

/** Stands in for the browser's WebSocket. The tests call these methods to play the server. */
export class FakeSocket {
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  closedByClient = false
  url: string

  constructor(url: string) {
    this.url = url
    sockets.push(this)
  }

  close() {
    this.closedByClient = true
  }

  sendText(data: string) {
    this.onmessage?.({ data })
  }

  send(message: object) {
    this.sendText(JSON.stringify(message))
  }

  sendHello(latestSeq: number) {
    this.send({ type: 'hello', latestSeq, match: makeDetails(latestSeq) })
  }

  breakConnection() {
    this.onclose?.()
  }
}

/** Every socket the app opened, in order. */
export let sockets: FakeSocket[] = []

/** The balls in the fake database, and the "since" of every GET /balls. */
export const server = {
  balls: [] as Ball[], summaries: [] as InningsSummary[], ballRequests: [] as number[], down: false,
}

export function startFakeServer(ballCount: number) {
  sockets = []
  server.balls = Array.from({ length: ballCount }, (_, i) => makeBall(i + 1))
  server.summaries = []
  server.ballRequests = []
  server.down = false
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('fetch', async (path: string) => {
    if (server.down) throw new TypeError('Failed to fetch')
    if (path.endsWith('/summary')) return Response.json({ summaries: server.summaries })
    const latestSeq = server.balls.at(-1)?.seq ?? 0
    const since = new URL(path, 'http://test').searchParams.get('since')
    if (since === null) return Response.json(makeDetails(latestSeq))
    server.ballRequests.push(Number(since))
    const balls = server.balls.filter((ball) => ball.seq > Number(since))
    return Response.json({ balls, oldestSeq: server.balls[0]?.seq ?? 0, latestSeq })
  })
}

/** Stores a ball without sending it. */
export function bowl(changes: Partial<Ball> = {}): Ball {
  const ball = makeBall((server.balls.at(-1)?.seq ?? 0) + 1, changes)
  server.balls.push(ball)
  return ball
}
