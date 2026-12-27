import type { Ball, Score } from '../types'
import { endsMatch } from './impact'
import { countText } from './predictionText'
import { isWhole } from './useRunBalls'

/** Insights are about at most this many matches, the newest complete ones. */
const MOST_MATCHES = 10

/** score is the stored one, after the last ball of the innings. */
export type Innings = { team: string; balls: Ball[]; score: Score }

/** A complete match. first batted first. */
export type Match = { run: number; balls: Ball[]; first: Innings; second: Innings }

/**
 * The newest complete matches in these balls, oldest first. The newest run is left out, because it is the current
 * match. A match is also left out if one of its balls is missing, which is normal for the oldest one.
 */
export function matchesOf(balls: Ball[]): Match[] {
  const runs = new Map<number, Ball[]>()
  for (const ball of balls) {
    const own = runs.get(ball.run)
    if (own) own.push(ball)
    else runs.set(ball.run, [ball])
  }
  const current = balls.at(-1)?.run
  return [...runs]
    .filter(([run, own]) => run !== current && isWhole(own) && endsMatch(own[own.length - 1]))
    .map(([, own]) => toMatch(own))
    .slice(-MOST_MATCHES)
}

/** balls are all balls of one complete match. */
export function toMatch(balls: Ball[]): Match {
  return { run: balls[0].run, balls, first: inningsOf(balls, 1), second: inningsOf(balls, 2) }
}

function inningsOf(matchBalls: Ball[], innings: number): Innings {
  const balls = matchBalls.filter((ball) => ball.innings === innings)
  const { score } = balls[balls.length - 1]
  return { team: score.battingTeam, balls, score }
}

// Fewer than these say too little, so then no number is shown.
const FEWEST_BALLS = 30
const FEWEST_DISMISSALS = 3

export const NOT_ENOUGH = 'Not enough balls yet'
export const enoughBalls = (balls: number) => balls >= FEWEST_BALLS
export const enoughDismissals = (dismissals: number) => dismissals >= FEWEST_DISMISSALS

export const PHASES = [
  { name: 'Overs 1–6', first: 1, last: 6 },
  { name: 'Overs 7–15', first: 7, last: 15 },
  { name: 'Overs 16–20', first: 16, last: 20 },
]

export function inPhase(balls: Ball[], phase: { first: number; last: number }): Ball[] {
  return balls.filter((ball) => ball.over >= phase.first && ball.over <= phase.last)
}

export function sum(numbers: number[]): number {
  return numbers.reduce((all, one) => all + one, 0)
}

export type Count = { name: string; count: number }

/** Adds up what belongs to the same name, the highest first. */
export function countBy(items: Count[]): Count[] {
  const counts = new Map<string, number>()
  for (const { name, count } of items) counts.set(name, (counts.get(name) ?? 0) + count)
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
}

/** Runs for each over of 6 legal balls: 7.85. */
export function perOver(runs: number, legalBalls: number): string {
  return ((runs * 6) / legalBalls).toFixed(2)
}

export function matchesText(count: number): string {
  return count === 1 ? '1 match' : `${count} matches`
}

/** Above all insights, so that nobody takes them for real cricket. */
export function labelText(matches: Match[]): string {
  const many = matches.length === 1 ? 'Last match' : `Last ${matches.length} matches`
  return `${many} in the Dugout demo. Players are invented and the match is simulated.`
}

/** "from 34 balls", next to everything that is worked out. */
export const fromBalls = (balls: number) => `from ${countText(balls, 'ball')}`
