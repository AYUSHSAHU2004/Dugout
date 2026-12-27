import { useEffect, useRef, useState } from 'react'
import { getBalls } from '../api'
import type { Ball, MatchDetails } from '../types'
import { changesScorecard } from './ballText'
import { endsMatch, firstInningsIsOver, impactOf, reasonOf, winnersOf } from './impact'
import { isWhole, useRunBalls } from './useRunBalls'

// More balls than any innings has, also with many extras. So this far before a pick, its match had not begun.
const MOST_BALLS = 300

/** seq is the newest ball at the moment of the pick. settled: the result of its match is known. */
type Pick = { run: number; seq: number; player: string; settled: boolean }

/** winners is empty if balls were missing. picked is null for a fan without a pick. */
export type Result = {
  run: number
  winners: { name: string; reason: string }[]
  points: number
  picked: string | null
  dismissed: boolean
}

type Saved = { pick: Pick | null; result: Result | null }

export type PlayerRaceState = ReturnType<typeof usePlayerRace>

const keyOf = (matchId: string) => `dugout.player-race.${matchId}`

function loadSaved(matchId: string): Saved {
  try {
    return JSON.parse(localStorage.getItem(keyOf(matchId)) ?? 'null') ?? { pick: null, result: null }
  } catch {
    return { pick: null, result: null }
  }
}

/**
 * The race for the Player of the Match, the fan's pick and the last result. All of it is worked out here from the
 * balls, and the pick is only on this device. It lives in the match page, so a match can end while another tab is open.
 */
export function usePlayerRace(
  matchId: string,
  balls: Ball[],
  details: MatchDetails | null,
  visible: boolean,
  offline: boolean,
) {
  const [saved, setSaved] = useState(() => loadSaved(matchId))
  const current = useRef(saved) // The same as "saved", but never an old value.
  const latest = balls.at(-1)
  const run = latest?.run
  const pick = saved.pick?.run === run ? saved.pick : null
  // The older balls are only loaded for somebody who looks at the race or has a pick in it.
  const wanted = visible || pick !== null
  const { runBalls, loading, error, retry } = useRunBalls(matchId, balls, details, offline || !wanted)

  function save(change: Partial<Saved>) {
    current.current = { ...current.current, ...change }
    setSaved(current.current)
    try {
      localStorage.setItem(keyOf(matchId), JSON.stringify(current.current))
    } catch {
      // Then the pick is gone after a reload.
    }
  }

  /** Names the winner, but only if every ball of the match is there. */
  function settle(run: number, matchBalls: Ball[]) {
    const { pick, result } = current.current
    const mine = pick?.run === run ? pick : null
    // A result that the fan is waiting for stays until it is dismissed, if they had no pick in the newer match.
    if (!mine && result?.picked && !result.dismissed) return
    const allHere = isWhole(matchBalls) && endsMatch(matchBalls[matchBalls.length - 1])
    const winners = allHere ? winnersOf(impactOf(matchBalls)) : []
    save({
      pick: mine ? { ...mine, settled: true } : pick,
      result: {
        run,
        winners: winners.map((one) => ({ name: one.name, reason: reasonOf(one) })),
        points: winners[0]?.points ?? 0,
        picked: mine?.player ?? null,
        dismissed: false,
      },
    })
  }

  // The match has just ended. The next one starts within seconds, and then its balls are not in runBalls any more.
  const ended = runBalls !== null && endsMatch(runBalls[runBalls.length - 1])
  useEffect(() => {
    if (ended && current.current.result?.run !== run) settle(run!, runBalls)
  }, [ended, run])

  // The match of the pick ended while the fan was away, or while balls were missing. So its balls are loaded once
  // more. If that fails, it is tried again with the next over.
  const old = saved.pick && run !== undefined && saved.pick.run < run && !saved.pick.settled ? saved.pick : null
  useEffect(() => {
    if (!old || offline) return
    let ignore = false
    getBalls(matchId, Math.max(0, old.seq - MOST_BALLS)).then(
      (answer) => {
        if (!ignore) settle(old.run, answer.balls.filter((ball) => ball.run === old.run))
      },
      () => {},
    )
    return () => {
      ignore = true
    }
  }, [matchId, old?.run, latest?.over, offline])

  const known = runBalls ?? balls.filter((ball) => ball.run === run)
  // Only up to the last wicket or the end of the last over, so that the names do not jump with every ball.
  const counted = known.slice(0, known.findLastIndex(changesScorecard) + 1)

  return {
    race: impactOf(counted),
    known,
    complete: runBalls !== null,
    loading,
    error,
    retry,
    run,
    locked: latest !== undefined && firstInningsIsOver(latest),
    picked: pick?.player ?? null,
    choose(player: string) {
      if (!latest || pick || firstInningsIsOver(latest)) return
      save({ pick: { run: latest.run, seq: latest.seq, player, settled: false } })
    },
    result: saved.result?.dismissed ? null : saved.result,
    /** The fan's pick in the current or the last match, also after its result was dismissed. */
    pickOf(run: number): string | null {
      if (saved.pick?.run === run) return saved.pick.player
      return saved.result?.run === run ? saved.result.picked : null
    },
    dismiss() {
      if (current.current.result) save({ result: { ...current.current.result, dismissed: true } })
    },
  }
}
