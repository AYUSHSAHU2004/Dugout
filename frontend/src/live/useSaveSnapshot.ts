import { useEffect, useRef } from 'react'
import type { Ball, MatchDetails } from '../types'
import { SAVED_BALLS, saveSnapshot } from './snapshot'
import type { Status } from './useMatchSocket'

/**
 * Saves the match for a visit without a network. A new scorecard comes after every over and every wicket,
 * so that is the moment to save. The balls since then are saved when the connection breaks or the page is hidden.
 */
export function useSaveSnapshot(
  matchId: string,
  details: MatchDetails | null,
  balls: Ball[],
  updatedAt: number,
  status: Status,
) {
  const save = useRef(() => {})

  // After every draw, so that it always saves the newest values.
  useEffect(() => {
    save.current = () => {
      // While catching up, the scorecard is already newer than the balls.
      if (details === null || status === 'catching up') return
      saveSnapshot({ matchId, updatedAt, details, balls: balls.slice(-SAVED_BALLS) })
    }
  })

  useEffect(() => save.current(), [details, status])

  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') save.current()
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])
}
