import type { Ball } from '../types'
import { kindOf } from './ballText'
import { LOOKS } from './Highlight'

/** The colour that the line of this innings has in the charts. */
const COLOURS: Record<number, string> = { 1: 'var(--color-haze)', 2: 'var(--color-ball)' }

/**
 * Takes the place of the Highlight band while the stadium mode is on: over the names of the players, never over
 * the score. It fades in and out once. Only for the eye, because screen readers get the news as text.
 */
export default function StadiumGlow({ ball, onEnd }: { ball: Ball; onEnd: () => void }) {
  const colour = COLOURS[ball.innings]
  return (
    <div
      aria-hidden="true"
      data-testid="glow"
      onAnimationEnd={onEnd}
      className="score-type animate-glow pointer-events-none absolute -inset-x-4 inset-y-0 flex items-center justify-center text-5xl tracking-widest motion-reduce:hidden lg:inset-x-0"
      style={{
        background: `radial-gradient(ellipse at center, color-mix(in srgb, ${colour} 45%, var(--color-dusk)), var(--color-dusk) 75%)`,
        textShadow: `0 0 24px ${colour}`,
      }}
    >
      {LOOKS[kindOf(ball)].word}
    </div>
  )
}
