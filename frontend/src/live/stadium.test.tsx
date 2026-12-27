import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball } from '../types'
import MatchPage from './MatchPage'
import { bowl, server, sockets, startFakeServer } from './testServer'
import { useReadAloud } from './useReadAloud'
import { useStadium } from './useStadium'

const FOUR = { runsBat: 4, runs: 4 }
const SIX = { runsBat: 6, runs: 6 }
const WICKET = { runsBat: 0, runs: 0, wicket: { playerOut: 'A1', kind: 'bowled', fielder: null } }

/** A part of the sound that accepts every setting. */
const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() })

/** Stands in for the browser's sound. Like a real one, it stays silent until resume() is called. */
class FakeAudio {
  static opened: FakeAudio[] = []
  static sounds: { start: () => void; stop: () => void; [key: string]: unknown }[] = []
  state = 'suspended'
  sampleRate = 100
  currentTime = 0
  destination = {}
  constructor() {
    FakeAudio.opened.push(this)
  }
  resume = async () => {
    this.state = 'running'
  }
  close = vi.fn(async () => {})
  createBuffer = (_: number, length: number) => ({ getChannelData: () => new Float32Array(length) })
  createBiquadFilter = () => ({ frequency: param(), Q: param(), connect: (next: unknown) => next })
  createGain = () => ({ gain: param(), connect: (next: unknown) => next })
  createBufferSource() {
    const source = { playbackRate: param(), connect: (next: unknown) => next, start: vi.fn(), stop: vi.fn() }
    FakeAudio.sounds.push(source)
    return source
  }
}

class FakeRecognition {
  static newest: FakeRecognition
  onstart = () => {}
  onend = () => {}
  start = () => {}
  stop = () => {}
  abort = () => {}
  constructor() {
    FakeRecognition.newest = this
  }
}

const vibrate = vi.fn()
let visibility: DocumentVisibilityState
let reducedMotion: boolean

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  FakeAudio.opened = []
  FakeAudio.sounds = []
  vibrate.mockClear()
  visibility = 'visible'
  reducedMotion = false
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  startFakeServer(5)
  const matchServer = globalThis.fetch
  vi.stubGlobal('fetch', async (path: string) =>
    /\/(leaderboard|chat)$/.test(path) ? Response.json({ leaderboard: [], messages: [] }) : matchServer(path),
  )
  vi.stubGlobal('AudioContext', FakeAudio)
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') && reducedMotion, addEventListener() {}, removeEventListener() {},
  }))
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('scrollTo', () => {})
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (navigator as { vibrate?: unknown }).vibrate
})

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const stadium = () => screen.getByRole('switch', { name: 'Stadium mode' })
const muteButton = () => screen.queryByRole('button', { name: 'Mute the crowd' })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const glow = () => screen.queryByTestId('glow')?.textContent
const sounds = () => FakeAudio.sounds.length

/** Opens the page with balls 1 to 5 and connects it. */
async function open() {
  render(<MatchPage matchId="demo" session={null} onExpired={() => {}} />)
  await pass(0)
  await act(async () => sockets.at(-1)!.sendHello(5))
}

async function openWithStadium() {
  await open()
  fireEvent.click(stadium())
  await pass(0)
}

/** Sends balls over the WebSocket, all in the same moment, and waits until they count as one event. */
async function live(...balls: Partial<Ball>[]) {
  await act(async () => balls.forEach((ball) => sockets.at(-1)!.send(bowl(ball))))
  await pass(100)
}

function setVisibility(state: DocumentVisibilityState) {
  visibility = state
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
}

test('it is off by default, and then nothing happens on a six', async () => {
  await open()
  expect(stadium().getAttribute('aria-checked')).toBe('false')
  expect(muteButton()).toBeNull()
  fireEvent.click(document.body)
  await live(SIX)
  expect(FakeAudio.opened).toHaveLength(0)
  expect(vibrate).not.toHaveBeenCalled()
  expect(glow()).toBeUndefined()
  expect(screen.getByTestId('highlight').textContent).toBe('SIX') // The usual band is still there.
})

test('a live six, four and wicket each give one sound, one vibration and one glow', async () => {
  await openWithStadium()
  expect(sounds()).toBe(0)
  for (const [i, [ball, word]] of ([[SIX, 'SIX'], [FOUR, 'FOUR'], [WICKET, 'WICKET']] as const).entries()) {
    await live(ball)
    expect(glow()).toBe(word)
    expect(sounds()).toBe(i + 1)
    expect(vibrate).toHaveBeenCalledTimes(i + 1)
    expect(screen.queryByTestId('highlight')).toBeNull() // Not the same word twice.
    fireEvent(screen.getByTestId('glow'), new Event('webkitAnimationEnd', { bubbles: true })) // Its name in jsdom.
    expect(glow()).toBeUndefined()
  }
  await live({})
  expect(glow()).toBeUndefined()
  expect(sounds()).toBe(3)
})

test('the glow has the colour of the innings, and lets every tap through', async () => {
  await openWithStadium()
  await live(SIX)
  const first = screen.getByTestId('glow')
  expect(first.className).toContain('pointer-events-none')
  expect(first.style.textShadow).toContain('--color-haze')
  await live({ ...SIX, innings: 2 })
  expect(screen.getByTestId('glow').style.textShadow).toContain('--color-ball')
})

test('if events come together, only the newest one counts', async () => {
  await openWithStadium()
  await live(SIX, FOUR, WICKET, {})
  expect(glow()).toBe('WICKET')
  expect(sounds()).toBe(1)
  expect(vibrate).toHaveBeenCalledTimes(1)
})

test('balls of a catch-up and of a filled gap are not celebrated, the next live one is', async () => {
  await openWithStadium()
  sockets.at(-1)!.breakConnection()
  await pass(1000)
  const missed = [bowl(SIX), bowl(WICKET)]
  await act(async () => {
    sockets.at(-1)!.sendHello(7)
    missed.forEach((ball) => sockets.at(-1)!.send(ball))
  })
  await pass(200)
  expect(screen.getByText('Caught up 2 balls')).toBeDefined()
  expect([glow(), sounds(), vibrate.mock.calls.length]).toEqual([undefined, 0, 0])

  bowl(SIX) // Never sent, so the next ball leaves a hole that is filled over REST.
  await live(FOUR)
  expect(server.balls).toHaveLength(9)
  expect([glow(), sounds(), vibrate.mock.calls.length]).toEqual([undefined, 0, 0])

  await live(SIX)
  expect([glow(), sounds(), vibrate.mock.calls.length]).toEqual(['SIX', 1, 1])
})

test('nothing happens while the fan looks back with the time machine', async () => {
  await openWithStadium()
  fireEvent.click(screen.getByRole('tab', { name: 'Scorecard' }))
  await pass(0)
  press('Previous ball')
  await live(SIX)
  expect([glow(), sounds(), vibrate.mock.calls.length]).toEqual([undefined, 0, 0])
  press('Back to live')
  await pass(500)
  expect(sounds()).toBe(0) // The one that was missed is not played later.
  await live(FOUR)
  expect([glow(), sounds(), vibrate.mock.calls.length]).toEqual(['FOUR', 1, 1])
})

test('opening something old, such as the match story, ends what is still going on', () => {
  localStorage.setItem('dugout.stadium', 'on')
  const hook = renderHook(({ moment, busy }: { moment: Ball | null; busy: boolean }) => useStadium(moment, busy), {
    initialProps: { moment: null as Ball | null, busy: false },
  })
  fireEvent.click(document.body)
  const six = bowl(SIX)
  hook.rerender({ moment: six, busy: false })
  act(() => void vi.advanceTimersByTime(100))
  expect(hook.result.current.glow).toBe(six)
  hook.rerender({ moment: six, busy: true })
  expect(hook.result.current.glow).toBeNull()
  hook.rerender({ moment: bowl(WICKET), busy: true })
  act(() => void vi.advanceTimersByTime(100))
  expect(hook.result.current.glow).toBeNull()
  expect(vibrate).toHaveBeenCalledTimes(1)
})

test('mute takes only the sound away, stops it at once, and is remembered', async () => {
  await openWithStadium()
  await live(SIX)
  press('Mute the crowd')
  expect(FakeAudio.sounds[0].stop).toHaveBeenCalledTimes(2) // The planned end, and now.
  await live(FOUR)
  expect([glow(), sounds(), vibrate.mock.calls.length]).toEqual(['FOUR', 1, 2])
  cleanup()
  server.balls.splice(5)
  await open()
  expect(stadium().getAttribute('aria-checked')).toBe('true')
  expect(muteButton()!.getAttribute('aria-pressed')).toBe('true')
})

test('after a reload it is still on, but silent until the next tap', async () => {
  localStorage.setItem('dugout.stadium', 'on')
  await open()
  await live(SIX)
  expect(FakeAudio.opened).toHaveLength(0)
  expect(vibrate).not.toHaveBeenCalled()
  expect(glow()).toBe('SIX') // Light needs no tap.
  fireEvent.click(document.body)
  await pass(0)
  await live(SIX)
  expect([sounds(), vibrate.mock.calls.length]).toEqual([1, 1])
})

test('with reduced motion there is no glow, but still sound and vibration', async () => {
  reducedMotion = true
  await openWithStadium()
  await live(SIX)
  expect([glow(), sounds(), vibrate.mock.calls.length]).toEqual([undefined, 1, 1])
})

test('a hidden tab gets nothing, also not when the fan is back', async () => {
  await openWithStadium()
  setVisibility('hidden')
  await live(SIX)
  setVisibility('visible')
  await pass(500)
  expect([glow(), sounds(), vibrate.mock.calls.length]).toEqual([undefined, 0, 0])
  await live(FOUR)
  expect(sounds()).toBe(1)
  setVisibility('hidden')
  expect(FakeAudio.sounds[0].stop).toHaveBeenCalledTimes(2)
  expect(glow()).toBeUndefined()
})

test('a browser without sound and vibration still gets the glow, without an error or a mute button', async () => {
  vi.stubGlobal('AudioContext', undefined)
  delete (globalThis as { AudioContext?: unknown }).AudioContext
  delete (navigator as { vibrate?: unknown }).vibrate
  const errors = vi.spyOn(console, 'error')
  await openWithStadium()
  expect(muteButton()).toBeNull()
  await live(SIX)
  expect(glow()).toBe('SIX')
  expect(errors).not.toHaveBeenCalled()
})

test('a browser that refuses to open the sound gives no error either', async () => {
  vi.stubGlobal('AudioContext', class { constructor() { throw new Error('No sound device') } })
  await openWithStadium()
  await live(SIX)
  expect(glow()).toBe('SIX')
})

test('the crowd is silent while the microphone listens', async () => {
  await openWithStadium()
  await live(SIX)
  fireEvent.click(screen.getByRole('tab', { name: 'Ask' }))
  press('Speak your question')
  expect(FakeAudio.sounds[0].stop).toHaveBeenCalledTimes(2)
  act(() => FakeRecognition.newest.onstart())
  await live(WICKET)
  expect([glow(), sounds()]).toEqual(['WICKET', 1])
  act(() => FakeRecognition.newest.onend())
  await live(FOUR)
  expect(sounds()).toBe(2)
})

test('the crowd is silent while an answer is spoken', async () => {
  vi.stubGlobal('speechSynthesis', { speak: vi.fn(), cancel: vi.fn() })
  vi.stubGlobal('SpeechSynthesisUtterance', class {})
  await openWithStadium()
  const voice = renderHook(() => useReadAloud())
  await live(SIX)
  act(() => voice.result.current.speak('Team A are 23/1.'))
  expect(FakeAudio.sounds[0].stop).toHaveBeenCalledTimes(2)
  await live(WICKET)
  expect(sounds()).toBe(1)
  act(() => voice.result.current.stop())
  await live(FOUR)
  expect(sounds()).toBe(2)
})

test('switching it off closes the sound', async () => {
  await openWithStadium()
  fireEvent.click(stadium())
  expect(FakeAudio.opened[0].close).toHaveBeenCalledOnce()
  await live(SIX)
  expect([glow(), sounds(), vibrate.mock.calls.length]).toEqual([undefined, 0, 0])
})
