import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball } from '../types'
import AudioPanel from './AudioPanel'
import { nextItem, radioText } from './radio'
import { makeBall } from './testServer'
import { useAsk } from './useAsk'

const ANSWER = 'Team A are 23/1 after 1.3 overs. As of 1.3 overs, innings 1.'

/** Both fakes do nothing by themselves. Each test plays the browser and calls the events. */
class FakeRecognition {
  static all: FakeRecognition[] = []
  lang = ''
  onstart = () => {}
  onresult = (_: { results: { transcript: string }[][] }) => {}
  onerror = (_: { error: string }) => {}
  onend = () => {}
  start = vi.fn()
  stop = vi.fn()
  abort = vi.fn()
  constructor() {
    FakeRecognition.all.push(this)
  }
}

class FakeUtterance {
  rate = 1
  onstart = () => {}
  onend = () => {}
  onerror = (_: { error: string }) => {}
  constructor(public text: string) {}
}

const synthesis = { speak: vi.fn<(speech: FakeUtterance) => void>(), cancel: vi.fn() }
let posted: string[]
let reply: () => Response | Promise<Response>

beforeEach(() => {
  FakeRecognition.all = []
  posted = []
  reply = () => Response.json({ answer: ANSWER, grounded: true, intent: 'SCORE', asOfSeq: 9 })
  synthesis.speak.mockClear()
  synthesis.cancel.mockClear()
  sessionStorage.clear()
  localStorage.clear()
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  vi.stubGlobal('speechSynthesis', synthesis)
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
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

const score = (runs: number, wickets: number, overs: string) =>
  ({ battingTeam: 'Team A', runs, wickets, overs, runRate: 6, target: null })
const single = (seq: number) => makeBall(seq)
const four = (seq: number) =>
  makeBall(seq, { runsBat: 4, runs: 4, commentary: 'Past covers for four.', score: score(40 + seq, 1, '4.2') })
const six = (seq: number) =>
  makeBall(seq, { runsBat: 6, runs: 6, commentary: 'What a six!', score: score(60 + seq, 1, '4.3') })
const wicket = (seq: number) =>
  makeBall(seq, {
    runsBat: 0, runs: 0, wicket: { playerOut: 'A1', kind: 'caught', fielder: 'B3' }, commentary: 'Safe hands.',
    score: score(50, 2, '4.4'),
  })
const FOUR_2 = 'Four! Past covers for four. Team A 42 for 1.'
const WICKET = 'Wicket! A1 is caught by B3. Safe hands. Team A 50 for 2.'

function Page({ balls, offline = false }: { balls: Ball[]; offline?: boolean }) {
  return <AudioPanel balls={balls} score={balls[balls.length - 1].score} ask={useAsk('demo', undefined)} offline={offline} />
}

/** Draws the panel after ball 1. bowl() adds balls as if they came over the WebSocket. */
function openPanel() {
  let balls = [single(1)]
  const page = render(<Page balls={balls} />)
  return {
    ...page,
    bowl: (...more: Ball[]) => {
      balls = [...balls, ...more]
      page.rerender(<Page balls={balls} />)
    },
    setOffline: (offline: boolean) => page.rerender(<Page balls={balls} offline={offline} />),
  }
}

const button = (name: string) => screen.getByRole('button', { name })
const caption = () => screen.getByTestId('caption').textContent
const status = () => screen.getByTestId('audio-status').textContent
const alertText = () => screen.getByRole('alert').textContent
const newestMic = () => FakeRecognition.all.at(-1)!
const newestSpeech = () => synthesis.speak.mock.calls.at(-1)![0]
/** Everything that was spoken. The empty text only prepares an iPhone. */
const spoken = () => synthesis.speak.mock.calls.map(([speech]) => speech.text).filter((text) => text !== '')

/** One event of the browser. */
const event = (send: () => void) => act(async () => send())
const endSpeech = () => event(() => newestSpeech().onend())

/** Starts the radio and waits until the greeting is over. */
async function startRadio() {
  fireEvent.click(button('Start radio'))
  await endSpeech()
  synthesis.speak.mockClear()
}

async function startListening() {
  fireEvent.click(button('Speak your question'))
  await event(() => newestMic().onstart())
}

async function askByVoice(text: string) {
  await startListening()
  await event(() => newestMic().onresult({ results: [[{ transcript: text }]] }))
  await event(() => newestMic().onend())
}

test('only wickets, fours, sixes and over ends have a text, made from the ball alone', () => {
  expect(radioText(single(1))).toBe('')
  expect(radioText(makeBall(1, { extraType: 'wide', extras: 1, runsBat: 0 }))).toBe('')
  expect(radioText(makeBall(1, { runsBat: 0, runs: 4, extras: 4, extraType: 'bye' }))).toBe('')
  expect(radioText(four(2))).toBe(FOUR_2)
  expect(radioText({ ...six(2), commentary: null })).toBe('Six! A1, covers. Team A 62 for 1.')
  expect(radioText(wicket(2))).toBe(WICKET)
  expect(radioText(makeBall(6, { score: score(31, 0, '1.0') }))).toBe('End of over 1. Team A 31 for 0.')
  expect(radioText({ ...four(6), score: score(31, 0, '1.0') })).toBe('Four! Past covers for four. End of over 1. Team A 31 for 0.')
})

test('the newest wicket goes first, then the newest other item, and old news is dropped', () => {
  expect(nextItem(null, [four(2), six(3), single(4)])?.seq).toBe(3)
  expect(nextItem(null, [four(2), wicket(3), six(4)])?.seq).toBe(3)
  expect(nextItem(wicket(3), [wicket(4), four(5)])?.seq).toBe(4)
  expect(nextItem(wicket(3), [single(9)])?.seq).toBe(3)
  // The wicket is more than an over old now, so the newer four is not held back by it.
  expect(nextItem(wicket(3), [four(9), single(10)])?.seq).toBe(9)
  expect(nextItem(four(3), [single(10)])).toBeNull()
})

test('nothing is spoken before Start, and nothing from before Start afterwards', async () => {
  const page = openPanel()
  page.bowl(wicket(2))
  expect(synthesis.speak).not.toHaveBeenCalled()

  fireEvent.click(button('Start radio'))
  expect(spoken()).toEqual(['Radio on. Team A 50 for 2 after 4.4 overs.'])
  await endSpeech()
  expect(spoken()).toHaveLength(1)
  expect(status()).toBe('The radio is on')
})

test('speaks only big moments, and shows them with the score', async () => {
  const page = openPanel()
  await startRadio()
  page.bowl(four(2))
  expect(spoken()).toEqual([FOUR_2])
  expect(caption()).toBe(FOUR_2)
  expect(screen.getByTestId('audio-score').textContent).toBe('Team A 42/1 (4.2)')
  await endSpeech()
  page.bowl(single(3), single(4))
  expect(spoken()).toHaveLength(1)
})

test('while it speaks, older items are dropped and only the newest is left', async () => {
  const page = openPanel()
  await startRadio()
  page.bowl(four(2))
  page.bowl(four(3))
  page.bowl(six(4))
  page.bowl(single(5))
  expect(spoken()).toHaveLength(1)
  await endSpeech()
  expect(spoken()).toEqual([FOUR_2, 'Six! What a six! Team A 64 for 1.'])
  await endSpeech()
  expect(spoken()).toHaveLength(2)
})

test('a wicket interrupts a four, but not another wicket', async () => {
  const page = openPanel()
  await startRadio()
  page.bowl(four(2))
  synthesis.cancel.mockClear()
  page.bowl(wicket(3))
  expect(synthesis.cancel).toHaveBeenCalled()
  expect(spoken()).toEqual([FOUR_2, WICKET])
  page.bowl(wicket(4))
  expect(spoken()).toHaveLength(2)
  await endSpeech()
  expect(spoken()).toHaveLength(3)
})

test('silent while listening and until the answer is spoken, then the radio goes on', async () => {
  const page = openPanel()
  await startRadio()
  page.bowl(four(2))
  synthesis.cancel.mockClear()
  await startListening()
  expect(synthesis.cancel).toHaveBeenCalled() // The four is cut off.
  synthesis.speak.mockClear()
  page.bowl(wicket(3))
  expect(synthesis.speak).not.toHaveBeenCalled()

  let answer = (_: Response) => {}
  reply = () => new Promise<Response>((resolve) => (answer = resolve))
  await event(() => newestMic().onresult({ results: [[{ transcript: 'score' }]] }))
  expect(posted).toEqual([])
  await event(() => newestMic().onend())
  expect(posted).toEqual(['score']) // Without another tap.
  expect(status()).toBe('Looking it up')
  page.bowl(four(4))
  expect(synthesis.speak).not.toHaveBeenCalled()

  await event(() => answer(Response.json({ answer: ANSWER, grounded: true, intent: 'SCORE', asOfSeq: 9 })))
  expect(spoken()).toEqual([ANSWER.replace('23/1', '23 for 1')])
  page.bowl(single(5)) // Not even the wicket that waits interrupts an answer.
  expect(spoken()).toHaveLength(1)
  expect(screen.getByTestId('question').textContent).toBe('score')
  await endSpeech()
  expect(spoken()[1]).toBe(WICKET)
})

test('starting the radio while the microphone is on says nothing', async () => {
  openPanel()
  await startListening()
  synthesis.speak.mockClear()
  fireEvent.click(button('Start radio'))
  expect(synthesis.speak).not.toHaveBeenCalled()
})

test('Mute is silent at once, the captions go on, and it is remembered', async () => {
  const page = openPanel()
  await startRadio()
  page.bowl(four(2))
  synthesis.cancel.mockClear()
  fireEvent.click(button('Mute'))
  expect(synthesis.cancel).toHaveBeenCalled()
  synthesis.speak.mockClear()
  page.bowl(wicket(3))
  expect(caption()).toBe(WICKET)
  await askByVoice('score')
  expect(screen.getAllByText(ANSWER).length).toBeGreaterThan(0)
  expect(synthesis.speak).not.toHaveBeenCalled()

  page.unmount()
  const again = openPanel()
  expect(button('Mute').getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(button('Start radio'))
  expect(spoken()).toEqual([])
  fireEvent.click(button('Mute'))
  again.bowl(four(2))
  expect(spoken()).toEqual([FOUR_2])
})

test('speed and language are used and remembered', async () => {
  const page = openPanel()
  fireEvent.click(button('Fast'))
  fireEvent.click(button('हिन्दी'))
  fireEvent.click(button('Start radio'))
  expect(newestSpeech().rate).toBe(1.3)
  await startListening()
  expect(newestMic().lang).toBe('hi-IN')
  page.unmount()
  openPanel()
  expect(button('Fast').getAttribute('aria-pressed')).toBe('true')
  expect(button('हिन्दी').getAttribute('aria-pressed')).toBe('true')
})

test('Stop radio and leaving the tab end all speech and the microphone', async () => {
  const page = openPanel()
  await startRadio()
  page.bowl(four(2))
  synthesis.cancel.mockClear()
  fireEvent.click(button('Stop radio'))
  expect(synthesis.cancel).toHaveBeenCalled()
  page.bowl(wicket(3))
  expect(spoken()).toHaveLength(1)

  await startRadio()
  page.bowl(four(4))
  await startListening()
  synthesis.cancel.mockClear()
  synthesis.speak.mockClear()
  page.unmount()
  expect(synthesis.cancel).toHaveBeenCalled()
  expect(newestMic().abort).toHaveBeenCalled()
  await event(() => newestMic().onend())
  expect(synthesis.speak).not.toHaveBeenCalled()
  expect(posted).toEqual([])
})

test('says on the screen that audio stops when the phone is locked', () => {
  openPanel()
  screen.getByText(/Audio stops when the phone is locked/)
})

test('without a voice or without speech recognition there is a sentence instead of the button', () => {
  vi.stubGlobal('webkitSpeechRecognition', undefined)
  delete (globalThis as { speechSynthesis?: unknown }).speechSynthesis
  openPanel()
  screen.getByText(/radio does not work in this browser/)
  screen.getByText(/Voice questions do not work in this browser/)
  expect(screen.queryByRole('button', { name: /Start radio|Speak/ })).toBeNull()
})

test.each([
  ['not-allowed', /microphone is blocked/],
  ['no-speech', /No speech was heard/],
])('the microphone error "%s" is explained, nothing is sent, and the radio goes on', async (error, message) => {
  const page = openPanel()
  await startRadio()
  await startListening()
  await event(() => {
    newestMic().onerror({ error })
    newestMic().onend()
  })
  expect(alertText()).toMatch(message)
  expect(posted).toEqual([])
  page.bowl(four(2))
  expect(spoken()).toEqual([FOUR_2])
})

test('half a question is not sent when the speech service breaks off', async () => {
  openPanel()
  await startListening()
  await event(() => newestMic().onresult({ results: [[{ transcript: 'who is' }]] }))
  await event(() => {
    newestMic().onerror({ error: 'network' })
    newestMic().onend()
  })
  expect(alertText()).toMatch(/speech service could not be reached/)
  expect(posted).toEqual([])
})

test('a device without a voice is noticed, with an error or with no event at all', async () => {
  vi.useFakeTimers()
  const page = openPanel()
  fireEvent.click(button('Start radio'))
  act(() => vi.advanceTimersByTime(5_000))
  expect(alertText()).toMatch(/No voice is available/)

  page.bowl(four(2))
  act(() => newestSpeech().onstart()) // This one works.
  expect(screen.queryByRole('alert')).toBeNull()
  act(() => newestSpeech().onerror({ error: 'voice-unavailable' }))
  expect(alertText()).toMatch(/No voice is available/)
})

test('a speech that never ends does not stop the radio for ever', () => {
  vi.useFakeTimers()
  const page = openPanel()
  fireEvent.click(button('Start radio'))
  act(() => newestSpeech().onstart())
  page.bowl(four(2))
  expect(spoken()).toHaveLength(1)
  act(() => vi.advanceTimersByTime(30_000))
  expect(spoken()).toHaveLength(2)
})

test('offline is explained, and goes away when the fan is back', async () => {
  const page = openPanel()
  await startRadio()
  page.setOffline(true)
  expect(status()).toBe('You are offline. The radio goes on when you are back.')
  fireEvent.click(button('Speak your question'))
  expect(FakeRecognition.all).toHaveLength(0)
  expect(alertText()).toBe('You are offline. Voice questions need internet.')
  page.setOffline(false)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(status()).toBe('The radio is on')
})

test('the rate limit is shown and spoken, and the button counts the seconds', async () => {
  const text = 'You can ask 10 questions a minute.'
  reply = () => Response.json({ error: 'RATE_LIMITED', message: text }, { status: 429, headers: { 'Retry-After': '20' } })
  openPanel()
  await askByVoice('score')
  expect(alertText()).toBe(text)
  expect(spoken()).toEqual([text])
  fireEvent.click(button('Wait 20 s'))
  expect(FakeRecognition.all).toHaveLength(1)
})

test('a server that cannot be reached is spoken too, so that a fan who does not look knows it', async () => {
  reply = () => Promise.reject(new TypeError('Failed to fetch'))
  openPanel()
  await askByVoice('score')
  expect(spoken()[0]).toMatch(/Could not reach the server/)
})
