import { expect, test } from 'vitest'
import { countBy, enoughBalls, enoughDismissals, inPhase, labelText, matchesOf, sum } from './insights'
import {
  battingByPhase, battingOf, bowlingOf, dismissalsOf, duelsOf, formOf, runsByZone, runsText, sentencesOf, summaryOf,
} from './playerStats'
import { resultsOf, teamSummary } from './teamStats'
import { extra, hit, makeMatch, out, times } from './testMatch'
import type { Ball } from '../types'

/** Puts matches one after the other, with seqs that go on, and one ball of the current match at the end. */
function history(...matches: Partial<Ball>[][][]) {
  const balls: Ball[] = []
  matches.forEach(([first, second], i) => balls.push(...makeMatch(i + 1, balls.length + 1, first, second)))
  return [...balls, makeMatch(matches.length + 1, balls.length + 1, [hit(1)], [hit(1)])[0]]
}

const SHORT = [[hit(4)], [hit(1)]]
const matchBalls = (...first: Partial<Ball>[]) => makeMatch(1, 1, first, [hit(0)])

test('only complete matches count: not the current one, and not an oldest one without its first ball', () => {
  const balls = history(SHORT, SHORT, SHORT)
  expect(matchesOf(balls).map((match) => match.run)).toEqual([1, 2, 3])
  expect(matchesOf(balls.slice(1)).map((match) => match.run)).toEqual([2, 3])
  // Also when the last ball of the current match is here already.
  expect(matchesOf(balls.slice(0, -1)).map((match) => match.run)).toEqual([1, 2])
})

test('a match with a hole or without its end does not count', () => {
  const balls = history([[hit(1), hit(1), hit(1)], [hit(1)]], SHORT)
  expect(matchesOf(balls.filter((ball) => ball.seq !== 2)).map((match) => match.run)).toEqual([2])
  expect(matchesOf(balls.filter((ball) => ball.seq !== 4)).map((match) => match.run)).toEqual([2])
  expect(matchesOf([])).toEqual([])
})

test('at most the newest 10 matches', () => {
  const matches = matchesOf(history(...Array.from({ length: 12 }, () => SHORT)))
  expect(matches.map((match) => match.run)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  expect(labelText(matches)).toBe('Last 10 matches in the Dugout demo. Players are invented and the match is simulated.')
  expect(labelText(matches.slice(0, 1))).toMatch(/^Last match in/)
})

test('the sums of the balls are the stored score, in total and over the phases', () => {
  const first = [
    ...times(40, hit(1)), extra('wide', 5), extra('noball', 1, 4), extra('bye', 4), extra('legbye', 1), out('caught'),
    ...times(75, hit(2)), out('run_out', 'A2', hit(1)),
  ]
  const [match] = matchesOf(history([first, [hit(6)]]))
  const { balls, score } = match.first
  expect(score).toMatchObject({ runs: 206, wickets: 2 })
  expect(sum(balls.map((ball) => ball.runs))).toBe(score.runs)

  const { phases } = teamSummary([match], 'Team A')
  expect(sum(phases.map((phase) => phase.runs))).toBe(score.runs)
  expect(sum(phases.map((phase) => phase.wickets))).toBe(score.wickets)
  // The bat and the extras together are the whole score too.
  const extras = sum(balls.map((ball) => ball.extras))
  expect(battingOf(balls, 'A1')!.runs + extras).toBe(score.runs)
})

test('the phases are overs 1 to 6, 7 to 15 and 16 to 20', () => {
  const balls = matchBalls(...times(120, hit(1)))
  expect(battingByPhase(balls, 'A1')).toEqual([
    { name: 'Overs 1–6', balls: 36, runs: 36 },
    { name: 'Overs 7–15', balls: 54, runs: 54 },
    { name: 'Overs 16–20', balls: 30, runs: 30 },
  ])
  expect(inPhase(balls, { first: 7, last: 15 }).map((ball) => ball.over)).toEqual(expect.arrayContaining([7, 15]))
})

test('wides and byes: what counts for the batter and what for the bowler', () => {
  const balls = matchBalls(extra('wide', 5), extra('noball', 1, 4), extra('bye', 4), extra('legbye', 2), hit(3))
  // The wide was not faced. The no ball was, but it is not legal.
  expect(battingOf(balls, 'A1')).toEqual({ runs: 7, balls: 4, out: false })
  // 5 for the wide, 5 for the no ball and 3 off the bat. Byes and leg byes are not the bowler's.
  expect(bowlingOf(balls, 'B7')).toEqual({ runs: 13, legalBalls: 3, wickets: 0 })
  expect(duelsOf(balls, 'A1', 'batter')).toEqual([{ opponent: 'B7', balls: 4, runs: 7, outs: 0 }])
})

test('not out, out, and did not bat', () => {
  const balls = matchBalls(hit(4), out('bowled', 'A1'), hit(1, { batter: 'A3' }))
  expect(runsText(battingOf(balls, 'A1')!)).toBe('4')
  expect(runsText(battingOf(balls, 'A3')!)).toBe('1*')
  // Came in, but never faced a ball.
  expect(battingOf(balls, 'A2')).toEqual({ runs: 0, balls: 0, out: false })
  expect(battingOf(balls, 'A9')).toBeNull()
  expect(bowlingOf(balls, 'A9')).toBeNull()
})

test('a run-out counts for the one who is out, but not for the bowler', () => {
  const balls = matchBalls(hit(1), out('run_out', 'A2', hit(1)), out('run_out', 'A1'))
  expect(battingOf(balls, 'A2')).toEqual({ runs: 0, balls: 0, out: true })
  expect(battingOf(balls, 'A1')).toEqual({ runs: 2, balls: 3, out: true })
  expect(bowlingOf(balls, 'B7')!.wickets).toBe(0)
  expect(duelsOf(balls, 'A1', 'batter')[0].outs).toBe(0)
  expect(duelsOf(balls, 'B7', 'bowler')[0].outs).toBe(0)
  // It is a kind of dismissal, but no shot led to it.
  expect(dismissalsOf(balls, 'A1')).toEqual({ kinds: [{ name: 'run out', count: 1 }], shots: [] })
})

test('form and summary over several matches', () => {
  const matches = matchesOf(history(
    [[hit(6), out('caught')], [out('bowled', 'B1', { bowler: 'A1' })]],
    [[hit(6), hit(0)], [hit(2, { bowler: 'A1' }), hit(1)]],
    [[hit(1, { batter: 'A3', nonStriker: 'A4' })], [hit(1)]],
  ))
  const form = formOf(matches, 'A1')
  expect(form.map((one) => one.batting && runsText(one.batting))).toEqual(['6', '6*', null])
  // 8 for the six, and 26 for the wicket on a ball without a run.
  expect(form.map((one) => one.points)).toEqual([34, 8, 0])
  expect(summaryOf(form)).toEqual({
    innings: 2, runs: 12, balls: 4, highest: { runs: 6, balls: 2, out: false },
    matchesBowled: 2, wickets: 1, legalBalls: 2, runsConceded: 2, best: { runs: 0, legalBalls: 1, wickets: 1 },
  })
  expect(summaryOf(formOf(matches, 'A9'))).toMatchObject({ innings: 0, highest: null, best: null })
})

test('zones and head to head, the biggest first', () => {
  const balls = matchBalls(
    hit(1, { zone: 'covers' }), hit(6, { zone: 'long-on', bowler: 'B8' }), hit(1, { zone: 'covers' }), hit(0, { zone: 'pitch' }),
    out('caught', 'A1', { bowler: 'B8' }),
  )
  expect(runsByZone(balls, 'A1')).toEqual([{ name: 'long-on', count: 6 }, { name: 'covers', count: 2 }])
  expect(duelsOf(balls, 'A1', 'batter')).toEqual([
    { opponent: 'B7', balls: 3, runs: 2, outs: 0 }, { opponent: 'B8', balls: 2, runs: 6, outs: 1 },
  ])
  expect(duelsOf(balls, 'B8', 'bowler')).toEqual([{ opponent: 'A1', balls: 2, runs: 6, outs: 1 }])
  expect(countBy([])).toEqual([])
})

test('small samples: 30 balls and 3 dismissals are the least', () => {
  expect([enoughBalls(29), enoughBalls(30)]).toEqual([false, true])
  expect([enoughDismissals(2), enoughDismissals(3)]).toEqual([false, true])

  expect(sentencesOf(matchBalls(...times(27, hit(1)), out('caught'), out('caught')), 'A1')).toEqual([])
  expect(sentencesOf(matchBalls(...times(30, hit(1))), 'A1')).toEqual(['30 of 30 runs off the bat went to one zone: covers.'])
})

test('two sentences, made from the same numbers', () => {
  const balls = matchBalls(...times(30, hit(1)), out('caught'), out('caught'), out('bowled'))
  expect(sentencesOf(balls, 'A1')).toEqual([
    'Out caught in 2 of the last 3 dismissals.', '30 of 30 runs off the bat went to one zone: covers.',
  ])
  expect(sentencesOf(balls, 'B7')).toEqual([
    '2 of the last 3 wickets taken were caught.', 'Conceded 5.45 runs an over from 33 legal balls.',
  ])
  expect(sentencesOf(matchBalls(...times(3, out('run_out'))), 'A1')).toEqual(['Run out in 3 of the last 3 dismissals.'])
})

test('results: won by runs, won by wickets, all out, and a tie', () => {
  const matches = matchesOf(history(
    [[hit(6)], times(10, out('bowled', 'B1'))],
    [[hit(1)], [out('bowled', 'B1'), hit(2)]],
    [[hit(4)], [hit(4)]],
  ))
  expect(resultsOf(matches, 'Team A')).toEqual([
    { run: 1, battedFirst: true, outcome: 'Won', margin: '6 runs', own: '6/0', other: '0/10' },
    { run: 2, battedFirst: true, outcome: 'Lost', margin: '9 wickets', own: '1/0', other: '2/1' },
    { run: 3, battedFirst: true, outcome: 'Tied', margin: null, own: '4/0', other: '4/0' },
  ])
  expect(resultsOf(matches, 'Team B').map((one) => [one.outcome, one.margin, one.battedFirst])).toEqual([
    ['Lost', '6 runs', false], ['Won', '9 wickets', false], ['Tied', null, false],
  ])
})

test('the numbers of a team', () => {
  const matches = matchesOf(history(
    [[hit(6), extra('wide', 1)], [hit(1, { batter: 'B2' }), extra('wide', 5), out('bowled', 'B1')]],
    [[hit(1), out('caught')], [hit(2)]],
  ))
  const a = teamSummary(matches, 'Team A')
  expect(a).toMatchObject({
    battingFirst: { won: 1, played: 2 }, chasing: { won: 0, played: 0 }, average: 4, highest: 7, lowest: 1,
    extrasPerMatch: 2.5, topScorer: { names: ['A1'], count: 7 }, topWicketTaker: { names: ['A7'], count: 1 },
  })
  expect(a.phases[0]).toEqual({ name: 'Overs 1–6', runs: 8, legalBalls: 3, wickets: 1 })
  const b = teamSummary(matches, 'Team B')
  expect(b).toMatchObject({ chasing: { won: 1, played: 2 }, extrasPerMatch: 0.5, topWicketTaker: { names: ['B7'], count: 1 } })
  expect(b.topScorer).toEqual({ names: ['B1'], count: 2 })
})

test('two players with the most are both named, and nobody is named without a wicket', () => {
  const summary = teamSummary(matchesOf(history([[hit(4), hit(4, { batter: 'A2' })], [hit(1)]])), 'Team A')
  expect(summary.topScorer).toEqual({ names: ['A1', 'A2'], count: 4 })
  expect(summary.topWicketTaker).toBeNull()
})
