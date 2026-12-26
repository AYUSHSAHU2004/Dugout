import { useEffect, useRef, useState } from 'react'
import { ApiError, ask } from '../api'
import type { AskAnswer } from '../types'
import { MAX_LENGTH, lengthOf } from './useChat'
import { useCountdown } from './useCountdown'

const MAX_KEPT = 30

/** Without an answer and without an error, the question is still on its way. */
export type Asked = { id: number; question: string; answer?: AskAnswer; error?: string }

export type Ask = ReturnType<typeof useAsk>

/** The questions of this browser tab, newest first. They are also there after a reload or a login. */
export function useAsk(matchId: string, token: string | undefined) {
  const storageKey = `asked-${matchId}`
  const [asked, setAsked] = useState<Asked[]>(() => JSON.parse(sessionStorage.getItem(storageKey) ?? '[]'))
  const [draft, setDraft] = useState('')
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null) // Why the server did not take the question.
  const wait = useCountdown(() => setProblem(null))
  const lastId = useRef(asked[0]?.id ?? 0)

  useEffect(() => {
    sessionStorage.setItem(storageKey, JSON.stringify(asked.filter((one) => one.answer)))
  }, [storageKey, asked])

  const length = lengthOf(draft)
  const canAsk = !asking && !wait.active
  const canSend = canAsk && length > 0 && length <= MAX_LENGTH

  async function send(question: string) {
    const id = ++lastId.current
    const finish = (result: Partial<Asked>) =>
      setAsked((known) => known.map((one) => (one.id === id ? { ...one, ...result } : one)))
    setAsking(true)
    setAsked((known) => [{ id, question }, ...known].slice(0, MAX_KEPT))
    try {
      finish({ answer: await ask(matchId, question, token) })
    } catch (e) {
      const error = e as ApiError
      if (error.status === 429) {
        // The question was not taken, so it goes back into the field.
        setAsked((known) => known.filter((one) => one.id !== id))
        setDraft(question)
        setProblem(error.message)
        wait.start(error.retryAfter ?? 60)
      } else {
        finish({ error: error.message })
      }
    } finally {
      setAsking(false)
    }
  }

  return {
    asked, draft, length, asking, canAsk, canSend, problem, secondsLeft: wait.secondsLeft,
    edit: setDraft,
    sendDraft: () => {
      if (!canSend) return
      setDraft('')
      send(draft.trim())
    },
    suggest: (question: string) => {
      if (canAsk) send(question)
    },
    retry: (failed: Asked) => {
      if (!canAsk) return
      setAsked((known) => known.filter((one) => one.id !== failed.id))
      send(failed.question)
    },
  }
}
