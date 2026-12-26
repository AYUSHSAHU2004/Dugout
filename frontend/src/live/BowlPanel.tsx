import { useState } from 'react'
import { ApiError, simulate } from '../api'
import type { Session } from '../types'
import { labelOf } from './ballText'

type Props = { matchId: string; session: Session; onExpired: () => void }

/** Only shown to the admin. The server checks the role again on every request. */
export default function BowlPanel({ matchId, session, onExpired }: Props) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function bowl(count: number) {
    setBusy(true)
    setMessage('')
    try {
      // The new balls reach the feed over the WebSocket, like all others.
      const { balls } = await simulate(matchId, count, session.token)
      setMessage(count === 1 ? `Bowled: ${labelOf(balls[0])}.` : `Bowled ${balls.length} balls.`)
    } catch (e) {
      if ((e as ApiError).status === 401) onExpired()
      else setMessage((e as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Admin" className="mt-4 rounded-lg border border-line bg-panel p-4">
      <h2 className="font-bold">Bowl in this match</h2>
      <div className="mt-3 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => bowl(1)}
          className="h-11 rounded-lg bg-ball px-5 font-bold text-ink disabled:opacity-60"
        >
          Bowl a ball
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => bowl(6)}
          className="h-11 rounded-lg border border-haze px-5 font-bold disabled:opacity-60"
        >
          Bowl 6 balls
        </button>
      </div>
      <p role="status" className="mt-3 min-h-6 text-sm text-haze">
        {busy ? 'Bowling' : message}
      </p>
    </section>
  )
}
