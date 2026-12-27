import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball, MatchDetails } from '../types'
import InsightsDialog from './InsightsDialog'
import Scorecard from './Scorecard'
import { extra, hit, makeMatch, out, times } from './testMatch'
import { makeDetails } from './testServer'
import { useInsights } from './useInsights'

let stored: Ball[]
let requests: string[]
let down: boolean

beforeEach(() => {
  stored = []
  requests = []
  down = false
  vi.stubGlobal('fetch', async (path: string) => {
    requests.push(path)
    if (down) throw new TypeError('Failed to fetch')
    return Response.json({ balls: stored, oldestSeq: 1, latestSeq: stored.length })
  })
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** Stores complete matches and the first ball of the current one. */
function store(...matches: Partial<Ball>[][][]) {
  matches.forEach(([first, second], i) => stored.push(...makeMatch(i + 1, stored.length + 1, first, second)))
  stored.push(makeMatch(matches.length + 1, stored.length + 1, [hit(1)], [hit(1)])[0])
}

const details: MatchDetails = {
  ...makeDetails(1),
  scorecard: [{
    innings: 1, battingTeam: 'Team A', runs: 1, wickets: 0, overs: '0.1', runRate: 6, extras: 0,
    batting: [{ name: 'A1', runs: 1, balls: 1, fours: 0, sixes: 0, howOut: null }, { name: 'A9', runs: 0, balls: 0, fours: 0, sixes: 0, howOut: null }],
    bowling: [{ name: 'B7', overs: '0.1', runs: 1, wickets: 0, economy: 6 }],
  }],
}

function Page({ offline = false }: { offline?: boolean }) {
  const insights = useInsights('demo', offline)
  return (
    <>
      <Scorecard details={details} onOpen={insights.open} />
      {insights.subject && <InsightsDialog insights={insights} subject={insights.subject} teams={['Team A', 'Team B']} offline={offline} />}
    </>
  )
}

const settle = () => act(async () => {})
async function tap(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }))
  await settle()
}
const part = (name: string) => within(screen.getByRole('region', { name }))
const cells = (name: string) =>
  part(name).getAllByRole('row').slice(1).map((row) => [...row.children].map((cell) => cell.textContent))

const LONG = [[...times(30, hit(1)), extra('wide', 1), out('caught'), out('bowled'), out('caught')], [hit(4), hit(1)]]
const DNB = [[hit(4, { batter: 'A3', nonStriker: 'A4' })], [hit(1), hit(4)]]

test('the balls are loaded once, on the first tap, and not again for the next name', async () => {
  store(LONG)
  render(<Page />)
  await settle()
  expect(requests).toEqual([])
  await tap(/^A1/)
  expect(requests).toEqual(['/api/matches/demo/balls?since=0'])
  expect(screen.getByRole('dialog', { name: /^A1/ })).toBeTruthy()
  await tap('Close')
  expect(screen.queryByRole('dialog')).toBeNull()
  await tap('B7')
  await tap('Close')
  await tap('Team A')
  expect(requests).toHaveLength(1)
})

test('a player: form, dismissals, phases, zones and head to head, always with the sample', async () => {
  store(LONG, DNB)
  render(<Page />)
  await tap(/^A1/)
  expect(screen.getByText('Last 2 matches in the Dugout demo. Players are invented and the match is simulated.')).toBeTruthy()
  expect(part('In short').getByText('Out caught in 2 of the last 3 dismissals.')).toBeTruthy()
  // 30 runs for 30 balls, and nothing for the match without batting.
  expect(cells('Recent form')).toEqual([['1', '30', '33', '–', '30'], ['2', 'did not bat', '–', '0']])
  expect(part('Recent form').getByText('90.9')).toBeTruthy()
  expect(cells('Dismissals')).toEqual([['caught', '2'], ['bowled', '1']])
  expect(part('Dismissals').getByText('From 3 dismissals')).toBeTruthy()
  // 33 balls faced in overs 1 to 6, and none later.
  expect(cells('Batting by phase')).toEqual([
    ['Overs 1–6', '33', '30', '90.9'],
    ['Overs 7–15', '0', 'Not enough balls yet'],
    ['Overs 16–20', '0', 'Not enough balls yet'],
  ])
  expect(cells('Runs by zone')).toEqual([['covers', '30']])
  expect(cells('Batting against each bowler')).toEqual([['B7', '33', '30', '3 times']])
  expect(screen.queryByRole('region', { name: 'Bowling to each batter' })).toBeNull()
  expect(part('Recent form').getByText('Did not bowl in these matches.')).toBeTruthy()
})

test('a bowler gets the same against each batter', async () => {
  store(LONG)
  render(<Page />)
  await tap('B7')
  expect(cells('Bowling to each batter')).toEqual([['A1', '33', '30', '3 times']])
  expect(screen.queryByRole('region', { name: 'Batting against each bowler' })).toBeNull()
  expect(part('Recent form').getByText('5.64')).toBeTruthy() // 31 runs from 33 legal balls.
})

test('with few balls it says so instead of showing a number', async () => {
  store([[hit(6), out('caught')], [hit(1)]])
  render(<Page />)
  await tap(/^A1/)
  for (const name of ['In short', 'Dismissals', 'Shot played when out', 'Runs by zone']) {
    expect(part(name).getByText('Not enough balls yet')).toBeTruthy()
    expect(part(name).queryByRole('table')).toBeNull()
  }
  expect(cells('Batting against each bowler')).toEqual([['B7', '2', 'Not enough balls yet']])
})

test('a team: results and both teams side by side', async () => {
  store(LONG, DNB, [[hit(4)], [hit(4)]])
  render(<Page />)
  await tap('Team A')
  expect(cells('Results')).toEqual([
    ['1', 'Won by 26 runsbatted first', '31/3', '5/0'],
    ['2', 'Lost by 10 wicketsbatted first', '4/0', '5/0'],
    ['3', 'Tiedbatted first', '4/0', '4/0'],
  ])
  const rows = Object.fromEntries(cells('Side by side').map(([name, ...values]) => [name, values]))
  expect(rows).toMatchObject({
    'Won batting first': ['1 of 3', '0 of 0'],
    'Won chasing': ['0 of 0', '1 of 3'],
    'Average total': ['13.0', '4.7'],
    'Highest total': ['31', '5'],
    'Lowest total': ['4', '4'],
    'Run rate, overs 1–6': ['6.6935 legal balls', 'Not enough balls yet5 legal balls'],
    'Extras given away per match': ['0.0', '0.3'],
    'Most runs': ['A1, 34 runs', 'B1, 14 runs'],
    'Most wickets': ['Nobody yet', 'B7, 3 wickets'],
  })
})

test('no complete match, an error with a retry, and offline', async () => {
  down = true
  const page = render(<Page />)
  await tap('Team A')
  expect(screen.getByRole('alert').textContent).toContain('Could not load the insights.')
  down = false
  stored = [makeMatch(1, 1, [hit(1)], [hit(1)])[0]]
  await tap('Try again')
  expect(screen.getByText(/There is no complete match yet/)).toBeTruthy()

  page.unmount()
  render(<Page offline />)
  await tap('Team A')
  expect(screen.getByText(/You are offline/)).toBeTruthy()
  expect(requests).toHaveLength(2)
})
