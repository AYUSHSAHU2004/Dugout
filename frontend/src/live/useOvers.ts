import { useEffect, useState } from 'react'
import { ApiError, getOvers } from '../api'
import type { Ball, OversAnswer } from '../types'
import { changesCharts } from './ballText'

/** The overs of the current run. Loaded at the start, after every over, and after a reconnect. */
export function useOvers(matchId: string, balls: Ball[], connections: number) {
  const [answer, setAnswer] = useState<OversAnswer | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [tries, setTries] = useState(0)

  const refreshAfter = balls.findLast(changesCharts)?.seq ?? 0

  useEffect(() => {
    let ignore = false
    setError(null)
    getOvers(matchId).then(
      (newest) => {
        if (!ignore) setAnswer(newest)
      },
      (e) => {
        if (!ignore) setError(e)
      },
    )
    return () => {
      ignore = true
    }
  }, [matchId, refreshAfter, connections, tries])

  return { answer, error, retry: () => setTries(tries + 1) }
}
