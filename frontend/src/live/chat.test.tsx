import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { ChatMessage } from '../types'
import ChatPanel from './ChatPanel'
import Tabs from './Tabs'
import { merge, refill, useChat } from './useChat'

const ME = 5

/** What the fake server answers, and every message it got. */
let history: ChatMessage[]
let historyFails: boolean
let postAnswer: (text: string) => Response | Promise<Response>
let posted: string[]
const onExpired = vi.fn()

beforeEach(() => {
  history = []
  historyFails = false
  posted = []
  onExpired.mockClear()
  postAnswer = (text) => Response.json(makeMessage(100 + posted.length, { userId: ME, text }), { status: 201 })
  // jsdom has no layout, so nothing ever changes its size.
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  vi.stubGlobal('fetch', async (_: string, options: RequestInit) => {
    if (options.method === 'POST') {
      const { text } = JSON.parse(options.body as string)
      posted.push(text)
      return postAnswer(text)
    }
    if (historyFails) throw new TypeError('Failed to fetch')
    return Response.json({ messages: history })
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function makeMessage(id: number, changes: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id, matchId: 'demo', userId: 9, name: 'Asha', text: `message ${id}`, createdAt: '2026-01-01T10:00:00Z', ...changes,
  }
}

const makeMessages = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => makeMessage(from + i))

type PageProps = {
  userId?: number
  connections?: number
  live?: ChatMessage[]
  visible?: boolean
  offline?: boolean
}

function Page({ userId, connections = 1, live = [], visible = true, offline = false }: PageProps) {
  const chat = useChat('demo', userId ? 'token' : undefined, userId, connections, live, visible, onExpired)
  return (
    <>
      <Tabs tabs={['Feed', 'Chat']} selected={visible ? 'Chat' : 'Feed'} unreadChat={chat.unread} onSelect={() => {}} />
      {visible && <ChatPanel matchId="demo" chat={chat} userId={userId} offline={offline} />}
    </>
  )
}

const settle = () => act(async () => {})

async function open(props: PageProps = { userId: ME }) {
  const page = render(<Page {...props} />)
  await settle()
  return (changes: PageProps) => {
    page.rerender(<Page {...props} {...changes} />)
    return settle()
  }
}

const field = () => screen.getByLabelText<HTMLInputElement>('Your message')
const texts = () => screen.getAllByRole('listitem').map((item) => item.querySelector('[dir=auto]')!.textContent)
const chatTab = () => screen.getByRole('tab', { name: /Chat/ }).textContent

async function say(text: string) {
  fireEvent.change(field(), { target: { value: text } })
  // Pressing Enter in a form with a submit button does exactly this.
  fireEvent.submit(field().form!)
  await settle()
}

test('without a login the chat can be read, and a link leads back to it', async () => {
  history = makeMessages(1, 2)
  await open({})
  expect(texts()).toEqual(['message 1', 'message 2'])
  expect(screen.queryByLabelText('Your message')).toBeNull()
  const link = screen.getByRole('link', { name: 'Log in to join the chat' })
  expect(link.getAttribute('href')).toBe('/login?match=demo&tab=chat')
})

test('it shows loading, empty, and an error that can be tried again', async () => {
  const page = render(<Page userId={ME} />)
  expect(screen.getByRole('status').textContent).toBe('Loading the chat')
  await settle()
  expect(screen.getByText(/Nobody has said anything yet/)).toBeTruthy()
  page.unmount()

  historyFails = true
  await open()
  expect(screen.getByRole('alert').textContent).toContain('Could not load the chat')
  historyFails = false
  history = makeMessages(1, 1)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await settle()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(texts()).toEqual(['message 1'])
})

test('my message is sent, marked, and shown once although it also comes over the WebSocket', async () => {
  history = makeMessages(1, 1)
  const update = await open()
  await say('  What a shot  ')
  expect(posted).toEqual(['What a shot'])
  expect(field().value).toBe('')
  await update({ live: [makeMessage(101, { userId: ME, name: 'Me', text: 'What a shot' }), makeMessage(102)] })
  expect(texts()).toEqual(['message 1', 'What a shot', 'message 102'])
  expect(screen.getAllByText('You')).toHaveLength(1)
})

test('while a message is on its way, Enter does not send it again', async () => {
  let answer = (_: Response) => {}
  postAnswer = () => new Promise((resolve) => (answer = resolve))
  await open()
  await say('once')
  fireEvent.submit(field().form!)
  expect(screen.getByRole('button', { name: 'Sending' })).toBeTruthy()
  await act(async () => answer(Response.json(makeMessage(101, { userId: ME }), { status: 201 })))
  expect(posted).toEqual(['once'])
})

test('HTML in a message or a name is only text', async () => {
  const text = '<script>alert(1)</script><img src=x onerror=alert(2)>'
  history = [makeMessage(1, { text, name: '<b>Bold</b>' })]
  await open()
  expect(texts()).toEqual([text])
  expect(screen.getByText('<b>Bold</b>')).toBeTruthy()
  expect(document.querySelector('script, img, b')).toBeNull()
})

test('a blocked message is explained and the text is kept', async () => {
  postAnswer = () => Response.json({ error: 'MESSAGE_BLOCKED', message: 'Looks abusive.' }, { status: 422 })
  await open()
  await say('something rude')
  expect(screen.getByRole('alert').textContent).toBe('Looks abusive.')
  expect(field().value).toBe('something rude')
  fireEvent.change(field(), { target: { value: 'something nice' } })
  expect(screen.queryByRole('alert')).toBeNull()
})

test('after a 429 there is a countdown, and then the kept text can be sent', async () => {
  vi.useFakeTimers()
  postAnswer = () =>
    Response.json({ error: 'RATE_LIMITED', message: 'Too fast.' }, { status: 429, headers: { 'Retry-After': '3' } })
  await open()
  await say('sixth')
  expect(screen.getByRole('alert').textContent).toBe('Too fast.')
  expect(screen.getByRole('button', { name: 'Wait 3 s' })).toBeTruthy()
  await act(() => vi.advanceTimersByTimeAsync(1100))
  expect(screen.getByRole('button', { name: 'Wait 2 s' })).toBeTruthy()

  // Editing does not end the waiting time.
  await say('sixth!')
  expect(posted).toEqual(['sixth'])
  await act(() => vi.advanceTimersByTimeAsync(2100))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(field().value).toBe('sixth!')

  postAnswer = (text) => Response.json(makeMessage(101, { userId: ME, text }), { status: 201 })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await settle()
  expect(posted).toEqual(['sixth', 'sixth!'])
})

test('the counter counts an emoji as one, and a text that is too long is not sent', async () => {
  await open()
  fireEvent.change(field(), { target: { value: '🏏'.repeat(300) } })
  expect(screen.getByText('300 of 300 characters')).toBeTruthy()
  await say('x'.repeat(301))
  expect(screen.getByText(/301 of 300 characters/)).toBeTruthy()
  await say('   ')
  expect(posted).toEqual([])
})

test('offline the text stays in the field, and can be sent afterwards', async () => {
  const update = await open({ userId: ME, offline: true })
  await say('hello')
  expect(posted).toEqual([])
  expect(field().value).toBe('hello')
  expect(screen.getByText('You are offline. The chat needs internet. Your text stays here.')).toBeTruthy()
  await update({ offline: false })
  fireEvent.submit(field().form!)
  await settle()
  expect(posted).toEqual(['hello'])
})

test('offline a guest reads that the chat needs internet', async () => {
  const update = await open({ connections: 0, offline: true })
  expect(screen.getByText('You are offline. The chat needs internet.')).toBeTruthy()
  expect(screen.queryByRole('link')).toBeNull()
  await update({ offline: false })
  expect(screen.getByRole('link', { name: 'Log in to join the chat' })).toBeTruthy()
})

test('the reason why a message was refused belongs to the field', async () => {
  postAnswer = () => Response.json({ error: 'MESSAGE_BLOCKED', message: 'Looks abusive.' }, { status: 422 })
  await open()
  await say('something rude')
  expect(field().getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id)
})

test('an expired login is reported and the text is kept', async () => {
  postAnswer = () => Response.json({ error: 'UNAUTHORIZED', message: 'Log in.' }, { status: 401 })
  await open()
  await say('hello')
  expect(onExpired).toHaveBeenCalledTimes(1)
  expect(field().value).toBe('hello')
})

test('the tab counts new messages of others until the chat is opened', async () => {
  history = makeMessages(1, 50)
  const update = await open({ userId: ME, visible: false })
  expect(chatTab()).toBe('Chat') // What was said before the page was opened is not new.
  const live = [makeMessage(51), makeMessage(52, { userId: ME }), makeMessage(53)]
  await update({ live })
  expect(chatTab()).toBe('Chat2 unread')
  await update({ live, visible: true })
  expect(chatTab()).toBe('Chat')
  await update({ live, visible: false })
  expect(chatTab()).toBe('Chat')
})

test('after a reconnect the missed messages are filled in once', async () => {
  history = makeMessages(1, 3)
  const update = await open()
  await update({ live: [makeMessage(4)] })
  history = makeMessages(1, 6)
  await update({ live: [makeMessage(4)], connections: 2 })
  expect(texts()).toEqual(makeMessages(1, 6).map((message) => message.text))
})

test('messages are kept in order, once each, and at most 200', () => {
  expect(merge(makeMessages(1, 150), makeMessages(100, 260)).map((message) => message.id)).toEqual(
    makeMessages(61, 260).map((message) => message.id),
  )
})

test('if more was missed than the server returns, the old part is dropped instead of hiding the hole', () => {
  const ids = (messages: ChatMessage[]) => messages.map((message) => message.id)
  expect(ids(refill(makeMessages(1, 10), makeMessages(51, 100)))).toEqual(ids(makeMessages(51, 100)))
  expect(ids(refill(makeMessages(1, 60), makeMessages(51, 100)))).toEqual(ids(makeMessages(1, 100)))
})

test('new messages do not move the list while the fan reads older ones', async () => {
  history = makeMessages(1, 20)
  const update = await open()
  const list = screen.getByRole('list', { name: /Chat messages/ })
  Object.defineProperties(list, {
    scrollHeight: { value: 1000, configurable: true },
    clientHeight: { value: 300, configurable: true },
  })

  list.scrollTop = 200
  fireEvent.scroll(list)
  await update({ live: makeMessages(21, 22) })
  expect(list.scrollTop).toBe(200)
  fireEvent.click(screen.getByRole('button', { name: '2 new messages' }))
  expect(list.scrollTop).toBe(1000)
  expect(screen.queryByRole('button', { name: /new message/ })).toBeNull()

  // At the end the list follows, and so it does for a message of my own.
  list.scrollTop = 700
  fireEvent.scroll(list)
  await update({ live: makeMessages(21, 23) })
  expect(list.scrollTop).toBe(1000)
  list.scrollTop = 0
  fireEvent.scroll(list)
  await say('mine')
  expect(list.scrollTop).toBe(1000)
})
