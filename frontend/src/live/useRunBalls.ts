import { useEffect, useState } from 'react'
import { ApiError, getBalls } from '../api'
import type { Ball, MatchDetails } from '../types'

/**
 * All balls of the current run, oldest first, or null until they are here. The live feed (balls) has only the
 * newest ones, so the older ones are loaded once.
 */
export function useRunBalls(matchId: string, balls: Ball[], details: MatchDetails, offline: boolean) {
  const [older, setOlder] = useState<Ball[]>([])
  const [error, setError] = useState<ApiError | null>(null)
  const [tries, setTries] = useState(0)

  const run = balls.at(-1)?.run
  const all = [...older.filter((ball) => ball.seq < balls[0].seq), ...balls].filter((ball) => ball.run === run)
  const complete = startsAtFirstBall(all) && all[all.length - 1].seq - all[0].seq === all.length - 1

  useEffect(() => {
    if (run === undefined || complete || offline) return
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
  }, [matchId, run, complete, offline, tries])

  return { runBalls: complete ? all : null, error, retry: () => setTries(tries + 1) }
}

function startsAtFirstBall([first]: Ball[]): boolean {
  return first !== undefined && first.innings === 1 && first.over === 1 && first.ballInOver === 1
}

/** The run cannot have more balls than this, because a ball that is not legal always brings at least 1 extra. */
function mostBalls(details: MatchDetails): number {
  return details.scorecard.reduce((sum, card) => {
    const [overs, balls] = card.overs.split('.').map(Number)
    return sum + overs * 6 + balls + card.extras
  }, 0)
}
