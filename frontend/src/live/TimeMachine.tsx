import { useEffect, useRef, useState, type ReactNode } from 'react'
import ErrorBox from '../ErrorBox'
import type { Ball, MatchDetails } from '../types'
import Scorecard from './Scorecard'
import { headlineOf, sameOver } from './ballText'
import { usePastScorecard } from './usePastScorecard'
import type { Subject } from './useInsights'
import { useRunBalls } from './useRunBalls'

/** details is the live scorecard, and children shows it. onLookBack hears if the fan is looking at an older ball. */
type Props = {
  matchId: string
  balls: Ball[]
  details: MatchDetails
  offline: boolean
  onOpen: (subject: Subject) => void
  onLookBack: (lookingBack: boolean) => void
  children: ReactNode
}

/** A slider over all balls of the current run. At its right end it shows the live scorecard. */
export default function TimeMachine({ matchId, balls, details, offline, onOpen, onLookBack, children }: Props) {
  const [viewed, setViewed] = useState<Ball | null>(null) // null: live.
  const { runBalls, error, retry } = useRunBalls(matchId, balls, details, offline)
  const box = useRef<HTMLDivElement>(null)
  const latest = balls.at(-1)
  const newMatch = viewed !== null && viewed.run !== latest?.run
  // The server knows only the balls of the current run.
  const past = usePastScorecard(matchId, newMatch ? null : (viewed?.seq ?? null), offline)

  const lookingBack = viewed !== null
  useEffect(() => {
    onLookBack(lookingBack)
    return () => onLookBack(false) // The fan went to another tab.
  }, [lookingBack])

  if (!latest) return children // The live scorecard says that no ball has been bowled yet.

  const isThere = viewed !== null && past.details?.match.lastSeq === viewed.seq

  /** The button that was tapped is gone then, so the keyboard focus moves on to the whole view. */
  function backToLive() {
    setViewed(null)
    box.current?.focus({ preventScroll: true })
  }

  return (
    <div ref={box} tabIndex={-1} className="focus:outline-none">
      {newMatch ? null : runBalls ? (
        <Controls runBalls={runBalls} viewed={viewed} onView={setViewed} />
      ) : offline ? (
        <p className="pt-4 text-sm text-haze">You are offline. Looking back at older balls needs internet.</p>
      ) : error ? (
        <ErrorBox text={`Could not load the older balls. ${error.message}`} onRetry={retry} />
      ) : (
        <div role="status" className="mt-4 h-27 animate-pulse rounded-lg bg-line">
          <span className="sr-only">Loading the older balls</span>
        </div>
      )}

      {/* Always in the page, because a screen reader only reads out changes in a region it already knows. */}
      <p role="status" data-testid="time-news" className="sr-only">
        {newMatch ? 'A new match has started.' : isThere ? `Scorecard after ${placeOf(viewed)}, not live.` : ''}
      </p>

      {viewed === null ? (
        children
      ) : (
        <>
          <Banner viewed={viewed} newMatch={newMatch} onBack={backToLive} />
          {past.details && (isThere || (!newMatch && !offline && !past.error)) ? (
            // Until the next one is here, the one before stays, but pale.
            <div aria-busy={!isThere} className={isThere ? '' : 'opacity-40'}>
              <Scorecard details={past.details} onOpen={onOpen} past />
            </div>
          ) : newMatch ? (
            <p className="py-6 text-sm text-haze">This scorecard was not loaded before the match ended.</p>
          ) : offline ? (
            <p className="py-6 text-sm text-haze">You are offline. This scorecard loads when you are back.</p>
          ) : past.error ? (
            <ErrorBox text={`Could not load this scorecard. ${past.error.message}`} onRetry={past.retry} />
          ) : (
            <div role="status" className="mt-4 h-96 animate-pulse rounded-lg bg-line">
              <span className="sr-only">Loading the scorecard</span>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function placeOf(ball: Ball): string {
  return `innings ${ball.innings}, over ${ball.score.overs}`
}

const scoreOf = ({ score }: Ball) => `${score.battingTeam} ${score.runs}/${score.wickets}`

type ControlsProps = { runBalls: Ball[]; viewed: Ball | null; onView: (ball: Ball | null) => void }

function Controls({ runBalls, viewed, onView }: ControlsProps) {
  const first = runBalls[0]
  const latest = runBalls[runBalls.length - 1]
  const current = viewed ?? latest
  const overEnds = runBalls.filter((ball, i) => i === runBalls.length - 1 || !sameOver(ball, runBalls[i + 1]))

  /** The latest ball is the live scorecard. */
  function goTo(seq: number) {
    onView(seq === latest.seq ? null : runBalls.find((ball) => ball.seq === seq)!)
  }

  const overBefore = overEnds.findLast((ball) => ball.seq < current.seq) ?? first
  const overAfter = overEnds.find((ball) => ball.seq > current.seq) ?? latest

  return (
    <section aria-label="Look back at any ball" className="pt-4">
      <p className="flex justify-between gap-3 text-sm">
        <span className="font-bold">{viewed ? `Innings ${viewed.innings}, over ${viewed.score.overs}` : 'Live'}</span>
        <span className="min-w-0 truncate text-haze tabular-nums">{viewed ? headlineOf(viewed) : 'Slide to look back'}</span>
      </p>
      <input
        type="range"
        aria-label="Ball of this match"
        // Without this text a screen reader would read out the seq.
        aria-valuetext={viewed ? `${placeOf(viewed)}, ${headlineOf(viewed)}, ${scoreOf(viewed)}` : 'Live'}
        min={first.seq}
        max={latest.seq}
        value={current.seq}
        onChange={(event) => goTo(Number(event.target.value))}
        className="block h-11 w-full accent-ball"
      />
      <div className="grid grid-cols-4 gap-2 text-sm font-bold">
        <Step label="Previous over" disabled={current.seq === first.seq} onClick={() => goTo(overBefore.seq)}>
          « Over
        </Step>
        <Step label="Previous ball" disabled={current.seq === first.seq} onClick={() => goTo(current.seq - 1)}>
          ‹ Ball
        </Step>
        <Step label="Next ball" disabled={viewed === null} onClick={() => goTo(current.seq + 1)}>
          Ball ›
        </Step>
        <Step label="Next over" disabled={viewed === null} onClick={() => goTo(overAfter.seq)}>
          Over »
        </Step>
      </div>
    </section>
  )
}

type StepProps = { label: string; disabled: boolean; onClick: () => void; children: ReactNode }

/** aria-disabled and not disabled: a button that gets disabled while it is used would lose the keyboard focus. */
function Step({ label, disabled, onClick, children }: StepProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={disabled}
      onClick={() => !disabled && onClick()}
      className="h-11 rounded-lg border border-haze whitespace-nowrap aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
    >
      {children}
    </button>
  )
}

/** Stays below the scoreboard while the fan scrolls, so that old numbers are never taken for live ones. */
function Banner({ viewed, newMatch, onBack }: { viewed: Ball; newMatch: boolean; onBack: () => void }) {
  return (
    <div className="top-(--header-height) z-10 mt-4 flex items-center justify-between gap-3 rounded-lg bg-light px-3 py-2 text-ink lg:top-0 [@media(min-height:500px)]:sticky">
      <p className="min-w-0 text-sm leading-tight font-bold">
        {newMatch && <span className="block">A new match has started.</span>}
        Viewing over {viewed.score.overs}
        {newMatch ? ' of an earlier match' : ''}, not live
      </p>
      <button
        type="button"
        onClick={onBack}
        className="h-12 shrink-0 rounded-lg bg-ink px-4 font-bold text-light focus-visible:outline-ink"
      >
        Back to live
      </button>
    </div>
  )
}
