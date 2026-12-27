import { useEffect, useState } from 'react'
import { type ApiError, getPulse } from '../api'
import type { OverRef, Pulse } from '../types'
import { sameOver } from './ballText'

export type PulseState = ReturnType<typeof usePulse>

/**
 * How all fans picked for the newest over that has started. The picks of such an over never change, so this asks
 * once for each over, and only while the Predict tab is open. After an error it asks again on a reconnect or a tap.
 */
export function usePulse(matchId: string, over: OverRef | undefined, visible: boolean, connections: number) {
  const [answer, setAnswer] = useState<Pulse | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [tries, setTries] = useState(0)
  // While the answer for a new over is on its way, the one of the over before must not be shown for it.
  const pulse = answer && over && sameOver(answer, over) ? answer : null
  const missing = pulse === null

  useEffect(() => {
    setError(null)
    if (!over || !visible || connections === 0 || !missing) return
    let ignore = false
    getPulse(matchId, over).then(
      (newAnswer) => {
        if (!ignore) setAnswer(newAnswer)
      },
      (e: ApiError) => {
        // A 409 means that the server is already in the next match. Its first ball is on the way and asks again.
        if (!ignore && e.status !== 409) setError(e)
      },
    )
    return () => {
      ignore = true
    }
  }, [matchId, over?.run, over?.innings, over?.over, visible, connections, missing, tries])

  return { pulse, error, retry: () => setTries(tries + 1) }
}
