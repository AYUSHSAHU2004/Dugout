import type { Status } from './useMatchSocket'

type Props = { status: Status; hasConnected: boolean; caughtUp: number }

function pillText({ status, hasConnected, caughtUp }: Props): string {
  if (status === 'offline') return 'Offline'
  if (status === 'catching up') return 'Catching up'
  if (status === 'connecting') return hasConnected ? 'Reconnecting' : 'Connecting'
  if (caughtUp > 0) return `Caught up ${caughtUp} ${caughtUp === 1 ? 'ball' : 'balls'}`
  return 'Live'
}

export default function StatusPill(props: Props) {
  const live = props.status === 'live'
  return (
    <span
      role="status"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
        live ? 'bg-ball text-ink' : 'border border-haze text-light'
      }`}
    >
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${live ? 'bg-ink' : 'border border-light'} ${
          props.status === 'connecting' || props.status === 'catching up' ? 'animate-pulse' : ''
        }`}
      />
      {pillText(props)}
    </span>
  )
}
