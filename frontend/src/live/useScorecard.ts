import { useEffect, useState } from 'react'
import { ApiError, getMatch } from '../api'
import type { Ball, MatchDetails } from '../types'
import { changesScorecard } from './ballText'

/**
 * The full scorecard. It comes with every new connection (fromSocket), and is loaded again
 * after every over, wicket and win. Between those moments the last one stays on screen.
 * The first ball of an over also loads it, because from then on the server names a new nextPrediction.
 */
export function useScorecard(matchId: string, balls: Ball[], fromSocket: MatchDetails | null) {
  const [details, setDetails] = useState<MatchDetails | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [tries, setTries] = useState(0)

  useEffect(() => setDetails(fromSocket), [fromSocket])

  const refreshAfter = balls.findLast((ball) => changesScorecard(ball) || ball.ballInOver === 1)?.seq ?? 0
  const outdated = details !== null && details.match.lastSeq < refreshAfter

  useEffect(() => {
    if (!outdated) return
    let ignore = false
    getMatch(matchId).then(
      (answer) => {
        if (ignore) return
        setDetails(answer)
        setError(null)
      },
      (e) => {
        if (!ignore) setError(e)
      },
    )
    return () => {
      ignore = true
    }
  }, [matchId, outdated, refreshAfter, tries])

  // The effect above runs after the first draw, so fall back to what the socket gave us.
  return { details: details ?? fromSocket, error: outdated ? error : null, retry: () => setTries(tries + 1) }
}
