import type { Ball } from '../types'
import { countBy, inPhase, PHASES, sum, type Count, type Match } from './insights'
import { battingOf, bowlingOf } from './playerStats'
import { countText } from './predictionText'

/** One match, seen from one team. margin is null for a tie. */
export type TeamResult = {
  run: number
  battedFirst: boolean
  outcome: 'Won' | 'Lost' | 'Tied'
  margin: string | null
  own: string
  other: string
}

export function resultsOf(matches: Match[], team: string): TeamResult[] {
  return matches.map(({ run, first, second }) => {
    const battedFirst = first.team === team
    const [own, other] = battedFirst ? [first, second] : [second, first]
    const difference = own.score.runs - other.score.runs
    // The same rule as in ScoreEngine: whoever bats second wins by the wickets that are left.
    const margin =
      second.score.runs > first.score.runs
        ? countText(10 - second.score.wickets, 'wicket')
        : countText(Math.abs(difference), 'run')
    return {
      run,
      battedFirst,
      outcome: difference > 0 ? 'Won' : difference < 0 ? 'Lost' : 'Tied',
      margin: difference === 0 ? null : margin,
      own: `${own.score.runs}/${own.score.wickets}`,
      other: `${other.score.runs}/${other.score.wickets}`,
    }
  })
}

export type Leaders = { names: string[]; count: number }

/** Everybody with the most, because two can share the first place. null if nobody has any. */
function leadersOf(counts: Count[]): Leaders | null {
  const [most] = countBy(counts)
  if (!most || most.count === 0) return null
  const names = countBy(counts).filter((one) => one.count === most.count).map((one) => one.name)
  return { names, count: most.count }
}

export function teamSummary(matches: Match[], team: string) {
  const results = resultsOf(matches, team)
  const batted = matches.map(({ first, second }) => (first.team === team ? first : second))
  const bowled = matches.map(({ first, second }) => (first.team === team ? second : first))
  const totals = batted.map((innings) => innings.score.runs)

  function record(battedFirst: boolean) {
    const own = results.filter((result) => result.battedFirst === battedFirst)
    return { won: own.filter((result) => result.outcome === 'Won').length, played: own.length }
  }

  return {
    battingFirst: record(true),
    chasing: record(false),
    average: sum(totals) / totals.length,
    highest: Math.max(...totals),
    lowest: Math.min(...totals),
    phases: PHASES.map((phase) => {
      const balls = batted.flatMap((innings) => inPhase(innings.balls, phase))
      return {
        name: phase.name,
        runs: sum(balls.map((ball) => ball.runs)),
        legalBalls: balls.filter((ball) => ball.legal).length,
        wickets: balls.filter((ball) => ball.wicket !== null).length,
      }
    }),
    // The extras that this team gave away while it was bowling.
    extrasPerMatch: sum(bowled.flatMap((innings) => innings.balls.map((ball) => ball.extras))) / matches.length,
    topScorer: leadersOf(
      batted.flatMap(({ balls }) =>
        namesOf(balls, 'batter').map((name) => ({ name, count: battingOf(balls, name)!.runs })),
      ),
    ),
    topWicketTaker: leadersOf(
      bowled.flatMap(({ balls }) =>
        namesOf(balls, 'bowler').map((name) => ({ name, count: bowlingOf(balls, name)!.wickets })),
      ),
    ),
  }
}

function namesOf(balls: Ball[], role: 'batter' | 'bowler'): string[] {
  return [...new Set(balls.map((ball) => ball[role]))]
}
