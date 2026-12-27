import { useEffect, useState } from 'react'
import type { Score } from '../types'
import { changeText, inningsText, LONG_TEXT, missedText, partText, shownParts, type CatchUp, type Missed } from './catchUp'

const CLOSES_AFTER_MS = 30_000

/** now is the live score. paused stops the countdown, as long as the card is not at the top of the screen. */
type Props = {
  catchUp: CatchUp
  now: Score
  paused: boolean
  onShowMissed: (firstSeq: number) => void
  onDismiss: () => void
  onTimeout: () => void
}

export default function CatchUpCard({ catchUp, now, paused, onShowMissed, onDismiss, onTimeout }: Props) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const waits = paused || hovered || focused

  // Starts again from 30 seconds after each pause, and for a new card.
  useEffect(() => {
    if (waits) return
    const timer = setTimeout(onTimeout, CLOSES_AFTER_MS)
    return () => clearTimeout(timer)
  }, [waits, catchUp])

  return (
    <section
      aria-labelledby="catch-up-title"
      data-testid="catch-up"
      // A phone has no mouse to hover with. With a tabIndex, a tap on the card gives it the focus.
      tabIndex={-1}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      className="animate-fade mt-2 mb-3 rounded-lg border border-haze bg-panel p-4"
    >
      <h2 id="catch-up-title" className="text-lg leading-tight font-extrabold">
        {catchUp.type === 'long' ? LONG_TEXT : missedText(catchUp.balls)}
      </h2>
      {catchUp.type === 'long' ? (
        <dl className="mt-2 text-sm">
          <ScoreLine name={now.battingTeam} score={now} />
        </dl>
      ) : (
        <MissedBalls catchUp={catchUp} />
      )}
      <div className="mt-3 flex flex-wrap gap-2 text-sm font-bold">
        {catchUp.type === 'missed' && (
          <button
            type="button"
            onClick={() => onShowMissed(catchUp.firstSeq)}
            className="h-11 rounded-lg bg-light px-4 text-ink"
          >
            Show missed balls
          </button>
        )}
        <button type="button" onClick={onDismiss} className="h-11 rounded-lg border border-haze px-4">
          Dismiss
        </button>
      </div>
    </section>
  )
}

function MissedBalls({ catchUp }: { catchUp: Missed }) {
  const { change, parts } = catchUp
  const between = parts.length - 2

  return (
    <>
      {change && <p className="text-sm font-semibold">{changeText(catchUp)}</p>}
      {shownParts(parts).map((part, i) => (
        <div key={`${part.run}-${part.innings}`} className="mt-2 text-sm">
          {i === 1 && between > 0 && (
            <p className="mb-2 text-haze">
              {between === 1 ? '1 more innings was' : `${between} more innings were`} played in between.
            </p>
          )}
          {change && (
            <h3 className="font-bold">
              {inningsText(catchUp, part)}: {part.battingTeam}
            </h3>
          )}
          <p>{partText(part)}</p>
          <dl className="mt-1">
            {part.from && <ScoreLine name="When you left" score={part.from} />}
            <ScoreLine
              name={part === parts[parts.length - 1] ? 'When you came back' : 'At the end'}
              score={part.to}
            />
          </dl>
        </div>
      ))}
    </>
  )
}

function ScoreLine({ name, score }: { name: string; score: Score }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-haze">{name}</dt>
      <dd className="shrink-0 font-bold tabular-nums">
        {score.runs}/{score.wickets} ({score.overs})
      </dd>
    </div>
  )
}
