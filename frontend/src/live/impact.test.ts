import { expect, test } from 'vitest'
import type { Ball, Wicket } from '../types'
import { endsMatch, firstInningsIsOver, impactOf, playersSeen, reasonOf, winnersOf } from './impact'
import { makeBall } from './testServer'

/** A ball by B7 to A1. Without changes it brings one run. */
const ball = (changes: Partial<Ball> = {}) => makeBall(1, changes)
const runs = (count: number) => ball({ runsBat: count, runs: count })
const wicket = (kind: string, fielder: string | null = null): Partial<Ball> => ({
  runsBat: 0, runs: 0, wicket: { playerOut: 'A1', kind, fielder } as Wicket,
})
const pointsOf = (balls: Ball[]) => Object.fromEntries(impactOf(balls).map((one) => [one.name, one.points]))

test('batting: 1 for each run, 1 extra for a four and 2 extra for a six', () => {
  expect(pointsOf([runs(1)])).toEqual({ A1: 1 })
  expect(pointsOf([runs(3)])).toEqual({ A1: 3 })
  expect(pointsOf([runs(4)])).toEqual({ A1: 5 })
  expect(pointsOf([runs(6)])).toEqual({ A1: 8 })
  expect(pointsOf([runs(1), runs(4), runs(6)])).toEqual({ A1: 14 })
})

test('bowling: 1 for a legal ball without a run', () => {
  expect(pointsOf([runs(0), runs(0), runs(1)])).toEqual({ B7: 2, A1: 1 })
})

test.each(['bowled', 'lbw', 'hit_wicket'])('bowling: 25 for a wicket (%s), and the ball without a run', (kind) => {
  expect(pointsOf([ball(wicket(kind))])).toEqual({ B7: 26 })
})

test.each(['caught', 'stumped'])('fielding: 8 for whoever is named (%s), and the bowler still gets 25', (kind) => {
  expect(pointsOf([ball(wicket(kind, 'B3'))])).toEqual({ B7: 26, B3: 8 })
})

test('a bowler who takes the catch gets both', () => {
  expect(pointsOf([ball(wicket('caught', 'B7'))])).toEqual({ B7: 34 })
})

test('a run-out gives nothing to the bowler and nothing to the fielder', () => {
  expect(pointsOf([ball({ ...wicket('run_out', 'B3'), runsBat: 1, runs: 1 })])).toEqual({ A1: 1 })
})

test('extras give the batter nothing, and the bowler no point either', () => {
  expect(pointsOf([
    ball({ extraType: 'wide', legal: false, runsBat: 0, extras: 5, runs: 5 }),
    ball({ extraType: 'bye', runsBat: 0, extras: 4, runs: 4 }),
    ball({ extraType: 'legbye', runsBat: 0, extras: 1, runs: 1 }),
    ball({ extraType: 'noball', legal: false, runsBat: 0, extras: 1, runs: 1 }),
  ])).toEqual({})
  // Runs hit off a no ball are the batter's, but the extra run is not.
  expect(pointsOf([ball({ extraType: 'noball', legal: false, runsBat: 4, extras: 1, runs: 5 })])).toEqual({ A1: 5 })
})

test('a player collects points from both innings, and the best comes first', () => {
  const race = impactOf([runs(6), runs(1), ball({ ...wicket('caught', 'B3'), innings: 2, batter: 'B7', bowler: 'A1' })])
  expect(race.map((one) => [one.name, one.points])).toEqual([['A1', 35], ['B3', 8]])
  expect(reasonOf(race[0])).toBe('7 runs, 1 wicket')
  expect(reasonOf(race[1])).toBe('1 catch')
})

test('the reasons are short and in good English', () => {
  const none = { name: 'A1', points: 1, runs: 0, wickets: 0, catches: 0, stumpings: 0, dotBalls: 0 }
  expect(reasonOf({ ...none, runs: 1, dotBalls: 9 })).toBe('1 run')
  expect(reasonOf({ ...none, wickets: 2, catches: 2, stumpings: 1, dotBalls: 9 })).toBe('2 wickets, 2 catches, 1 stumping')
  expect(reasonOf({ ...none, dotBalls: 9 })).toBe('9 dot balls')
})

test('the same number of points is a tie', () => {
  const race = impactOf([runs(3), ball({ batter: 'A2', runsBat: 3, runs: 3 }), ball({ batter: 'A3', runsBat: 2, runs: 2 })])
  expect(winnersOf(race).map((one) => one.name)).toEqual(['A1', 'A2'])
  expect(winnersOf([])).toEqual([])
})

test('when the first innings and the match are over', () => {
  const score = (changes: object) => ({ score: { ...ball().score, ...changes } })
  expect(firstInningsIsOver(ball(score({ overs: '19.5', wickets: 9 })))).toBe(false)
  expect(firstInningsIsOver(ball(score({ overs: '20.0' })))).toBe(true)
  expect(firstInningsIsOver(ball(score({ wickets: 10 })))).toBe(true)
  expect(firstInningsIsOver(ball({ innings: 2 }))).toBe(true)

  const second = (changes: object) => ball({ innings: 2, ...score({ target: 50, runs: 49, overs: '19.5', ...changes }) })
  expect(endsMatch(ball(score({ overs: '20.0' })))).toBe(false)
  expect(endsMatch(second({}))).toBe(false)
  expect(endsMatch(second({ runs: 50 }))).toBe(true)
  expect(endsMatch(second({ wickets: 10 }))).toBe(true)
  expect(endsMatch(second({ overs: '20.0' }))).toBe(true)
})

test('the players seen so far are listed under their own team', () => {
  const second = ball({
    ...wicket('caught', 'A5'), innings: 2, batter: 'B1', nonStriker: 'B2', bowler: 'A8',
    score: { ...ball().score, battingTeam: 'Team B' },
  })
  expect(playersSeen([ball(), second], ['Team A', 'Team B'])).toEqual([
    { team: 'Team A', players: ['A1', 'A2', 'A8', 'A5'] },
    { team: 'Team B', players: ['B7', 'B1', 'B2'] },
  ])
})
