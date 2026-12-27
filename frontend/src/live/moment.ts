import type { Ball, InningsSummary } from '../types'
import { detailOf, kindOf, labelOf } from './ballText'

/** What is on a shared picture. Everything comes from one ball or one summary, only the teams from its match. */
export type Moment = {
  kind: 'wicket' | 'six' | 'four' | 'summary'
  word: string
  players: string
  lines: string[]
  battingTeam: string
  score: string
  overs: string
  teams: string[]
}

export function momentOfBall(ball: Ball, teams: string[]): Moment {
  const kind = kindOf(ball) as Moment['kind'] // Only wickets, sixes and fours have a Share button.
  const facts = ball.wicket ? `${detailOf(ball)}.` : ball.extraType === 'noball' ? `${labelOf(ball)}.` : ''
  return {
    kind,
    word: kind.toUpperCase(),
    players: `${ball.bowler} to ${ball.batter}`,
    lines: [facts, ball.commentary ?? (ball.wicket ? '' : `${detailOf(ball)}.`)].filter((line) => line !== ''),
    battingTeam: ball.score.battingTeam,
    score: `${ball.score.runs}/${ball.score.wickets}`,
    overs: `${ball.score.overs} overs`,
    teams,
  }
}

export function momentOfSummary(summary: InningsSummary, teams: string[]): Moment {
  return {
    kind: 'summary',
    word: `INNINGS ${summary.innings}`,
    players: summary.outcome,
    lines: summary.highlights.map((highlight) => highlight.text),
    battingTeam: summary.battingTeam,
    score: `${summary.runs}/${summary.wickets}`,
    overs: `${summary.overs} overs`,
    teams,
  }
}

/** The short text next to the picture, and all there is if the picture cannot be made. */
export function momentText(moment: Moment): string {
  const { word, players, battingTeam, score, overs } = moment
  return `${word}: ${players}. ${battingTeam} ${score} (${overs}). A simulated demo match on Dugout: ${location.origin}`
}
