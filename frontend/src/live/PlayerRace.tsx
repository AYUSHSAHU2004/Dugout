import { useRef, useState } from 'react'
import ErrorBox from '../ErrorBox'
import InsightButton from './InsightButton'
import { playersSeen, reasonOf, WEIGHTS } from './impact'
import { countText } from './predictionText'
import type { Subject } from './useInsights'
import type { PlayerRaceState, Result } from './usePlayerRace'

const SHOWN = 3

type Props = {
  state: PlayerRaceState
  teams: string[]
  offline: boolean
  onOpen: (subject: Subject) => void
}

/** Who leads the race for the Player of the Match, the fan's own pick, and how the last match ended. */
export default function PlayerRace({ state, teams, offline, onOpen }: Props) {
  const [showInfo, setShowInfo] = useState(false)
  const box = useRef<HTMLElement>(null)
  const { result, run, picked } = state

  /** The button that was tapped is gone then, so the keyboard focus moves on to the whole card. */
  const keepFocus = () => box.current?.focus({ preventScroll: true })

  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-labelledby="player-race"
      className="mt-6 rounded-lg border border-line bg-panel p-4 focus:outline-none"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="player-race" className="font-bold">
          Player of the Match race
        </h2>
        <button
          type="button"
          aria-label="How the points work"
          aria-expanded={showInfo}
          aria-controls="race-info"
          onClick={() => setShowInfo(!showInfo)}
          className="-my-2 -mr-2 flex size-11 shrink-0 items-center justify-center"
        >
          <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-full border-2 border-haze text-sm font-bold">
            {showInfo ? '×' : 'i'}
          </span>
        </button>
      </div>
      <div id="race-info">{showInfo && <Info />}</div>

      {/* Always in the page, because a screen reader only reads out changes in a region it already knows. */}
      <div role="status">{result && <ResultText result={result} isThisMatch={result.run === run} />}</div>
      {result && (
        <button
          type="button"
          onClick={() => {
            state.dismiss()
            keepFocus()
          }}
          className="mt-2 h-11 rounded-lg border-2 border-haze px-4 text-sm font-bold"
        >
          Dismiss result
        </button>
      )}

      <Race state={state} offline={offline} onOpen={onOpen} />

      <h3 className="mt-5 font-bold">Your pick for this match</h3>
      <p role="status" className="text-sm">
        {picked && `✓ You picked ${picked}. It cannot be changed.`}
      </p>
      {!picked &&
        (state.locked ? (
          <p className="text-sm text-haze">
            Locked: the first innings is over. You can pick again in the next match.
          </p>
        ) : (
          <PickForm
            state={state}
            teams={teams}
            onPick={(player) => {
              state.choose(player)
              keepFocus()
            }}
          />
        ))}
    </section>
  )
}

function Info() {
  return (
    <div className="mt-2 rounded-lg bg-night p-3 text-sm">
      <ul className="list-disc space-y-1 pl-4">
        <li>
          Batting: {countText(WEIGHTS.run, 'point')} for each run off the bat, {WEIGHTS.fourBonus} extra for a four and{' '}
          {WEIGHTS.sixBonus} extra for a six.
        </li>
        <li>
          Bowling: {WEIGHTS.wicket} points for each wicket, but not for a run-out, and{' '}
          {countText(WEIGHTS.dotBall, 'point')} for each legal ball without a run.
        </li>
        <li>Fielding: {WEIGHTS.catchOrStumping} points for each catch or stumping.</li>
        <li>Most points wins. Players with the same points share the award.</li>
      </ul>
      <p className="mt-2">
        This is just for fun. Your pick is saved only on this phone or computer. It has nothing to do with your
        predictions, and it gives no points on the leaderboard.
      </p>
    </div>
  )
}

function ResultText({ result, isThisMatch }: { result: Result; isThisMatch: boolean }) {
  const { winners, points, picked } = result
  const names = winners.map((one) => one.name).join(' and ')
  const right = winners.some((one) => one.name === picked)
  return (
    <div className="mt-3 rounded-lg border-2 border-light p-3">
      <p className="text-sm text-haze">{isThisMatch ? 'This match is over' : 'Result of an earlier match'}</p>
      {winners.length === 0 ? (
        <p className="font-bold">Some balls of that match are missing here, so no winner is named.</p>
      ) : winners.length === 1 ? (
        <>
          <p className="text-lg leading-tight font-extrabold">{names} is Player of the Match</p>
          <p className="text-sm">
            {countText(points, 'point')}: {winners[0].reason}
          </p>
        </>
      ) : (
        <p className="text-lg leading-tight font-extrabold">
          {names} share Player of the Match with {countText(points, 'point')} each
        </p>
      )}
      {picked && (
        <p className="mt-2 font-bold">
          {winners.length === 0
            ? `You picked ${picked}.`
            : right
              ? '✓ You picked right.'
              : `✗ You picked ${picked}, but ${names} won instead.`}
        </p>
      )}
    </div>
  )
}

function Race({ state: { race, known, complete, loading, error, retry, picked }, offline, onOpen }: Omit<Props, 'teams'>) {
  if (known.length === 0) return <p className="mt-2 text-sm text-haze">The race starts with the first ball.</p>
  if (loading && !offline) {
    return (
      <div className="mt-3 h-42 animate-pulse rounded-lg bg-line">
        <span className="sr-only">Loading the race</span>
      </div>
    )
  }
  return (
    <>
      {!complete && (
        <p className="mt-2 text-sm">
          <span className="font-bold">Incomplete.</span> Some balls of this match are missing here, so these points are
          not final.{offline && ' You are offline. The rest loads when you are back.'}
        </p>
      )}
      {error && !offline && <ErrorBox text={`Could not load the older balls. ${error.message}`} onRetry={retry} />}
      {race.length === 0 ? (
        <p className="mt-2 text-sm text-haze">The first points come after the first over or the first wicket.</p>
      ) : (
        <ol className="mt-1">
          {race.slice(0, SHOWN).map((one) => (
            <li key={one.name} className="flex items-center gap-3 border-b border-line/60 py-2">
              {/* Players with the same points have the same place. */}
              <span className="score-type w-5 shrink-0 text-2xl">
                {race.filter((other) => other.points > one.points).length + 1}
              </span>
              <span className="min-w-0 flex-1">
                <InsightButton subject={{ kind: 'player', name: one.name }} onOpen={onOpen} bold>
                  {one.name === picked && <span className="ml-2 text-sm font-bold whitespace-nowrap">✓ Your pick</span>}
                  <span className="block text-sm text-haze">{reasonOf(one)}</span>
                </InsightButton>
              </span>
              <span className="shrink-0 text-sm font-bold tabular-nums">{countText(one.points, 'point')}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-2 text-xs text-haze">Updated after every over and every wicket.</p>
    </>
  )
}

type PickFormProps = { state: PlayerRaceState; teams: string[]; onPick: (player: string) => void }

function PickForm({ state: { known, run }, teams, onPick }: PickFormProps) {
  const [choice, setChoice] = useState({ run, player: '' })
  // A choice that was not saved does not move on into the next match.
  const player = choice.run === run ? choice.player : ''
  if (known.length === 0) return <p className="text-sm text-haze">You can pick after the first ball.</p>
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (player) onPick(player)
      }}
    >
      <label htmlFor="player-pick" className="block text-sm text-haze">
        Who will be Player of the Match? You can pick once, until the first innings ends.
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <select
          id="player-pick"
          aria-describedby="player-pick-hint"
          value={player}
          onChange={(event) => setChoice({ run, player: event.target.value })}
          className="h-12 min-w-0 flex-[1_1_10rem] rounded-lg border-2 border-haze bg-night px-3"
        >
          <option value="">Choose a player</option>
          {playersSeen(known, teams).map(({ team, players }) => (
            <optgroup key={team} label={team}>
              {players.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <button
          type="submit"
          aria-disabled={player === ''}
          className="h-12 rounded-lg bg-ball px-5 font-bold text-ink aria-disabled:cursor-not-allowed aria-disabled:bg-line aria-disabled:text-haze"
        >
          Save pick
        </button>
      </div>
      <p id="player-pick-hint" className="mt-2 text-xs text-haze">
        The list has everybody who has played a part so far. It grows during the match.
      </p>
    </form>
  )
}
