import { useEffect, useRef, useState } from 'react'
import { ApiError, getLeaderboard } from '../api'
import type { LeaderboardRow } from '../types'

/** me is the fan's own row as fetched. The broadcasts do not contain it, so they set it to null. */
type Board = { rows: LeaderboardRow[]; me: LeaderboardRow | null }

export type LeaderboardState = ReturnType<typeof useLeaderboard>

/** Fetched once per connection. In between, every scored over brings a new one over the WebSocket. */
export function useLeaderboard(
  matchId: string,
  token: string | undefined,
  connections: number,
  broadcast: LeaderboardRow[] | null,
) {
  const [board, setBoard] = useState<Board | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [tries, setTries] = useState(0)
  const newestBroadcast = useRef(broadcast)

  useEffect(() => {
    newestBroadcast.current = broadcast
    if (broadcast === null) return
    setBoard({ rows: broadcast, me: null })
    setError(null)
  }, [broadcast])

  useEffect(() => {
    if (connections === 0) return
    let ignore = false
    const before = newestBroadcast.current
    getLeaderboard(matchId, token).then(
      (answer) => {
        if (ignore) return
        // If an over was scored while we waited, this answer may be the older one.
        const overtaken = newestBroadcast.current !== before
        setBoard({ rows: overtaken ? newestBroadcast.current! : answer.leaderboard, me: answer.me ?? null })
        setError(null)
      },
      (e) => {
        if (!ignore) setError(e)
      },
    )
    return () => {
      ignore = true
    }
  }, [matchId, token, connections, tries])

  return { board, error, retry: () => setTries(tries + 1) }
}
