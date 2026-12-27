import { useEffect, useRef, useState } from 'react'
import type { Ball } from '../types'
import { catchUpOf, type CatchUp } from './catchUp'
import { loadLastSeen, saveLastSeen } from './lastSeen'
import type { Status } from './useMatchSocket'

/**
 * What a fan missed, once they are back and every missed ball is here. "Away" means that the page is not open,
 * is hidden, or has no connection. The next time away can bring a new card, which replaces the old one.
 */
export function useCatchUp(matchId: string, balls: Ball[], status: Status) {
  const [catchUp, setCatchUp] = useState<CatchUp | null>(null)
  const visible = useVisible()
  const away = useRef(true)
  const lastSeen = useRef<Ball | null>(null)

  useEffect(() => {
    // The status is "live" again only after the last missed ball. If the connection breaks before that,
    // lastSeen stays where it was, so the next try still counts from there.
    if (status !== 'live' || !visible) {
      away.current = true
      return
    }
    const newest = balls.at(-1)
    if (!newest) return
    if (away.current) {
      away.current = false
      const from = lastSeen.current ?? loadLastSeen(matchId)
      const found = from && catchUpOf(from, balls)
      if (found) setCatchUp(found)
    }
    lastSeen.current = newest
    saveLastSeen(newest)
  }, [matchId, balls, status, visible])

  return { catchUp, close: () => setCatchUp(null) }
}

export function useVisible() {
  const [visible, setVisible] = useState(document.visibilityState !== 'hidden')
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])
  return visible
}
