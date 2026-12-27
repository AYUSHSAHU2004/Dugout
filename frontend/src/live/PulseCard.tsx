import ErrorBox from '../ErrorBox'
import type { Bucket, OverRef, Pulse } from '../types'
import { bucketText, BUCKETS, countText, overName } from './predictionText'
import type { PulseState } from './usePulse'

// With only a few fans, a percentage would sound like more than it is.
const FANS_FOR_PERCENT = 5

type Props = { over: OverRef; pulse: PulseState; myBucket: Bucket | undefined; offline: boolean }

/** How the crowd picked for an over that has started. */
export default function PulseCard({ over, pulse: { pulse, error, retry }, myBucket, offline }: Props) {
  return (
    <section aria-labelledby="pulse" className="mt-6">
      <h2 id="pulse" className="font-bold">
        How fans picked
      </h2>
      {/* No live region: it changes with every over, and that would be too much to listen to. */}
      <p className="mt-0.5 text-sm text-haze">
        {overName(over)}
        {pulse && (pulse.fans === 0 ? '. No picks this over.' : `: ${countText(pulse.fans, 'fan')}`)}
      </p>
      {/* Always as high as the three bars, so that nothing below it jumps when the over changes. */}
      <div className="min-h-42">
        {pulse ? (
          <Bars pulse={pulse} myBucket={myBucket} />
        ) : offline ? (
          <p className="mt-2 text-sm text-haze">You are offline. This loads when you are back.</p>
        ) : error ? (
          <ErrorBox text={`Could not load how fans picked. ${error.message}`} onRetry={retry} />
        ) : (
          <div className="mt-2 h-38 animate-pulse rounded-lg bg-line">
            <span className="sr-only">Loading how fans picked</span>
          </div>
        )}
      </div>
    </section>
  )
}

function Bars({ pulse, myBucket }: { pulse: Pulse; myBucket: Bucket | undefined }) {
  return (
    <ul>
      {BUCKETS.map((bucket) => {
        const isMine = bucket === myBucket
        const count = pulse.picks[bucket]
        return (
          <li key={bucket} className="pt-3">
            <p className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-semibold">
                {bucketText(bucket)} runs
                {isMine && <span className="ml-2 text-sm font-bold">✓ Your pick</span>}
              </span>
              <span className="text-sm tabular-nums">{shareText(count, pulse.fans)}</span>
            </p>
            <div aria-hidden="true" className="mt-1 h-3 rounded-full bg-line">
              <div
                className={`h-full rounded-full ${isMine ? 'bg-light' : 'bg-haze'}`}
                style={{ width: count === 0 ? 0 : `${(100 * count) / pulse.fans}%` }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function shareText(count: number, fans: number): string {
  if (fans === 0) return '0 fans'
  if (fans < FANS_FOR_PERCENT) return `${count} of ${countText(fans, 'fan')}`
  return `${Math.round((100 * count) / fans)}%, ${countText(count, 'fan')}`
}
