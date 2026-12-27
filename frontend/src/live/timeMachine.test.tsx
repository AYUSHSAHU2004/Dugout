import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball, MatchDetails } from '../types'
import TimeMachine from './TimeMachine'
import { makeBall, makeDetails } from './testServer'

/** The balls on the fake server, what it was asked for, and the replies to /scorecard that are not sent yet. */
let stored: Ball[]
let requests: string[]
let waiting: { seq: number; reply: () => void }[]
let holdReplies: boolean
let down: boolean

beforeEach(() => {
  vi.useFakeTimers()
  stored = makeMatch(20)
  requests = []
  waiting = []
  holdReplies = false
  down = false
  vi.stubGlobal('fetch', async (path: string) => {
    const url = new URL(path, 'http://test')
    requests.push(url.pathname.split('/').at(-1) + url.search)
    if (down) throw new TypeError('Failed to fetch')
    if (url.pathname.endsWith('/balls')) {
      const balls = stored.filter((ball) => ball.seq > Number(url.searchParams.get('since')))
      return Response.json({ balls, oldestSeq: 1, latestSeq: stored.at(-1)!.seq })
    }
    const seq = Number(url.searchParams.get('atSeq'))
    if (holdReplies) await new Promise<void>((reply) => waiting.push({ seq, reply }))
    return Response.json(detailsAt(seq))
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Overs of 6 balls with 1 run each. Innings 2 begins with ball 13. */
function makeMatch(count: number, run = 1, firstSeq = 1): Ball[] {
  return Array.from({ length: count }, (_, i) => {
    const innings = i < 12 ? 1 : 2
    const bowled = innings === 1 ? i : i - 12
    const overs = `${Math.floor((bowled + 1) / 6)}.${(bowled + 1) % 6}`
    const score = { battingTeam: `Team ${innings}`, runs: bowled + 1, wickets: 0, overs, runRate: 6, target: null }
    return makeBall(firstSeq + i, {
      run, innings, over: Math.floor(bowled / 6) + 1, ballInOver: (bowled % 6) + 1, score,
    })
  })
}

function detailsAt(seq: number): MatchDetails {
  const card = { battingTeam: `Card ${seq}`, runs: seq, wickets: 0, overs: '2.0', runRate: 6, extras: 0, batting: [], bowling: [] }
  return { ...makeDetails(seq), scorecard: [{ ...card, innings: 1 }, { ...card, innings: 2 }] }
}

const onLookBack = vi.fn()

/** The live feed has only the newest balls. */
const machine = (balls = stored.slice(-5), offline = false) => (
  <TimeMachine matchId="demo" balls={balls} details={detailsAt(20)} offline={offline} onOpen={() => {}} onLookBack={onLookBack}>
    <p>The live scorecard</p>
  </TimeMachine>
)

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const slider = () => screen.getByRole('slider') as HTMLInputElement
const slideTo = (seq: number) => fireEvent.change(slider(), { target: { value: String(seq) } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const cards = () => screen.queryAllByRole('heading').map((heading) => heading.textContent)
const scorecardRequests = () => requests.filter((path) => path.startsWith('scorecard'))

async function open() {
  const page = render(machine())
  await pass(0)
  return page
}

test('it starts live, with the whole match on the slider', async () => {
  render(machine())
  expect(screen.getByText('Loading the older balls')).toBeDefined()
  await pass(0)
  expect([slider().min, slider().max, slider().value]).toEqual(['1', '20', '20'])
  expect(slider().getAttribute('aria-valuetext')).toBe('Live')
  expect(screen.getByText('The live scorecard')).toBeDefined()
  expect(screen.queryByText(/not live/)).toBeNull()
  await pass(1000)
  // 4.0 overs and no extras, so the match cannot have more than 24 balls.
  expect(requests).toEqual(['balls?since=0'])
})

test('if the feed already has the whole match, nothing is loaded', async () => {
  render(machine(stored))
  await pass(1000)
  expect(slider().min).toBe('1')
  expect(requests).toEqual([])
})

test('it loads only when the slider has stopped, and says where the fan is', async () => {
  await open()
  for (const seq of [18, 14, 9, 5, 3]) {
    slideTo(seq)
    await pass(200)
  }
  expect(scorecardRequests()).toEqual([])
  expect(screen.getByText('Viewing over 0.3, not live')).toBeDefined()
  expect(screen.queryByText('The live scorecard')).toBeNull()
  await pass(100)
  expect(scorecardRequests()).toEqual(['scorecard?atSeq=3'])
  expect(cards()[0]).toContain('Card 3')
  expect(screen.getByTestId('time-news').textContent).toBe('Scorecard after innings 1, over 0.3, not live.')
  expect(slider().getAttribute('aria-valuetext')).toBe('innings 1, over 0.3, 1 run, covers, Team 1 3/0')

  press('Back to live')
  expect(screen.getByText('The live scorecard')).toBeDefined()
  expect(slider().value).toBe('20')
})

test('a late reply for an older position is ignored', async () => {
  await open()
  holdReplies = true
  slideTo(3)
  await pass(300)
  slideTo(7)
  await pass(300)
  expect(waiting.map((one) => one.seq)).toEqual([3, 7])
  await act(async () => waiting[1].reply())
  expect(cards()[0]).toContain('Card 7')
  await act(async () => waiting[0].reply())
  await pass(0)
  expect(cards()[0]).toContain('Card 7')
})

test('a reply that comes after going back to live changes nothing', async () => {
  await open()
  holdReplies = true
  slideTo(3)
  await pass(300)
  press('Back to live')
  await act(async () => waiting[0].reply())
  await pass(0)
  expect(screen.getByText('The live scorecard')).toBeDefined()
  expect(cards()).toEqual([])
})

test('the buttons go ball by ball and over by over, also across the innings', async () => {
  await open()
  const goes = (name: string) => {
    press(name)
    return slider().value
  }
  expect(goes('Next ball')).toBe('20') // Nothing comes after live.
  expect(goes('Previous ball')).toBe('19')
  expect(goes('Previous over')).toBe('18')
  expect(goes('Previous over')).toBe('12') // The last ball of innings 1.
  expect(goes('Next ball')).toBe('13')
  expect(goes('Previous over')).toBe('12')
  expect(goes('Previous over')).toBe('6')
  expect(goes('Previous over')).toBe('1')
  expect(goes('Previous ball')).toBe('1')
  expect(goes('Next over')).toBe('6')
  expect(goes('Next over')).toBe('12')
  expect(goes('Next over')).toBe('18')
  expect(goes('Next over')).toBe('20') // The over being bowled ends at the live ball.
  expect(screen.getByText('The live scorecard')).toBeDefined()
})

test('the match goes on underneath: the slider gets longer and the fan stays where they are', async () => {
  const { rerender } = await open()
  slideTo(5)
  await pass(300)
  stored = makeMatch(23)
  rerender(machine())
  await pass(1000)
  expect([slider().value, slider().max]).toEqual(['5', '23'])
  expect(cards()[0]).toContain('Card 5')
  expect(scorecardRequests()).toHaveLength(1)
})

test('if a new match starts, it says so, keeps the old scorecard and offers the way back', async () => {
  const { rerender } = await open()
  slideTo(5)
  await pass(300)
  rerender(machine([...stored.slice(-5), ...makeMatch(1, 2, 21)]))
  await pass(1000)
  expect(screen.getByTestId('time-news').textContent).toBe('A new match has started.')
  expect(screen.getByText(/Viewing over 0.5 of an earlier match, not live/)).toBeDefined()
  expect(cards()[0]).toContain('Card 5')
  expect(screen.queryByRole('slider')).toBeNull() // The server would refuse the balls of the old match.
  expect(scorecardRequests()).toHaveLength(1)

  press('Back to live')
  expect(screen.getByText('The live scorecard')).toBeDefined()
  expect([slider().min, slider().max]).toEqual(['21', '21'])
})

test('an error has a button to try again, for the balls and for a scorecard', async () => {
  down = true
  await open()
  expect(screen.getByRole('alert').textContent).toContain('Could not load the older balls')
  expect(screen.getByText('The live scorecard')).toBeDefined()
  down = false
  press('Try again')
  await pass(0)

  down = true
  slideTo(5)
  await pass(300)
  expect(screen.getByRole('alert').textContent).toContain('Could not load this scorecard')
  down = false
  press('Try again')
  await pass(300)
  expect(cards()[0]).toContain('Card 5')
  expect(screen.queryByRole('alert')).toBeNull()
})

test('offline nothing is asked for, a loaded scorecard stays, and the rest loads when back', async () => {
  const { rerender } = render(machine(undefined, true))
  await pass(1000)
  expect(screen.getByText(/You are offline/)).toBeDefined()
  expect(requests).toEqual([])
  rerender(machine())
  await pass(0)
  slideTo(5)
  await pass(300)

  rerender(machine(undefined, true))
  expect(cards()[0]).toContain('Card 5')
  slideTo(6)
  await pass(1000)
  expect(cards()).toEqual([])
  expect(screen.getByText(/This scorecard loads when you are back/)).toBeDefined()
  rerender(machine())
  await pass(300)
  expect(cards()[0]).toContain('Card 6')
})

test('before the first ball there is only the live scorecard', async () => {
  render(machine([]))
  await pass(1000)
  expect(screen.getByText('The live scorecard')).toBeDefined()
  expect(screen.queryByRole('slider')).toBeNull()
  expect(requests).toEqual([])
})
