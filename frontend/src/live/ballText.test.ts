import { expect, test } from 'vitest'
import { changesScorecard, detailOf, headlineOf, kindOf, labelOf, markOf, requiredRate } from './ballText'
import { makeBall } from './testServer'

const score = { battingTeam: 'Team A', runs: 100, wickets: 3, overs: '12.4', runRate: 7.89, target: 167 }

test('every kind of ball has its own mark and words', () => {
  const four = makeBall(1, { runsBat: 4, runs: 4 })
  const six = makeBall(1, { runsBat: 6, runs: 6 })
  const wide = makeBall(1, { runsBat: 0, extras: 2, extraType: 'wide', runs: 2, legal: false })
  const noBallFour = makeBall(1, { runsBat: 4, extras: 1, extraType: 'noball', runs: 5, legal: false })
  const runOut = makeBall(1, { wicket: { playerOut: 'A2', kind: 'run_out', fielder: 'B3' } })
  const dot = makeBall(1, { runsBat: 0, runs: 0 })
  expect([four, six, wide, noBallFour, runOut, dot].map((ball) => [kindOf(ball), markOf(ball), labelOf(ball)])).toEqual([
    ['four', '4', 'Four'],
    ['six', '6', 'Six'],
    ['extra', '2wd', 'Wide, 2 runs'],
    ['four', '5nb', 'Four, off a no ball'],
    ['wicket', '1W', 'Wicket, 1 run'],
    ['dot', '0', 'No run'],
  ])
  expect([four, six, wide, noBallFour, runOut, dot, makeBall(1)].map(headlineOf)).toEqual([
    'FOUR, covers',
    'SIX, covers',
    'Wide, 2 runs',
    'FOUR, covers, off a no ball',
    'WICKET, run out, 1 run',
    'No run',
    '1 run, covers',
  ])
  expect(detailOf(runOut)).toBe('A2 is run out by B3')
  expect(detailOf(dot)).toBe('Push, covers')
})

test('the required rate uses balls left, not the overs text as a number', () => {
  // 67 runs from 120 - 76 = 44 balls.
  expect(requiredRate(score)).toBe('9.14')
  expect(requiredRate({ ...score, overs: '0.0', runs: 0 })).toBe('8.35')
  expect(requiredRate({ ...score, target: null })).toBeNull()
  expect(requiredRate({ ...score, overs: '20.0' })).toBeNull()
  expect(requiredRate({ ...score, runs: 168 })).toBeNull()
  expect(requiredRate({ ...score, wickets: 10 })).toBeNull()
})

test('the scorecard is loaded again after an over, a wicket and a win', () => {
  expect(changesScorecard(makeBall(1))).toBe(false)
  expect(changesScorecard(makeBall(1, { score: { ...score, overs: '13.0' } }))).toBe(true)
  // A wide right after an over ended: the overs text is still "13.0", but no over ended.
  expect(changesScorecard(makeBall(1, { legal: false, score: { ...score, overs: '13.0' } }))).toBe(false)
  expect(changesScorecard(makeBall(1, { wicket: { playerOut: 'A1', kind: 'bowled', fielder: null } }))).toBe(true)
  expect(changesScorecard(makeBall(1, { score: { ...score, runs: 167 } }))).toBe(true)
})
