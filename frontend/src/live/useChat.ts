import { useEffect, useRef, useState } from 'react'
import { ApiError, getChat, sendChat } from '../api'
import type { ChatMessage } from '../types'

const MAX_MESSAGES = 200
const HISTORY_SIZE = 50 // How many messages the server returns at most.
export const MAX_LENGTH = 300

/** Counts an emoji as one character, like the server does. */
export function lengthOf(text: string) {
  return [...text.trim()].length
}

/** Every message once, oldest first. The same message can come from the history, the WebSocket and our own POST. */
export function merge(known: ChatMessage[], added: ChatMessage[]): ChatMessage[] {
  const byId = new Map([...known, ...added].map((message) => [message.id, message]))
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-MAX_MESSAGES)
}

/** Like merge, for the history after a reconnect. */
export function refill(known: ChatMessage[], history: ChatMessage[]): ChatMessage[] {
  const first = history[0]
  // More messages were missed than the server returns. Showing the old ones would hide that some are missing.
  const hasHole = history.length === HISTORY_SIZE && !known.some((message) => message.id === first.id)
  return merge(hasHole ? known.filter((message) => message.id > first.id) : known, history)
}

export type Chat = ReturnType<typeof useChat>

/** live are the messages from the WebSocket, and visible says whether the fan is looking at the chat. */
export function useChat(
  matchId: string,
  token: string | undefined,
  userId: number | undefined,
  connections: number,
  live: ChatMessage[],
  visible: boolean,
  onExpired: () => void,
) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState<ApiError | null>(null)
  const [tries, setTries] = useState(0)
  const [readUpTo, setReadUpTo] = useState(0) // The id of the last message that is not new to the fan.
  // Kept here and not in the panel, so the text is still there after a look at another tab.
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null) // Why the last message was not sent.
  const [waitUntil, setWaitUntil] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const firstLoad = useRef(true)

  // Once when the page is connected, and after every reconnect, for the messages missed in between.
  useEffect(() => {
    if (connections === 0) return
    let ignore = false
    getChat(matchId).then(
      (answer) => {
        if (ignore) return
        setMessages((known) => refill(known, answer.messages))
        // What was said before the page was opened does not count as unread.
        if (firstLoad.current) setReadUpTo(answer.messages.at(-1)?.id ?? 0)
        firstLoad.current = false
        setLoaded(true)
        setLoadError(null)
      },
      (e) => {
        if (!ignore) setLoadError(e)
      },
    )
    return () => {
      ignore = true
    }
  }, [matchId, connections, tries])

  useEffect(() => {
    if (live.length > 0) setMessages((known) => merge(known, live))
  }, [live])

  const newestId = messages.at(-1)?.id ?? 0
  useEffect(() => {
    if (visible) setReadUpTo((id) => Math.max(id, newestId))
  }, [visible, newestId])

  // Counts down after a 429.
  useEffect(() => {
    if (waitUntil === 0) return
    const update = () => {
      const left = Math.ceil((waitUntil - Date.now()) / 1000)
      setSecondsLeft(Math.max(0, left))
      if (left <= 0) {
        setWaitUntil(0)
        setProblem(null)
      }
    }
    update()
    const timer = setInterval(update, 250)
    return () => clearInterval(timer)
  }, [waitUntil])

  const length = lengthOf(draft)
  const canSend = length > 0 && length <= MAX_LENGTH && !sending && waitUntil === 0

  async function send() {
    if (!token || !canSend) return
    setSending(true)
    setProblem(null)
    try {
      const saved = await sendChat(matchId, draft.trim(), token)
      setMessages((known) => merge(known, [saved]))
      setDraft('')
    } catch (e) {
      // The text stays in the field in all of these cases.
      const error = e as ApiError
      if (error.status === 401) onExpired()
      else setProblem(error.message)
      if (error.status === 429) setWaitUntil(Date.now() + (error.retryAfter ?? 10) * 1000)
    } finally {
      setSending(false)
    }
  }

  function edit(text: string) {
    setDraft(text)
    // The old complaint was about the old text. A waiting time still counts for the new one.
    if (waitUntil === 0) setProblem(null)
  }

  const unread = visible ? 0 : messages.filter((message) => message.id > readUpTo && message.userId !== userId).length

  return {
    messages, loaded, loadError, unread, draft, length, canSend, sending, problem, secondsLeft,
    edit, send, reload: () => setTries(tries + 1),
  }
}
