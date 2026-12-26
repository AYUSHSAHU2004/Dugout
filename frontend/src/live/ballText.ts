import type { Ball, OverRef, Score } from '../types'

export type Kind = 'wicket' | 'six' | 'four' | 'extra' | 'run' | 'dot'

const EXTRA_NAMES = { wide: 'Wide', noball: 'No ball', bye: 'Bye', legbye: 'Leg bye' }
const EXTRA_MARKS = { wide: 'wd', noball: 'nb', bye: 'b', legbye: 'lb' }

export function kindOf(ball: Ball): Kind {
  if (ball.wicket) return 'wicket'
  if (ball.runsBat === 6) return 'six'
  if (ball.runsBat === 4) return 'four'
  if (ball.extraType) return 'extra'
  return ball.runs > 0 ? 'run' : 'dot'
}

/** Short text for the round badge: "W", "4", "2wd". */
export function markOf(ball: Ball): string {
  if (ball.wicket) return ball.runs > 0 ? `${ball.runs}W` : 'W'
  if (ball.extraType) return (ball.runs > 1 ? ball.runs : '') + EXTRA_MARKS[ball.extraType]
  return String(ball.runs)
}

/** The same in words: "Wicket", "Four", "No ball, 5 runs". */
export function labelOf(ball: Ball): string {
  const runs = ball.runs === 1 ? '1 run' : `${ball.runs} runs`
  if (ball.wicket) return ball.runs > 0 ? `Wicket, ${runs}` : 'Wicket'
  const boundary = ball.runsBat === 6 ? 'Six' : ball.runsBat === 4 ? 'Four' : null
  if (ball.extraType) {
    const extra = EXTRA_NAMES[ball.extraType]
    return boundary ? `${boundary}, off a no ball` : `${extra}, ${runs}`
  }
  return boundary ?? (ball.runs === 0 ? 'No run' : runs)
}

/** What happened, made only from the fields of the ball. Shown while there is no commentary line. */
export function detailOf(ball: Ball): string {
  if (ball.wicket) {
    const { playerOut, kind, fielder } = ball.wicket
    switch (kind) {
      case 'caught':
        return `${playerOut} is caught by ${fielder}`
      case 'stumped':
        return `${playerOut} is stumped by ${fielder}`
      case 'run_out':
        return `${playerOut} is run out by ${fielder}`
      case 'lbw':
        return `${playerOut} is out lbw`
      case 'hit_wicket':
        return `${playerOut} is out hit wicket`
      default:
        return `${playerOut} is ${kind}`
    }
  }
  const shot = ball.shot.charAt(0).toUpperCase() + ball.shot.slice(1)
  return `${shot}, ${ball.zone}`
}

/** Six legal balls are done: the server's overs text went up to "13.0". */
export function endsOver(ball: Ball): boolean {
  return ball.legal && ball.score.overs.endsWith('.0')
}

export function changesScorecard(ball: Ball): boolean {
  const { runs, target } = ball.score
  return ball.wicket !== null || endsOver(ball) || (target !== null && runs >= target)
}

const BALLS_PER_INNINGS = 120

/**
 * Runs needed per over. The server sends the target but not this rate, so it is worked out here
 * from the server's own numbers. null in innings 1 and when the innings is over.
 */
export function requiredRate(score: Score): string | null {
  if (score.target === null) return null
  const [overs, balls] = score.overs.split('.').map(Number)
  const ballsLeft = BALLS_PER_INNINGS - (overs * 6 + balls)
  const runsNeeded = score.target - score.runs
  if (ballsLeft <= 0 || runsNeeded <= 0 || score.wickets === 10) return null
  return ((runsNeeded * 6) / ballsLeft).toFixed(2)
}

export function sameOver(a: OverRef, b: OverRef): boolean {
  return a.run === b.run && a.innings === b.innings && a.over === b.over
}
