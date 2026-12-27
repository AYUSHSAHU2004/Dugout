import type { Ball } from '../types'
import { countText } from './predictionText'

/** What everything is worth in the race for the Player of the Match. The only place with these numbers. */
export const WEIGHTS = {
  run: 1,
  fourBonus: 1,
  sixBonus: 2,
  wicket: 25, // Not for a run-out, because that is not the bowler's.
  dotBall: 1, // A legal ball without any run.
  catchOrStumping: 8,
}

export type Impact = {
  name: string
  points: number
  runs: number
  wickets: number
  catches: number
  stumpings: number
  dotBalls: number
}

/** The points of every player who did something in these balls, best first. */
export function impactOf(balls: Ball[]): Impact[] {
  const players = new Map<string, Impact>()
  function player(name: string): Impact {
    const known = players.get(name) ?? { name, points: 0, runs: 0, wickets: 0, catches: 0, stumpings: 0, dotBalls: 0 }
    players.set(name, known)
    return known
  }

  for (const ball of balls) {
    const batter = player(ball.batter)
    // Only runs off the bat. Extras belong to nobody.
    batter.runs += ball.runsBat
    batter.points += ball.runsBat * WEIGHTS.run
    if (ball.runsBat === 4) batter.points += WEIGHTS.fourBonus
    if (ball.runsBat === 6) batter.points += WEIGHTS.sixBonus

    const bowler = player(ball.bowler)
    if (ball.legal && ball.runs === 0) {
      bowler.dotBalls++
      bowler.points += WEIGHTS.dotBall
    }
    if (ball.wicket && ball.wicket.kind !== 'run_out') {
      bowler.wickets++
      bowler.points += WEIGHTS.wicket
    }

    const fielder = ball.wicket?.fielder
    if (fielder && (ball.wicket?.kind === 'caught' || ball.wicket?.kind === 'stumped')) {
      if (ball.wicket.kind === 'caught') player(fielder).catches++
      else player(fielder).stumpings++
      player(fielder).points += WEIGHTS.catchOrStumping
    }
  }
  return [...players.values()].filter((one) => one.points > 0).sort((a, b) => b.points - a.points)
}

/** "46 runs, 1 wicket". Dot balls only count as a reason for somebody without runs and wickets. */
export function reasonOf({ runs, wickets, catches, stumpings, dotBalls }: Impact): string {
  const reasons: string[] = []
  if (runs > 0) reasons.push(countText(runs, 'run'))
  if (wickets > 0) reasons.push(countText(wickets, 'wicket'))
  if (catches > 0) reasons.push(catches === 1 ? '1 catch' : `${catches} catches`)
  if (stumpings > 0) reasons.push(countText(stumpings, 'stumping'))
  if (dotBalls > 0 && runs === 0 && wickets === 0) reasons.push(countText(dotBalls, 'dot ball'))
  return reasons.join(', ')
}

/** Everybody with the most points. More than one share the award. */
export function winnersOf(race: Impact[]): Impact[] {
  return race.filter((one) => one.points === race[0].points)
}

/** All out, or all 20 overs bowled. */
function isBowledOut({ score }: Ball): boolean {
  return score.wickets === 10 || score.overs === '20.0'
}

/** true from the last ball of innings 1 on. */
export function firstInningsIsOver(latest: Ball): boolean {
  return latest.innings === 2 || isBowledOut(latest)
}

export function endsMatch(ball: Ball): boolean {
  const { runs, target } = ball.score
  return ball.innings === 2 && (isBowledOut(ball) || (target !== null && runs >= target))
}

export type Squad = { team: string; players: string[] }

/** Everybody named in these balls, by team, in the order in which they first appeared. */
export function playersSeen(balls: Ball[], teams: string[]): Squad[] {
  return teams.map((team) => {
    const names = new Set<string>()
    for (const ball of balls) {
      if (ball.score.battingTeam === team) names.add(ball.batter).add(ball.nonStriker)
      else {
        names.add(ball.bowler)
        if (ball.wicket?.fielder) names.add(ball.wicket.fielder)
      }
    }
    return { team, players: [...names] }
  })
}
