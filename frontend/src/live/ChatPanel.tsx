import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import ErrorBox from '../ErrorBox'
import { Link } from '../router'
import type { ChatMessage } from '../types'
import { MAX_LENGTH, type Chat } from './useChat'

const AT_END_PX = 40

type Props = { matchId: string; chat: Chat; userId: number | undefined; offline: boolean }

export default function ChatPanel({ matchId, chat, userId, offline }: Props) {
  return (
    // As high as the space that is left on the screen, so the input is always visible and only the list scrolls.
    // The 6 rem are the bar with the logo and the line above the chat. A wide screen has the tabs there too.
    <section
      aria-label="Fan chat"
      className="flex h-[calc(100dvh-var(--header-height)-7rem-env(safe-area-inset-bottom))] min-h-72 flex-col lg:h-[calc(100dvh-var(--header-height)-10rem)]"
    >
      {chat.loadError && (
        <ErrorBox text={`Could not load the chat. ${chat.loadError.message}`} onRetry={chat.reload} />
      )}
      {chat.messages.length > 0 ? (
        <Messages messages={chat.messages} userId={userId} />
      ) : (
        <div className="flex flex-1 items-center justify-center text-center text-haze">
          {chat.loaded ? (
            <p>Nobody has said anything yet. Be the first!</p>
          ) : (
            !chat.loadError && (
              <p role="status">{offline ? 'The chat loads when you are back.' : 'Loading the chat'}</p>
            )
          )}
        </div>
      )}
      {userId === undefined && offline ? (
        <p className="pt-3 text-center text-sm text-haze">You are offline. The chat needs internet.</p>
      ) : userId === undefined ? (
        <Link
          to={`/login?match=${encodeURIComponent(matchId)}&tab=chat`}
          className="mt-3 flex h-12 shrink-0 items-center justify-center rounded-lg bg-ball font-bold text-ink"
        >
          Log in to join the chat
        </Link>
      ) : (
        <Composer chat={chat} offline={offline} />
      )}
    </section>
  )
}

function Messages({ messages, userId }: { messages: ChatMessage[]; userId: number | undefined }) {
  const list = useRef<HTMLOListElement>(null)
  const atEnd = useRef(true)
  const newest = messages[messages.length - 1]
  const [seenUpTo, setSeenUpTo] = useState(newest.id)
  const below = messages.filter((message) => message.id > seenUpTo).length

  function scrollToEnd() {
    list.current!.scrollTop = list.current!.scrollHeight
    atEnd.current = true
    setSeenUpTo(newest.id)
  }

  // Follows the talk only if the fan is at the end of it, or has just sent something.
  useLayoutEffect(() => {
    const justSent = newest.id > seenUpTo && newest.userId === userId
    if (atEnd.current || justSent) scrollToEnd()
  }, [messages])

  // The list gets lower when an error appears below it or the phone shows its keyboard. Stay at the end then.
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (atEnd.current) list.current!.scrollTop = list.current!.scrollHeight
    })
    observer.observe(list.current!)
    return () => observer.disconnect()
  }, [])

  function onScroll() {
    const { scrollHeight, scrollTop, clientHeight } = list.current!
    atEnd.current = scrollHeight - scrollTop - clientHeight < AT_END_PX
    if (atEnd.current) setSeenUpTo(newest.id)
  }

  return (
    <div className="relative min-h-0 flex-1">
      <ol
        ref={list}
        onScroll={onScroll}
        // Not role="log": screen readers would then read out every new message, and in a busy chat that never ends.
        aria-label="Chat messages, newest last"
        tabIndex={0}
        className="flex h-full flex-col gap-2 overflow-y-auto overscroll-contain py-2 pr-2 focus-visible:-outline-offset-3"
      >
        {messages.map((message) => (
          <Message key={message.id} message={message} mine={message.userId === userId} />
        ))}
      </ol>
      {below > 0 && (
        <button
          type="button"
          onClick={scrollToEnd}
          className="absolute bottom-2 left-1/2 h-11 -translate-x-1/2 rounded-full bg-light px-5 text-sm font-bold whitespace-nowrap text-ink shadow-lg"
        >
          {below === 1 ? '1 new message' : `${below} new messages`}
        </button>
      )}
    </div>
  )
}

/** React puts name and text into the page as plain text, so HTML in them is only shown and never runs. */
function Message({ message, mine }: { message: ChatMessage; mine: boolean }) {
  const time = new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return (
    <li
      className={`max-w-[85%] rounded-lg border px-3 py-2 ${
        mine ? 'self-end border-ball bg-ball/10' : 'self-start border-line bg-panel'
      }`}
    >
      <p className="flex items-baseline justify-between gap-3 text-xs text-haze">
        <bdi className="min-w-0 truncate font-bold text-light">{mine ? 'You' : message.name}</bdi>
        <time dateTime={message.createdAt} className="shrink-0 tabular-nums">
          {time}
        </time>
      </p>
      <p dir="auto" className="mt-0.5 wrap-anywhere">
        {message.text}
      </p>
    </li>
  )
}

function Composer({ chat, offline }: { chat: Chat; offline: boolean }) {
  const tooLong = chat.length > MAX_LENGTH
  const input = useRef<HTMLInputElement>(null)

  // The keyboard of a phone takes the lower half of the screen. When it opens, bring the input above it.
  useEffect(() => {
    const screen = window.visualViewport
    if (!screen) return
    const onResize = () => {
      if (document.activeElement === input.current) input.current?.scrollIntoView({ block: 'center' })
    }
    screen.addEventListener('resize', onResize)
    return () => screen.removeEventListener('resize', onResize)
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!offline) chat.send()
  }

  return (
    <form onSubmit={submit} className="shrink-0 pt-3">
      {chat.problem && (
        <p id="chat-problem" role="alert" className="mb-2 rounded-lg border border-ball px-3 py-2 text-sm">
          {chat.problem}
        </p>
      )}
      <div className="flex gap-2">
        {/* readOnly instead of disabled while sending, because a disabled field loses the keyboard focus. */}
        <input
          ref={input}
          type="text"
          aria-label="Your message"
          aria-describedby={chat.problem ? 'chat-problem chat-counter' : 'chat-counter'}
          aria-invalid={tooLong}
          placeholder="Talk about the match"
          autoComplete="off"
          enterKeyHint="send"
          value={chat.draft}
          readOnly={chat.sending}
          onChange={(event) => chat.edit(event.target.value)}
          className={`h-12 min-w-0 flex-1 rounded-lg border bg-panel px-3 text-base ${
            tooLong ? 'border-2 border-ball' : 'border-haze'
          }`}
        />
        <button
          type="submit"
          aria-disabled={!chat.canSend || offline}
          className="h-12 min-w-24 shrink-0 rounded-lg bg-ball px-3 font-bold text-ink tabular-nums aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
        >
          {chat.secondsLeft > 0 ? `Wait ${chat.secondsLeft} s` : chat.sending ? 'Sending' : 'Send'}
        </button>
      </div>
      <p id="chat-counter" className={`mt-1 text-xs tabular-nums ${tooLong ? 'font-bold text-ball' : 'text-haze'}`}>
        {offline ? 'You are offline. The chat needs internet. Your text stays here.' : `${chat.length} of ${MAX_LENGTH} characters`}
        {!offline && tooLong && '. Please make it shorter.'}
      </p>
    </form>
  )
}
