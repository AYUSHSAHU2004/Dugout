import type { Ball } from '../types'
import { kindOf, labelOf, markOf, type Kind } from './ballText'

// Shape and fill differ, not only the colour, so the marks also work for colour-blind fans.
const STYLES: Record<Kind, string> = {
  wicket: 'bg-ball text-ink',
  six: 'bg-light text-ink',
  four: 'border-2 border-light text-light',
  extra: 'border-2 border-dashed border-haze text-light',
  run: 'bg-line text-light',
  dot: 'border border-line text-haze',
}

export default function BallMark({ ball, small = false }: { ball: Ball; small?: boolean }) {
  return (
    <span
      role="img"
      aria-label={labelOf(ball)}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold tabular-nums ${
        small ? 'size-7 text-xs' : 'size-11 text-base'
      } ${STYLES[kindOf(ball)]}`}
    >
      {markOf(ball)}
    </span>
  )
}
