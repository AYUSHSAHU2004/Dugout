import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { AskAnswer } from '../types'
import AskPanel from './AskPanel'
import { useAsk } from './useAsk'

const ANSWER: AskAnswer = {
  answer: 'Lou Maple is the top scorer in this match with 15 runs from 5 balls. As of 1.3 overs, innings 2.',
  grounded: true, intent: 'TOP_SCORER', asOfSeq: 77,
}
const REFUSAL: AskAnswer = { answer: "That isn't in it.", grounded: false, intent: 'UNSUPPORTED', asOfSeq: 77 }

let posted: string[]
let reply: () => Response | Promise<Response>

beforeEach(() => {
  posted = []
  reply = () => Response.json(ANSWER)
  sessionStorage.clear()
  vi.stubGlobal('fetch', async (_: string, options: RequestInit) => {
    posted.push(JSON.parse(options.body as string).question)
    return reply()
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function Page({ matchId = 'demo', offline = false }) {
  return <AskPanel ask={useAsk(matchId, undefined)} offline={offline} />
}

const field = () => screen.getByLabelText<HTMLInputElement>('Your question')
const status = () => screen.getByRole('status').textContent
const settle = () => act(async () => {})

async function ask(question: string) {
  fireEvent.change(field(), { target: { value: question } })
  fireEvent.submit(field().form!)
  await settle()
}

test('shows the answer with its "as of" label and reads it out', async () => {
  render(<Page />)
  await ask('  top scorer? ')
  expect(posted).toEqual(['top scorer?'])
  expect(field().value).toBe('')
  screen.getByText('Lou Maple is the top scorer in this match with 15 runs from 5 balls.')
  screen.getByText('As of 1.3 overs, innings 2 (ball 77)')
  expect(screen.queryByText('Not answered')).toBeNull()
  expect(status()).toBe(ANSWER.answer)
})

test('a refusal says that it is not an answer', async () => {
  reply = () => Response.json(REFUSAL)
  render(<Page />)
  await ask('who will win')
  screen.getByText('Not answered')
  expect(screen.queryByText(/ball 77/)).toBeNull()
  expect(status()).toBe(REFUSAL.answer)
})

test('there are 5 suggestions, and a tap asks one', async () => {
  render(<Page />)
  const chips = screen.getByRole('list', { name: 'Suggested questions' }).querySelectorAll('button')
  expect(chips).toHaveLength(5)
  fireEvent.click(chips[0])
  await settle()
  expect(posted).toEqual([chips[0].textContent])
})

test('while one question is on its way, no other is sent', async () => {
  let answer = (_: Response) => {}
  reply = () => new Promise((resolve) => (answer = resolve))
  render(<Page />)
  await ask('first')
  expect(status()).toBe('Looking it up')
  await ask('second')
  expect(posted).toEqual(['first'])
  expect(field().value).toBe('second')
  await act(async () => answer(Response.json(ANSWER)))
  expect(status()).toBe(ANSWER.answer)
})

test('after an error the same question can be tried again', async () => {
  reply = () => Response.json({ error: 'INTERNAL_ERROR', message: 'Something went wrong.' }, { status: 500 })
  render(<Page />)
  await ask('score')
  expect(screen.getByRole('alert').textContent).toContain('Something went wrong.')
  reply = () => Response.json(ANSWER)
  fireEvent.click(screen.getByText('Try again'))
  await settle()
  expect(posted).toEqual(['score', 'score'])
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getAllByRole('heading', { name: 'score' })).toHaveLength(1)
})

test('after a 429 the question is back in the field and the button counts down', async () => {
  vi.useFakeTimers()
  reply = () =>
    Response.json({ error: 'RATE_LIMITED', message: 'Please wait.' }, { status: 429, headers: { 'Retry-After': '3' } })
  render(<Page />)
  await ask('score')
  expect(field().value).toBe('score')
  expect(screen.queryByRole('heading', { name: 'score' })).toBeNull()
  screen.getByText('Wait 3 s')
  await ask('score')
  expect(posted).toHaveLength(1)
  await act(async () => vi.advanceTimersByTime(3250))
  screen.getByText('Ask')
  expect(screen.queryByRole('alert')).toBeNull()
})

test('offline nothing is sent, and the text says why', async () => {
  render(<Page offline />)
  await ask('score')
  fireEvent.click(screen.getByRole('button', { name: 'Who is the top scorer?' }))
  await settle()
  expect(posted).toEqual([])
  expect(field().value).toBe('score')
  screen.getByText('You are offline. Questions need internet. You can ask when you are back.')
})

test('a question longer than 300 characters is not sent', async () => {
  render(<Page />)
  await ask('x'.repeat(301))
  expect(posted).toEqual([])
  screen.getByText(/301 of 300 characters. Please make it shorter./)
})

test('the questions of this tab are still there after a reload, newest first', async () => {
  const page = render(<Page />)
  await ask('one')
  await ask('two')
  page.unmount()
  const again = render(<Page />)
  expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['two', 'one'])
  again.unmount()
  render(<Page matchId="sandbox" />)
  expect(screen.queryAllByRole('heading')).toHaveLength(0)
})
