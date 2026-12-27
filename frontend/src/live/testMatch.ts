import type { Ball } from '../types'
import { makeBall } from './testServer'

/** Counts the score like the server does, so that a test can compare the sums with the stored score. */
function innings(run: number, firstSeq: number, number: number, target: number | null, balls: Partial<Ball>[]): Ball[] {
  const [battingTeam, batter, nonStriker, bowler] = number === 1 ? ['Team A', 'A1', 'A2', 'B7'] : ['Team B', 'B1', 'B2', 'A7']
  let runs = 0
  let wickets = 0
  let legalBalls = 0
  return balls.map((changes, i) => {
    const ball = makeBall(firstSeq + i, {
      run, innings: number, over: Math.floor(legalBalls / 6) + 1, ballInOver: i + 1, batter, nonStriker, bowler, ...changes,
    })
    ball.runs = ball.runsBat + ball.extras
    ball.legal = ball.extraType !== 'wide' && ball.extraType !== 'noball'
    runs += ball.runs
    if (ball.wicket) wickets++
    if (ball.legal) legalBalls++
    const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`
    ball.score = { battingTeam, runs, wickets, overs, runRate: 0, target, ...changes.score }
    return ball
  })
}

/** Team A bats first, Team B chases. Each innings ends with its last ball, as if it were ball 120. */
export function makeMatch(run: number, firstSeq: number, first: Partial<Ball>[], second: Partial<Ball>[]): Ball[] {
  const a = innings(run, firstSeq, 1, null, first)
  const target = a[a.length - 1].score.runs + 1
  const b = innings(run, firstSeq + a.length, 2, target, second)
  for (const balls of [a, b]) {
    const last = balls[balls.length - 1].score
    if (last.wickets < 10) last.overs = '20.0'
  }
  return [...a, ...b]
}

export const hit = (runsBat: number, changes: Partial<Ball> = {}): Partial<Ball> => ({ runsBat, ...changes })
export const extra = (extraType: Ball['extraType'], extras: number, runsBat = 0): Partial<Ball> => ({ extraType, extras, runsBat })
export const out = (kind: string, playerOut = 'A1', changes: Partial<Ball> = {}): Partial<Ball> => ({
  runsBat: 0, wicket: { playerOut, kind, fielder: null }, ...changes,
})
export const times = (count: number, ball: Partial<Ball>): Partial<Ball>[] => Array.from({ length: count }, () => ball)
