import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball } from '../types'
import PlayerRace from './PlayerRace'
import { makeBall, makeDetails } from './testServer'
import { usePlayerRace } from './usePlayerRace'

const TEAMS = ['Team A', 'Team B']

/** The balls in the fake database, and the "since" of every GET /balls. */
let stored: Ball[]
let requests: number[]
let down: boolean

beforeEach(() => {
  localStorage.clear()
  stored = []
  requests = []
  down = false
  vi.stubGlobal('fetch', async (path: string) => {
    if (down) throw new TypeError('Failed to fetch')
    const since = Number(new URL(path, 'http://test').searchParams.get('since'))
    requests.push(since)
    return Response.json({ balls: stored.filter((ball) => ball.seq > since), oldestSeq: 1, latestSeq: stored.at(-1)?.seq })
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

type Hit = { runsBat: number; batter?: string; wicket?: Ball['wicket'] }

/**
 * A very short match of 4 balls. Innings 1 is A1 against B7 and ends all out, innings 2 is B1 against A7 and ends
 * with the winning run.
 */
function match(run: number, firstSeq: number, hits: Hit[]): Ball[] {
  return hits.map((hit, i) => {
    const innings = i < 2 ? 1 : 2
    const [battingTeam, batter, bowler] = innings === 1 ? ['Team A', 'A1', 'B7'] : ['Team B', 'B1', 'A7']
    return makeBall(firstSeq + i, {
      run, innings, ballInOver: (i % 2) + 1, batter: hit.batter ?? batter, nonStriker: `${batter}x`, bowler,
      runsBat: hit.runsBat, runs: hit.runsBat, wicket: hit.wicket ?? null,
      score: {
        battingTeam, runs: i === 3 ? 20 : 5, wickets: i === 1 ? 10 : 0, overs: i === 1 ? '1.0' : '0.1', runRate: 6,
        target: innings === 2 ? 20 : null,
      },
    })
  })
}

/** A1 wins with 9 points, before B1 with 3. */
const A1_WINS = [{ runsBat: 6 }, { runsBat: 1 }, { runsBat: 1 }, { runsBat: 2 }]

type PageProps = { balls: Ball[]; visible?: boolean; offline?: boolean }

function Page({ balls, visible = true, offline = false }: PageProps) {
  const details = makeDetails(balls.at(-1)?.seq ?? 0)
  // As many as useRunBalls may ask for.
  details.scorecard = [{ innings: 1, battingTeam: 'Team A', runs: 0, wickets: 0, overs: '1.0', runRate: 0, extras: 0, batting: [], bowling: [] }]
  const state = usePlayerRace('demo', balls, details, visible, offline)
  return visible ? <PlayerRace state={state} teams={TEAMS} offline={offline} onOpen={() => {}} /> : null
}

const settle = () => act(async () => {})

async function open(props: PageProps) {
  const page = render(<Page {...props} />)
  await settle()
  return (changes: Partial<PageProps>) => {
    page.rerender(<Page {...props} {...changes} />)
    return settle()
  }
}

const rows = () => screen.queryAllByRole('listitem').map((row) => row.textContent)
const spoken = () => screen.getAllByRole('status').map((region) => region.textContent).join('')

function pickPlayer(name: string) {
  fireEvent.change(screen.getByRole('combobox'), { target: { value: name } })
  fireEvent.click(screen.getByRole('button', { name: 'Save pick' }))
}

test('the top 3 with points and reasons, and only new after a wicket or an over', async () => {
  const out = { playerOut: 'A1', kind: 'caught', fielder: 'B3' }
  const plain = { battingTeam: 'Team A', runs: 5, wickets: 1, overs: '0.3', runRate: 6, target: null }
  const balls = [
    makeBall(1, { runsBat: 4, runs: 4 }),
    makeBall(2, { runsBat: 0, runs: 0, wicket: out }),
    makeBall(3, { batter: 'A3', runsBat: 6, runs: 6, score: plain }),
    makeBall(4, { batter: 'A3', runsBat: 6, runs: 6, score: { ...plain, overs: '1.0' } }),
  ]
  const update = await open({ balls: balls.slice(0, 1) })
  expect(screen.getByText('The first points come after the first over or the first wicket.')).toBeTruthy()

  const afterWicket = ['1B71 wicket26 points', '2B31 catch8 points', '3A14 runs5 points']
  await update({ balls: balls.slice(0, 2) })
  expect(rows()).toEqual(afterWicket)
  await update({ balls: balls.slice(0, 3) })
  expect(rows()).toEqual(afterWicket)
  await update({ balls })
  expect(rows()).toEqual(['1B71 wicket26 points', '2A312 runs16 points', '3B31 catch8 points'])
  expect(requests).toEqual([])
})

test('players with the same points have the same place', async () => {
  const balls = match(7, 1, [{ runsBat: 3 }, { runsBat: 3, batter: 'A2' }])
  await open({ balls })
  expect(rows()).toEqual(['1A13 runs3 points', '1A23 runs3 points'])
})

test('older balls are loaded once, and only when the race is looked at', async () => {
  stored = match(7, 101, A1_WINS)
  const update = await open({ balls: stored.slice(2, 3), visible: false })
  expect(requests).toEqual([])
  await update({ visible: true })
  expect(requests).toHaveLength(1)
  expect(screen.queryByText(/Incomplete/)).toBeNull()
  expect(rows()).toEqual(['1A17 runs9 points'])
})

test('one pick, saved on this device, and it cannot be changed', async () => {
  const balls = match(7, 101, A1_WINS)
  await open({ balls: balls.slice(0, 1) })
  expect(screen.getByRole('group', { name: 'Team B' }).textContent).toBe('B7')
  fireEvent.click(screen.getByRole('button', { name: 'Save pick' }))
  expect(localStorage.length).toBe(0)

  pickPlayer('A1')
  expect(spoken()).toBe('✓ You picked A1. It cannot be changed.')
  expect(screen.queryByRole('combobox')).toBeNull()

  cleanup()
  await open({ balls: balls.slice(0, 2) })
  expect(spoken()).toBe('✓ You picked A1. It cannot be changed.')
  expect(rows()).toEqual(['1A1✓ Your pick7 runs9 points'])
})

test('the pick locks with the last ball of the first innings', async () => {
  const balls = match(7, 101, A1_WINS)
  const update = await open({ balls: balls.slice(0, 1) })
  expect(screen.getByRole('combobox')).toBeTruthy()
  await update({ balls: balls.slice(0, 2) })
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(screen.getByText(/Locked: the first innings is over/)).toBeTruthy()
  await update({ balls: balls.slice(0, 3) })
  expect(screen.getByText(/Locked: the first innings is over/)).toBeTruthy()
})

test('the result stays when the next match starts, until it is dismissed, and a new pick is open', async () => {
  const first = match(7, 101, A1_WINS)
  const second = match(8, 105, A1_WINS)
  const update = await open({ balls: first.slice(0, 1) })
  pickPlayer('A1')
  await update({ balls: first.slice(0, 3) })
  expect(screen.queryByText(/is Player of the Match$/)).toBeNull()
  await update({ balls: first })
  expect(spoken()).toContain('This match is overA1 is Player of the Match9 points: 7 runs✓ You picked right.')

  await update({ balls: [...first, ...second.slice(0, 1)] })
  expect(spoken()).toContain('Result of an earlier matchA1 is Player of the Match')
  expect(rows()).toEqual([])
  pickPlayer('B7')
  expect(spoken()).toContain('✓ You picked B7')
  expect(spoken()).toContain('You picked right.')

  cleanup()
  const updateAgain = await open({ balls: [...first, ...second.slice(0, 2)] })
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss result' }))
  expect(spoken()).toBe('✓ You picked B7. It cannot be changed.')
  expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Player of the Match race' }))

  await updateAgain({ balls: [...first, ...second] })
  expect(spoken()).toContain('✗ You picked B7, but A1 won instead.')
})

test('a match can end while another tab is open, and without a pick there is only the winner', async () => {
  const balls = match(7, 101, A1_WINS)
  const next = match(8, 105, A1_WINS)
  const update = await open({ balls: balls.slice(0, 3), visible: false })
  await update({ balls, visible: false })
  await update({ balls: [...balls, next[0]], visible: true })
  expect(spoken()).toBe('Result of an earlier matchA1 is Player of the Match9 points: 7 runs')
})

test('a result that the fan waits for is not replaced by one of a match without their pick', async () => {
  const first = match(7, 101, A1_WINS)
  const second = match(8, 105, [{ runsBat: 1 }, { runsBat: 1 }, { runsBat: 1 }, { runsBat: 6 }])
  const update = await open({ balls: first.slice(0, 1) })
  pickPlayer('A1')
  await update({ balls: first })
  await update({ balls: [...first, ...second] })
  expect(spoken()).toContain('You picked right.')
})

test('a tie shares the award, and either of the two is right', async () => {
  const balls = match(7, 101, [{ runsBat: 3 }, { runsBat: 3, batter: 'A2' }, { runsBat: 1 }, { runsBat: 1 }])
  const update = await open({ balls: balls.slice(0, 1) })
  pickPlayer('A1')
  await update({ balls })
  expect(spoken()).toContain('A1 and A2 share Player of the Match with 3 points each')
  expect(spoken()).toContain('✓ You picked right.')
})

test('with missing balls the race is incomplete and nobody wins', async () => {
  const balls = match(7, 101, A1_WINS)
  stored = balls.slice(1) // The server does not have the first one any more.
  const update = await open({ balls: balls.slice(1, 3) })
  expect(screen.getByText('Incomplete.')).toBeTruthy()
  expect(rows()).toEqual(['1A11 run1 point'])
  await update({ balls: balls.slice(1) })
  expect(screen.queryByText(/is Player of the Match$/)).toBeNull()
  expect(spoken()).toBe('')
})

test('a pick whose match ended while the app was closed gets its result from the server', async () => {
  const first = match(7, 101, A1_WINS)
  const second = match(8, 105, A1_WINS)
  stored = [...first, ...second]
  await open({ balls: first.slice(0, 1) })
  pickPlayer('A1')
  cleanup()
  down = true
  const update = await open({ balls: second.slice(0, 1), visible: false })
  await update({ visible: true })
  expect(spoken()).toBe('')

  down = false
  await update({ visible: true, balls: [{ ...second[0], over: 2 }] })
  expect(spoken()).toContain('✓ You picked right.')
})

test('if the balls of that match are gone, no winner is made up', async () => {
  const first = match(7, 101, A1_WINS)
  const second = match(8, 105, A1_WINS)
  stored = [...first.slice(2), ...second]
  await open({ balls: first.slice(0, 1) })
  pickPlayer('A1')
  cleanup()
  await open({ balls: second.slice(0, 1) })
  expect(spoken()).toBe('Result of an earlier matchSome balls of that match are missing here, so no winner is named.You picked A1.')
})

test('loading, an error with another try, and offline', async () => {
  const balls = match(7, 101, A1_WINS)
  stored = balls
  down = true
  const update = await open({ balls: balls.slice(1, 2) })
  expect(screen.getByRole('alert').textContent).toContain('Could not load the older balls.')
  expect(screen.getByText('Incomplete.')).toBeTruthy()

  await update({ offline: true })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText(/You are offline. The rest loads when you are back./)).toBeTruthy()

  down = false
  await update({ offline: false })
  expect(screen.queryByText('Incomplete.')).toBeNull()
  expect(rows()).toEqual(['1A17 runs9 points'])
})

test('before the first ball there is nothing to pick yet', async () => {
  await open({ balls: [] })
  expect(screen.getByText('The race starts with the first ball.')).toBeTruthy()
  expect(screen.getByText('You can pick after the first ball.')).toBeTruthy()
})

test('the info button explains the points and that it is only for fun', async () => {
  await open({ balls: match(7, 101, A1_WINS).slice(0, 1) })
  const button = screen.getByRole('button', { name: 'How the points work' })
  expect(button.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(button)
  expect(button.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText(/1 point for each run off the bat, 1 extra for a four and 2 extra for a six/)).toBeTruthy()
  expect(screen.getByText(/25 points for each wicket, but not for a run-out/)).toBeTruthy()
  expect(screen.getByText(/saved only on this phone or computer.*no points on the leaderboard/)).toBeTruthy()
})
