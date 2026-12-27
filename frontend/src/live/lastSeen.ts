import type { Ball } from '../types'

const keyOf = (matchId: string) => `dugout.lastSeen.${matchId}`

/** The last ball that was on the screen of this device. null on the first visit. */
export function loadLastSeen(matchId: string): Ball | null {
  try {
    return JSON.parse(localStorage.getItem(keyOf(matchId)) ?? 'null')
  } catch {
    return null
  }
}

/** localStorage and not IndexedDB, because it is one ball only, and it is written before a closing page is gone. */
export function saveLastSeen(ball: Ball) {
  try {
    localStorage.setItem(keyOf(ball.matchId), JSON.stringify(ball))
  } catch {
    // Without it, only reopening the app has no card.
  }
}
