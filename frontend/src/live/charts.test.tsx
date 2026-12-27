import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball, InningsOvers, OversAnswer, OverSummary, Score } from '../types'
import Charts from './Charts'
import { changesCharts } from './ballText'
import { scoreText, ticksFor } from './chartScale'
import { makeBall } from './testServer'

const OVER_1: OverSummary = { over: 1, runs: 7, wickets: 0, extras: 1, legalBalls: 6, totalRuns: 7, totalWickets: 0 }
const OVER_2: OverSummary = { over: 2, runs: 12, wickets: 2, extras: 0, legalBalls: 6, totalRuns: 19, totalWickets: 2 }
const UNFINISHED: OverSummary = { over: 3, runs: 1, wickets: 1, extras: 0, legalBalls: 2, totalRuns: 20, totalWickets: 3 }
const FIRST: InningsOvers = { innings: 1, battingTeam: 'Team A', target: null, overs: [OVER_1, OVER_2, UNFINISHED] }
const CHASE: InningsOvers = { innings: 2, battingTeam: 'Team B', target: 21, overs: [OVER_1] }

/** What the fake server answers. null: it cannot be reached. */
let answer: OversAnswer | null
let requests: string[]

beforeEach(() => {
  requests = []
  serve(FIRST)
  vi.stubGlobal('fetch', async (path: string) => {
    requests.push(path)
    if (answer === null) throw new TypeError('Failed to fetch')
    return Response.json(answer)
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function serve(...innings: InningsOvers[]) {
  answer = { run: 1, lastSeq: 9, innings }
}

const charts = (balls: Ball[] = [], connections = 1, offline = false) => (
  <Charts matchId="demo" balls={balls} connections={connections} offline={offline} />
)
const score = (changes: Partial<Score>): Score => ({ ...makeBall(1).score, ...changes })

test('one bar for each over and one W for each wicket, also in an unfinished over', async () => {
  render(charts())
  expect(await screen.findByRole('img', { name: /runs in each over of innings 1.*most were 12, in over 2/ })).toBeDefined()
  expect(screen.getAllByTestId('bar')).toHaveLength(3)
  expect(screen.getAllByText('W')).toHaveLength(3)
  expect(requests).toEqual(['/api/matches/demo/overs'])
  // Only one innings: nothing to switch, and no target.
  expect(screen.queryByRole('group', { name: 'Innings' })).toBeNull()
  expect(screen.queryByTestId('target')).toBeNull()
})

test('in a chase both innings have a line with its name, and the target is shown', async () => {
  serve(FIRST, CHASE)
  render(charts())
  expect((await screen.findByTestId('target')).textContent).toBe('Target 21')
  const [first, second] = ['Inn 1', 'Inn 2'].map((name) => screen.getByTestId(name))
  expect([first.textContent, second.textContent]).toEqual(['Inn 1', 'Inn 2'])
  // Not only another colour: one is dashed and the other is not.
  expect(first.querySelector('polyline')!.getAttribute('stroke-dasharray')).toBe('6 4')
  expect(second.querySelector('polyline')!.getAttribute('stroke-dasharray')).toBeNull()
  // From 0 through every over.
  expect(first.querySelector('polyline')!.getAttribute('points')!.split(' ')).toHaveLength(4)
})

test('the bars show the innings being played, until the fan picks the other one', async () => {
  serve(FIRST, CHASE)
  render(charts())
  const second = await screen.findByRole('button', { name: 'Innings 2' })
  expect(second.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getAllByTestId('bar')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Innings 1' }))
  expect(screen.getAllByTestId('bar')).toHaveLength(3)
})

test('screen readers get every number as a table', async () => {
  serve(FIRST, CHASE)
  render(charts())
  const table = await screen.findByRole('table', { name: 'Innings 1, Team A 20/3 (2.2)' })
  const rows = within(table).getAllByRole('row').map((row) => [...row.children].map((cell) => cell.textContent))
  expect(rows).toEqual([
    ['Over', 'Runs', 'Wickets', 'Extras', 'Total'],
    ['1', '7', '0', '1', '7/0'],
    ['2', '12', '2', '0', '19/2'],
    ['3 (0.2 bowled)', '1', '1', '0', '20/3'],
  ])
  expect(screen.getByRole('table', { name: 'Innings 2, Team B 7/0 (1.0), target 21' })).toBeDefined()
})

test('before the first ball there is a sentence instead of empty charts', async () => {
  serve({ ...FIRST, overs: [] })
  render(charts())
  expect(await screen.findByText(/No ball has been bowled yet/)).toBeDefined()
})

test('between the innings the bars say that nothing was bowled, and the target is there', async () => {
  serve(FIRST, { ...CHASE, overs: [] })
  render(charts())
  expect(await screen.findByText('This innings has no ball yet.')).toBeDefined()
  expect(screen.getByTestId('target')).toBeDefined()
})

test('loading, then an error with a button to try again', async () => {
  answer = null
  render(charts())
  expect(screen.getByRole('status').textContent).toBe('Loading the charts')
  expect((await screen.findByRole('alert')).textContent).toContain('Could not load the charts')
  serve(FIRST)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findAllByTestId('bar')).toHaveLength(3)
  expect(screen.queryByRole('alert')).toBeNull()
})

test('offline: a sentence without charts, and loaded charts stay. Back online they load again.', async () => {
  answer = null
  const { rerender } = render(charts([], 0, true))
  expect(await screen.findByText(/You are offline/)).toBeDefined()
  expect(screen.queryByRole('alert')).toBeNull()

  serve(FIRST)
  rerender(charts([], 1, false))
  expect(await screen.findAllByTestId('bar')).toHaveLength(3)

  answer = null
  await act(async () => rerender(charts([], 1, true)))
  expect(screen.getAllByTestId('bar')).toHaveLength(3)
  expect(screen.queryByRole('alert')).toBeNull()
})

test('it loads again at the end of an over, and not after every ball', async () => {
  const { rerender } = render(charts())
  await screen.findAllByTestId('bar')
  const middle = makeBall(2, { score: score({ overs: '0.2' }) })
  await act(async () => rerender(charts([middle])))
  expect(requests).toHaveLength(1)
  serve({ ...FIRST, overs: [OVER_1] })
  const last = makeBall(6, { score: score({ overs: '1.0' }) })
  await act(async () => rerender(charts([middle, last])))
  expect(requests).toHaveLength(2)
  expect(screen.getAllByTestId('bar')).toHaveLength(1)
})

test('which balls change the charts', () => {
  const changes = (ball: Partial<Ball>) => changesCharts(makeBall(3, ball))
  expect(changes({ score: score({ overs: '7.3' }) })).toBe(false)
  expect(changes({ score: score({ overs: '7.0' }) })).toBe(true)
  // A wide right after the over: the overs text is the same, but no over has ended.
  expect(changes({ legal: false, score: score({ overs: '7.0' }) })).toBe(false)
  expect(changes({ score: score({ overs: '7.3', wickets: 10 }) })).toBe(true) // All out.
  expect(changes({ score: score({ overs: '7.3', runs: 21, target: 21 }) })).toBe(true) // Chase won.
  expect(changes({ ballInOver: 1, score: score({ overs: '0.1' }) })).toBe(true) // A new run.
})

test('the axis ends at a round number that is not below the highest value', () => {
  expect(ticksFor(0)).toEqual([0, 5])
  expect(ticksFor(17)).toEqual([0, 5, 10, 15, 20])
  expect(ticksFor(151)).toEqual([0, 50, 100, 150, 200])
  for (let max = 0; max <= 700; max++) {
    const ticks = ticksFor(max)
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(max)
    expect(ticks.length).toBeLessThanOrEqual(6)
  }
})

test('the score text adds up legal balls', () => {
  expect(scoreText(FIRST)).toBe('20/3 (2.2)')
  expect(scoreText({ ...CHASE, overs: [] })).toBe('0/0 (0.0)')
})
