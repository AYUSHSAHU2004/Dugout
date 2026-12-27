import { useEffect, useState } from 'react'
import { type ApiError, getBalls } from '../api'
import { matchesOf, type Match } from './insights'

/** What the insights are about. */
export type Subject = { kind: 'player' | 'team'; name: string }

export type InsightsState = ReturnType<typeof useInsights>

/**
 * Which insights are open, and the matches behind them. Up to 3000 balls are loaded once, when a fan opens insights
 * for the first time. They stay as they are until the page is loaded again.
 */
export function useInsights(matchId: string, offline: boolean) {
  const [subject, setSubject] = useState<Subject | null>(null)
  const [wanted, setWanted] = useState(false) // Stays true after closing, so that the answer is not thrown away.
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [tries, setTries] = useState(0)
  const missing = wanted && matches === null

  useEffect(() => {
    if (!missing || offline) return
    let ignore = false
    setError(null)
    getBalls(matchId, 0).then(
      (answer) => {
        if (!ignore) setMatches(matchesOf(answer.balls))
      },
      (e: ApiError) => {
        if (!ignore) setError(e)
      },
    )
    return () => {
      ignore = true
    }
  }, [matchId, missing, offline, tries])

  return {
    subject,
    matches,
    error,
    open(newSubject: Subject) {
      setSubject(newSubject)
      setWanted(true)
    },
    close: () => setSubject(null),
    retry: () => setTries(tries + 1),
  }
}
