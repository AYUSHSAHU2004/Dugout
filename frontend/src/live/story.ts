import type { Ball, InningsSummary } from '../types'
import { endsMatch, impactOf, winnersOf, type Impact } from './impact'
import { sum, toMatch, type Innings, type Match } from './insights'
import { battingOf, bowlingOf, type Batting, type Bowling } from './playerStats'
import { resultsOf } from './teamStats'
import { isWhole } from './useRunBalls'

/** What a wicket is worth when the turning point is chosen. */
export const WICKET_POINTS = 10

/** One over. average is what this innings brought in 6 legal balls. swing is the number behind the turning point. */
export type StoryOver = {
  innings: number
  team: string
  over: number
  balls: Ball[]
  runs: number
  wickets: number
  average: number
  swing: number
}

export type TopBatter = Batting & { name: string; team: string; innings: number; fours: number; sixes: number }
export type BestBowler = Bowling & { name: string; team: string; innings: number }

/** The recap of one complete match. A part without data is null, and players is then empty. */
export type Story = {
  match: Match
  winner: string | null // null for a tie.
  margin: string | null
  topBatter: TopBatter | null
  bestBowler: BestBowler | null
  bestOver: StoryOver | null
  turningPoint: StoryOver | null
  players: Impact[] // The Player of the Match, or all who share it.
}

/**
 * All balls of the last finished match, or null if there is none or if one of them is missing. An older match is
 * never taken instead.
 */
export function lastFinished(balls: Ball[]): Ball[] | null {
  const latest = balls.at(-1)
  const end = balls.findLast(endsMatch)
  if (!latest || !end || end.run < latest.run - 1) return null
  const own = balls.filter((ball) => ball.run === end.run)
  return isWhole(own) && [1, 2].every((innings) => equalsScore(own.filter((ball) => ball.innings === innings))) ? own : null
}

/** true if the balls of an innings add up to the stored score after its last ball. */
function equalsScore(balls: Ball[]): boolean {
  const score = balls.at(-1)?.score
  return (
    score !== undefined &&
    sum(balls.map((ball) => ball.runs)) === score.runs &&
    balls.filter((ball) => ball.wicket).length === score.wickets
  )
}

/** balls are all balls of one complete match, from lastFinished. */
export function storyOf(balls: Ball[]): Story {
  const match = toMatch(balls)
  const { first, second } = match
  const [result] = resultsOf([match], first.team)
  const overs = [...oversOf(first), ...oversOf(second)]
  const race = impactOf(balls)
  return {
    match,
    winner: result.outcome === 'Tied' ? null : result.outcome === 'Won' ? first.team : second.team,
    margin: result.margin,
    topBatter: topBatterOf(match),
    bestBowler: bestBowlerOf(match),
    bestOver: highest(overs, (over) => over.runs),
    turningPoint: highest(overs, (over) => over.swing),
    players: race.length > 0 ? winnersOf(race) : [],
  }
}

/** The first one with the highest value, or null if nobody has more than 0. */
function highest<T>(items: T[], valueOf: (item: T) => number): T | null {
  const most = Math.max(...items.map(valueOf))
  return most > 0 ? items.find((item) => valueOf(item) === most)! : null
}

function oversOf({ team, balls, score }: Innings): StoryOver[] {
  const legalBalls = balls.filter((ball) => ball.legal).length
  // Without a legal ball the innings was one unfinished over, and that is then also the average.
  const average = legalBalls > 0 ? (score.runs * 6) / legalBalls : score.runs
  return [...new Set(balls.map((ball) => ball.over))].map((over) => {
    const own = balls.filter((ball) => ball.over === over)
    const runs = sum(own.map((ball) => ball.runs))
    const wickets = own.filter((ball) => ball.wicket).length
    const swing = wickets * WICKET_POINTS + Math.abs(runs - average)
    return { innings: own[0].innings, team, over, balls: own, runs, wickets, average, swing }
  })
}

/** Most runs, and with the same runs the fewest balls. */
function topBatterOf({ first, second }: Match): TopBatter | null {
  const batters = [first, second].flatMap(({ team, balls }) =>
    [...new Set(balls.map((ball) => ball.batter))].map((name) => {
      const own = balls.filter((ball) => ball.batter === name)
      return {
        name,
        team,
        innings: balls[0].innings,
        ...battingOf(balls, name)!,
        fours: own.filter((ball) => ball.runsBat === 4).length,
        sixes: own.filter((ball) => ball.runsBat === 6).length,
      }
    }),
  )
  const [top] = batters.sort((a, b) => b.runs - a.runs || a.balls - b.balls)
  return top.runs > 0 ? top : null
}

/** Most wickets, and with the same wickets the fewest runs. innings is the one in which they bowled. */
function bestBowlerOf({ first, second }: Match): BestBowler | null {
  const bowlers = [
    { team: second.team, balls: first.balls },
    { team: first.team, balls: second.balls },
  ].flatMap(({ team, balls }) =>
    [...new Set(balls.map((ball) => ball.bowler))].map((name) => ({
      name,
      team,
      innings: balls[0].innings,
      ...bowlingOf(balls, name)!,
    })),
  )
  const [best] = bowlers.sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
  return best.wickets > 0 ? best : null
}

/** The sentence of the saved innings summary about this player, if there is one. The server has checked it. */
export function sentenceAbout(
  summaries: InningsSummary[],
  run: number,
  { innings, name }: { innings: number; name: string },
  kind: 'top_batter' | 'best_bowler',
): string | null {
  const summary = summaries.find((one) => one.run === run && one.innings === innings)
  return summary?.highlights.find((one) => one.kind === kind && one.text.includes(name))?.text ?? null
}
