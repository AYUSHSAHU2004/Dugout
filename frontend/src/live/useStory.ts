import { useEffect, useMemo, useState } from 'react'
import { getBalls } from '../api'
import type { Ball, MatchDetails } from '../types'
import { endsMatch } from './impact'
import { lastFinished, storyOf, type Story } from './story'
import { mostBalls } from './useRunBalls'

// More than any match has: 240 legal balls, and 160 more for wides and no balls.
const MOST_BALLS = 400

/** auto: the slides move on by themselves. */
export type OpenStory = { story: Story; auto: boolean }

/**
 * The story of the last finished match, or null as long as one of its balls is missing. A fan who has not seen the
 * whole match needs its older balls. They are loaded once, after the match has ended here or when the Scorecard tab
 * is open (visible).
 */
export function useStory(matchId: string, balls: Ball[], details: MatchDetails | null, visible: boolean, offline: boolean) {
  const [older, setOlder] = useState<Ball[]>([])
  const [askedRun, setAskedRun] = useState(0) // The server has answered for this match.
  const [opened, setOpened] = useState<OpenStory | null>(null) // Stays the same if the next match ends meanwhile.

  const latest = balls.at(-1)
  const matchBalls = lastFinished([...older.filter((ball) => ball.seq < balls[0]?.seq), ...balls])
  const endSeq = matchBalls?.at(-1)?.seq
  const story = useMemo(() => matchBalls && storyOf(matchBalls), [endSeq])

  const end = balls.findLast(endsMatch)
  const lastRun = latest ? (endsMatch(latest) ? latest.run : latest.run - 1) : 0
  const missing = lastRun > 0 && story === null && askedRun !== lastRun && (visible || end?.run === lastRun)

  useEffect(() => {
    if (!missing || offline || details === null) return
    let ignore = false
    // The match ended with this ball, or at most one unfinished match ago.
    const endedBy = end?.run === lastRun ? end.seq : details.match.lastSeq - mostBalls(details)
    getBalls(matchId, Math.max(0, endedBy - MOST_BALLS)).then(
      (answer) => {
        if (ignore) return
        setOlder(answer.balls)
        setAskedRun(lastRun)
      },
      () => {
        // Then no story is offered. The next over tries again.
      },
    )
    return () => {
      ignore = true
    }
  }, [matchId, missing, lastRun, offline, details === null, latest?.over])

  return {
    story,
    opened,
    open(auto: boolean) {
      if (story) setOpened({ story, auto })
    },
    close: () => setOpened(null),
  }
}
