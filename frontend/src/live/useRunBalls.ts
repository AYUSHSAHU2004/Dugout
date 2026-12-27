import { useEffect, useState } from 'react'
import { ApiError, getBalls } from '../api'
import type { Ball, MatchDetails } from '../types'

/**
 * All balls of the current run, oldest first, or null until they are here. The live feed (balls) has only the
 * newest ones, so the older ones are loaded once, but not while paused (offline, or nobody needs them).
 */
export function useRunBalls(matchId: string, balls: Ball[], details: MatchDetails | null, paused: boolean) {
  const [older, setOlder] = useState<Ball[]>([])
  const [error, setError] = useState<ApiError | null>(null)
  const [tries, setTries] = useState(0)

  const run = balls.at(-1)?.run
  const all = [...older.filter((ball) => ball.seq < balls[0].seq), ...balls].filter((ball) => ball.run === run)
  const complete = isWhole(all)

  useEffect(() => {
    if (run === undefined || details === null || complete || paused) return
    let ignore = false
    setError(null)
    getBalls(matchId, Math.max(0, details.match.lastSeq - mostBalls(details))).then(
      (answer) => {
        if (!ignore) setOlder(answer.balls)
      },
      (e) => {
        if (!ignore) setError(e)
      },
    )
    return () => {
      ignore = true
    }
  }, [matchId, run, complete, paused, tries])

  // An answer that did not help is not waited for again.
  const loading = !complete && error === null && older.at(-1)?.run !== run
  return { runBalls: complete ? all : null, loading, error, retry: () => setTries(tries + 1) }
}

/** true if these balls of one run begin with its first ball and none is missing in between. */
export function isWhole(balls: Ball[]): boolean {
  const first = balls[0]
  if (first === undefined || first.innings !== 1 || first.over !== 1 || first.ballInOver !== 1) return false
  return balls[balls.length - 1].seq - first.seq === balls.length - 1
}

/** The run cannot have more balls than this, because a ball that is not legal always brings at least 1 extra. */
export function mostBalls(details: MatchDetails): number {
  return details.scorecard.reduce((sum, card) => {
    const [overs, balls] = card.overs.split('.').map(Number)
    return sum + overs * 6 + balls + card.extras
  }, 0)
}
