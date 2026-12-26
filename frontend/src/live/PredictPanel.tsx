import type { ApiError } from '../api'
import ErrorBox from '../ErrorBox'
import { Link } from '../router'
import type { Ball, OverRef, Prediction } from '../types'
import { endsOver, sameOver } from './ballText'
import { bucketText, BUCKETS, countText, overName, resultText } from './predictionText'
import type { Picks } from './usePredictions'

const SHOWN_PICKS = 5

type Props = {
  matchId: string
  next: OverRef
  nextHasStarted: boolean
  nextError: ApiError | null
  onRetryNext: () => void
  latest: Ball | undefined
  loggedIn: boolean
  picks: Picks
}

export default function PredictPanel(props: Props) {
  const { matchId, next, nextHasStarted, nextError, onRetryNext, latest, loggedIn, picks } = props
  return (
    <>
      <section aria-labelledby="next-over" className="mt-4 rounded-lg border border-line bg-panel p-4">
        <h2 id="next-over" className="text-xl font-extrabold">
          {overName(next)}
        </h2>
        <p className="mt-0.5">How many runs will it bring?</p>
        {!loggedIn ? (
          <>
            <p className="mt-3 text-sm text-haze">Pick a bucket before each over and climb the leaderboard.</p>
            <Link
              to={`/login?match=${encodeURIComponent(matchId)}`}
              className="mt-3 flex h-12 items-center justify-center rounded-lg bg-ball font-bold text-ink"
            >
              Log in to predict
            </Link>
          </>
        ) : nextHasStarted && nextError ? (
          <ErrorBox text={`Could not load the next over. ${nextError.message}`} onRetry={onRetryNext} />
        ) : picks.mine === null ? (
          picks.loadError ? (
            <ErrorBox text={picks.loadError.message} onRetry={picks.reload} />
          ) : (
            <div role="status" className="mt-3 h-20 animate-pulse rounded-lg bg-line">
              <span className="sr-only">Loading your picks</span>
            </div>
          )
        ) : (
          <Buckets next={next} locked={nextHasStarted} picks={picks} />
        )}
      </section>
      {loggedIn && picks.mine !== null && (
        <MyPicks predictions={picks.mine.predictions} latest={latest} error={picks.loadError} onRetry={picks.reload} />
      )}
    </>
  )
}

function Buckets({ next, locked, picks }: { next: OverRef; locked: boolean; picks: Picks }) {
  const { mine, sending, problem, pick } = picks
  const picked = mine?.predictions.find((prediction) => sameOver(prediction, next))?.bucket
  const canPick = !locked && !picked && !sending
  // An old problem is only interesting for the over on screen. "Locked" is the reason why that over changed.
  const shownProblem =
    problem && !picked && (sameOver(problem.over, next) || problem.error.code === 'PREDICTION_LOCKED') ? problem : null

  let hint = '10 points for the right bucket, 3 for the one next to it.'
  if (sending) hint = 'Sending your pick'
  else if (picked) hint = 'Your pick is saved. It cannot be changed.'
  else if (locked) hint = 'Locked: this over has started. The next one opens in a moment.'

  return (
    <>
      <div role="group" aria-labelledby="next-over" className="mt-3 grid grid-cols-3 gap-2">
        {BUCKETS.map((bucket) => {
          const chosen = bucket === picked
          return (
            // aria-disabled instead of disabled, so that the button keeps the keyboard focus after the click.
            <button
              key={bucket}
              type="button"
              aria-pressed={chosen}
              aria-disabled={!canPick}
              onClick={() => canPick && pick(next, bucket)}
              className={`flex h-20 flex-col items-center justify-center rounded-lg border-2 ${
                chosen
                  ? 'border-light bg-light text-ink'
                  : canPick
                    ? 'border-haze hover:border-light'
                    : 'cursor-not-allowed border-dashed border-line text-haze'
              }`}
            >
              <span className="score-type text-3xl">{bucketText(bucket)}</span>
              <span className="mt-1 text-xs font-semibold">
                {bucket === sending ? 'Sending' : chosen ? '✓ Your pick' : 'runs'}
              </span>
            </button>
          )
        })}
      </div>
      <p role="status" className="mt-3 text-sm text-haze">
        {hint}
      </p>
      {shownProblem && (
        <ErrorBox
          text={shownProblem.error.message}
          // After a 409 the answer would be the same again.
          onRetry={canPick && shownProblem.error.status !== 409 ? () => pick(next, shownProblem.bucket) : undefined}
        />
      )}
    </>
  )
}

type MyPicksProps = {
  predictions: Prediction[]
  latest: Ball | undefined
  error: ApiError | null
  onRetry: () => void
}

function MyPicks({ predictions, latest, error, onRetry }: MyPicksProps) {
  return (
    <section aria-labelledby="my-picks" className="mt-6">
      <h2 id="my-picks" className="font-bold">
        Your picks
      </h2>
      {error && <ErrorBox text={`Your picks may be out of date. ${error.message}`} onRetry={onRetry} />}
      {predictions.length === 0 ? (
        <p className="mt-1 text-sm text-haze">None yet. Your picks and their points will appear here.</p>
      ) : (
        <ul>
          {predictions.slice(0, SHOWN_PICKS).map((prediction) => (
            <Pick
              key={prediction.id}
              prediction={prediction}
              bowling={latest !== undefined && sameOver(latest, prediction) && !endsOver(latest)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function Pick({ prediction, bowling }: { prediction: Prediction; bowling: boolean }) {
  const { status, points, bucket, overRuns } = prediction
  let detail = `You picked ${bucketText(bucket)}`
  if (status === 'scored') detail += `, it brought ${countText(overRuns!, 'run')}`
  if (status === 'void') detail += '. This over was never bowled.'

  let result = resultText(prediction)
  let style = 'border border-line text-haze'
  if (status === 'open') result = bowling ? 'Locked, being bowled' : 'Waiting'
  else if (points === 10) style = 'bg-ball text-ink'
  else if (points === 3) style = 'border-2 border-light'

  return (
    <li className="flex items-center justify-between gap-3 border-b border-line/60 py-2.5">
      <span className="min-w-0">
        <span className="block font-semibold">{overName(prediction)}</span>
        <span className="block text-sm text-haze">{detail}</span>
      </span>
      <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold tabular-nums ${style}`}>{result}</span>
    </li>
  )
}
