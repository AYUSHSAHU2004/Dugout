import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AskPanel from './AskPanel'
import { useAsk } from './useAsk'

const ANSWER = 'Cardboard Cobras are 23/1 after 1.3 overs, chasing 49. As of 1.3 overs, innings 2.'

/** Does nothing by itself. Each test plays the browser and calls the events. */
class FakeRecognition {
  static all: FakeRecognition[] = []
  lang = ''
  interimResults = false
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
  lang = ''
  onend = () => {}
  onerror = () => {}
  constructor(public text: string) {}
}

const synthesis = { speak: vi.fn<(speech: FakeUtterance) => void>(), cancel: vi.fn() }
let posted: string[]

beforeEach(() => {
  FakeRecognition.all = []
  posted = []
  synthesis.speak.mockClear()
  synthesis.cancel.mockClear()
  sessionStorage.clear()
  localStorage.clear()
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  vi.stubGlobal('speechSynthesis', synthesis)
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  vi.stubGlobal('fetch', async (_: string, options: RequestInit) => {
    posted.push(JSON.parse(options.body as string).question)
    return Response.json({ answer: ANSWER, grounded: true, intent: 'SCORE', asOfSeq: 77 })
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function Page({ offline = false }) {
  return <AskPanel ask={useAsk('demo', undefined)} offline={offline} />
}

const field = () => screen.getByLabelText<HTMLInputElement>('Your question')
const button = (name: string) => screen.getByRole('button', { name })
const voiceStatus = () => screen.getByTestId('voice-status').textContent
const newest = () => FakeRecognition.all.at(-1)!
const spoken = () => synthesis.speak.mock.calls.map(([speech]) => speech.text).filter((text) => text !== '')

/** One event of the browser. */
const event = (send: () => void) => act(async () => send())
const hear = (...parts: string[]) => event(() => newest().onresult({ results: parts.map((transcript) => [{ transcript }]) }))
const fail = (error: string) =>
  event(() => {
    newest().onerror({ error })
    newest().onend()
  })

async function startListening() {
  fireEvent.click(button('Speak your question'))
  await event(() => newest().onstart())
}

async function send() {
  fireEvent.submit(field().form!)
  await act(async () => {})
}

test('the text appears while the fan speaks, can be edited, and is sent only with Ask', async () => {
  render(<Page />)
  fireEvent.click(button('Speak your question'))
  expect(voiceStatus()).toBe('Waiting for the microphone')
  expect(newest().start).toHaveBeenCalledOnce()
  expect(newest().interimResults).toBe(true)

  await event(() => newest().onstart())
  expect(voiceStatus()).toBe('Listening, speak now')
  button('Stop listening') // The word on the button changes too, not only its colour.

  await hear('who is')
  expect(field().value).toBe('who is')
  await hear('who is the', ' top scorer')
  expect(field().value).toBe('who is the top scorer')

  await event(() => newest().onend())
  expect(voiceStatus()).toBe('Check the text, then tap Ask. The text is: who is the top scorer')
  expect(posted).toEqual([])

  fireEvent.change(field(), { target: { value: 'who is the best bowler' } })
  expect(voiceStatus()).toBe('')
  await send()
  expect(posted).toEqual(['who is the best bowler'])
})

test('Hindi is one tap away and is remembered', async () => {
  const page = render(<Page />)
  await startListening()
  expect(newest().lang).toBe('en-IN')
  fireEvent.click(button('हिन्दी'))
  expect(newest().abort).toHaveBeenCalled() // It was listening for English.
  await startListening()
  expect(newest().lang).toBe('hi-IN')
  await hear('स्कोर क्या है')
  await event(() => newest().onend())
  await send()
  expect(posted).toEqual(['स्कोर क्या है'])

  page.unmount()
  render(<Page />)
  expect(button('हिन्दी').getAttribute('aria-pressed')).toBe('true')
  expect(button('English').getAttribute('aria-pressed')).toBe('false')
})

test('Stop waits for the last words', async () => {
  render(<Page />)
  await startListening()
  await hear('run')
  fireEvent.click(button('Stop listening'))
  expect(newest().stop).toHaveBeenCalledOnce()
  await hear('run rate')
  await event(() => newest().onend())
  expect(field().value).toBe('run rate')
})

test('Stop also works while the browser still asks for the microphone', async () => {
  render(<Page />)
  fireEvent.click(button('Speak your question'))
  fireEvent.click(button('Stop listening'))
  expect(newest().abort).toHaveBeenCalledOnce()
  await event(() => newest().onend())
  button('Speak your question')
  expect(screen.queryByRole('alert')).toBeNull()
})

test.each([
  ['not-allowed', /microphone is blocked/],
  ['service-not-allowed', /does not allow speech recognition/],
  ['no-speech', /No speech was heard/],
  ['audio-capture', /No microphone was found/],
  ['network', /speech service could not be reached/],
  ['language-not-supported', /cannot recognise this language/],
  ['something-new', /Speech recognition did not work/],
])('the error "%s" is explained, and typing still works', async (error, message) => {
  render(<Page />)
  fireEvent.click(button('Speak your question'))
  await fail(error)
  expect(screen.getByRole('alert').textContent).toMatch(message)
  expect(screen.getByRole('alert').textContent).toMatch(/type your question/)
  expect(voiceStatus()).toBe('')

  fireEvent.change(field(), { target: { value: 'score' } })
  expect(screen.queryByRole('alert')).toBeNull()
  await send()
  expect(posted).toEqual(['score'])
})

test('silence without an error is explained too, and the next try clears it', async () => {
  render(<Page />)
  await startListening()
  await event(() => newest().onend())
  expect(screen.getByRole('alert').textContent).toMatch(/No speech was heard/)
  await startListening()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('offline the microphone stays off and the message goes when the fan is back', () => {
  const page = render(<Page offline />)
  fireEvent.click(button('Speak your question'))
  expect(FakeRecognition.all).toHaveLength(0)
  expect(screen.getByRole('alert').textContent).toBe('You are offline. Voice input needs internet.')
  page.rerender(<Page />)
  expect(screen.queryByRole('alert')).toBeNull()
})

test('without speech recognition there is a sentence instead of the button', async () => {
  vi.stubGlobal('webkitSpeechRecognition', undefined)
  render(<Page />)
  screen.getByText('Voice input does not work in this browser. Typing always works.')
  expect(screen.queryByRole('button', { name: 'Speak your question' })).toBeNull()
  fireEvent.change(field(), { target: { value: 'score' } })
  await send()
  expect(posted).toEqual(['score'])
})

test('tells the fan where the audio may go', () => {
  render(<Page />)
  screen.getByText('Your browser may send the audio to its own speech service.')
})

test('words that come after typing or sending do not change the field', async () => {
  render(<Page />)
  await startListening()
  await hear('scor')
  fireEvent.change(field(), { target: { value: 'score' } })
  await hear('scorpion')
  expect(field().value).toBe('score')

  await startListening()
  await hear('target')
  await send()
  await hear('target please')
  expect(field().value).toBe('')
  expect(posted).toEqual(['target'])
})

test('the microphone is off when the fan leaves the tab', async () => {
  const page = render(<Page />)
  await startListening()
  page.unmount()
  expect(newest().abort).toHaveBeenCalledOnce()
})

test('answers are not read aloud unless the fan wants it', async () => {
  render(<Page />)
  expect(button('Read answers aloud').getAttribute('aria-pressed')).toBe('false')
  fireEvent.change(field(), { target: { value: 'score' } })
  await send()
  expect(synthesis.speak).not.toHaveBeenCalled()
})

test('reads a new answer aloud, and Stop reading stops it', async () => {
  const page = render(<Page />)
  fireEvent.click(button('Read answers aloud'))
  expect(button('Stop reading').getAttribute('aria-disabled')).toBe('true')
  fireEvent.change(field(), { target: { value: 'score' } })
  await send()
  expect(spoken()).toEqual([ANSWER.replace('23/1', '23 for 1')])
  expect(button('Stop reading').getAttribute('aria-disabled')).toBe('false')

  synthesis.cancel.mockClear()
  fireEvent.click(button('Stop reading'))
  expect(synthesis.cancel).toHaveBeenCalledOnce()
  expect(button('Stop reading').getAttribute('aria-disabled')).toBe('true') // Still there, so the focus stays.

  // After a reload the choice is still on, but the old answer is not read again.
  page.unmount()
  render(<Page />)
  expect(button('Read answers aloud').getAttribute('aria-pressed')).toBe('true')
  expect(spoken()).toHaveLength(1)
})

test('speaking a new question, or switching it off, ends the reading', async () => {
  render(<Page />)
  fireEvent.click(button('Read answers aloud'))
  fireEvent.change(field(), { target: { value: 'score' } })
  await send()
  synthesis.cancel.mockClear()
  await startListening()
  expect(synthesis.cancel).toHaveBeenCalled() // Otherwise the microphone would hear the answer.

  synthesis.cancel.mockClear()
  fireEvent.click(button('Read answers aloud'))
  expect(synthesis.cancel).toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'Stop reading' })).toBeNull()
})
