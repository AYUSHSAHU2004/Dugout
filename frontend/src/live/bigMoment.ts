import { useEffect, useRef, useState } from 'react'
import type { Ball } from '../types'
import { detailOf, endsOver, kindOf, labelOf } from './ballText'

export function isHighlight(ball: Ball): boolean {
  return ['wicket', 'six', 'four'].includes(kindOf(ball))
}

/**
 * What a screen reader says about a ball. Empty for most of them, because a sentence every 2.5 seconds
 * would drown everything else on the page.
 */
export function newsOf(ball: Ball): string {
  const news: string[] = []
  if (ball.wicket) news.push(`Wicket. ${detailOf(ball)}.`)
  else if (isHighlight(ball)) news.push(`${labelOf(ball)}. ${ball.batter}, ${ball.zone}.`)
  if (endsOver(ball)) news.push(`End of over ${ball.over}.`)
  if (news.length === 0) return ''
  return [...news, `${ball.score.battingTeam} ${ball.score.runs} for ${ball.score.wickets}.`].join(' ')
}

/** The newest ball with news that arrived while the page was open. The balls loaded with the page are not news. */
export function useBigMoment(balls: Ball[]): Ball | null {
  const [moment, setMoment] = useState<Ball | null>(null)
  const seenUpTo = useRef<number | null>(null)

  useEffect(() => {
    const newest = balls.at(-1)
    if (!newest) return
    const before = seenUpTo.current ?? newest.seq
    seenUpTo.current = newest.seq
    // After a reconnect many balls come at once. Then only the last one with news counts.
    const found = balls.findLast((ball) => ball.seq > before && newsOf(ball) !== '')
    if (found) setMoment(found)
  }, [balls])

  return moment
}
