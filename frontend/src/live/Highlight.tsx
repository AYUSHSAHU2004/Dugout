import type { Ball } from '../types'
import { kindOf } from './ballText'

export const LOOKS: Record<string, { word: string; style: string }> = {
  wicket: { word: 'WICKET', style: 'bg-ball text-ink' },
  six: { word: 'SIX', style: 'bg-light text-ink' },
  four: { word: 'FOUR', style: 'bg-night border-y-4 border-light text-light' },
}

/**
 * A band that runs once over the names of the players. It never covers the score. Only for the eye:
 * screen readers get the news as text, and with reduced motion it is not shown at all.
 */
export default function Highlight({ ball }: { ball: Ball }) {
  const { word, style } = LOOKS[kindOf(ball)]
  return (
    <div
      aria-hidden="true"
      data-testid="highlight"
      className="pointer-events-none absolute -inset-x-4 inset-y-0 overflow-hidden motion-reduce:hidden lg:inset-x-0"
    >
      <div className={`score-type animate-wipe flex h-full items-center justify-center text-5xl tracking-widest ${style}`}>
        {word}
      </div>
    </div>
  )
}
