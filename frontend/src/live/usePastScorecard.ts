import { useEffect, useState } from 'react'
import { ApiError, getScorecardAt } from '../api'
import type { MatchDetails } from '../types'

const STOPPED_AFTER_MS = 300 // A slider that has not moved for this long counts as stopped.

/** The scorecard after the ball seq. While another one loads, details is still the one before. null loads nothing. */
export function usePastScorecard(matchId: string, seq: number | null, offline: boolean) {
  const [details, setDetails] = useState<MatchDetails | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    setError(null)
    if (seq === null || offline || details?.match.lastSeq === seq) return
    let ignore = false
    const timer = setTimeout(() => {
      getScorecardAt(matchId, seq).then(
        (answer) => {
          if (!ignore) setDetails(answer)
        },
        (e) => {
          if (!ignore) setError(e)
        },
      )
    }, STOPPED_AFTER_MS)
    // Runs as soon as the slider moves on. So an answer for an older position is ignored, however late it comes.
    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [matchId, seq, offline, tries])

  return { details, error, retry: () => setTries(tries + 1) }
}
