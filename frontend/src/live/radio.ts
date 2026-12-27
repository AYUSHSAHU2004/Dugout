import type { Ball, Score } from '../types'
import { detailOf, endsOver, labelOf } from './ballText'
import { isHighlight } from './bigMoment'

/** Older news than this is not spoken any more. 6 balls are about 12 seconds. */
const MAX_BEHIND = 6

export function scoreText(score: Score): string {
  return `${score.battingTeam} ${score.runs} for ${score.wickets}`
}

/** What the radio says about a ball, made only from the fields of that ball. Empty for all other balls. */
export function radioText(ball: Ball): string {
  const parts: string[] = []
  if (ball.wicket) {
    parts.push(`Wicket! ${detailOf(ball)}.`)
    if (ball.commentary !== null) parts.push(ball.commentary)
  } else if (isHighlight(ball)) {
    parts.push(`${labelOf(ball)}!`, ball.commentary ?? `${ball.batter}, ${ball.zone}.`)
  }
  if (endsOver(ball)) parts.push(`End of over ${ball.over}.`)
  if (parts.length === 0) return ''
  return [...parts, `${scoreText(ball.score)}.`].join(' ')
}

/**
 * The one ball to speak about next. waiting is the ball that could not be spoken yet, fresh are the balls
 * since then. The newest wicket goes first, then the newest other item. Everything else is dropped.
 */
export function nextItem(waiting: Ball | null, fresh: Ball[]): Ball | null {
  const newest = fresh.at(-1)
  if (!newest) return waiting
  const known = waiting ? [waiting, ...fresh] : fresh
  const items = known.filter((ball) => newest.seq - ball.seq <= MAX_BEHIND && radioText(ball) !== '')
  return items.findLast((ball) => ball.wicket !== null) ?? items.at(-1) ?? null
}
