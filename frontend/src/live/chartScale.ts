import type { InningsOvers } from '../types'

// Both charts are drawn on a canvas of 320 units, about the width of a small phone. The browser scales it.
export const WIDTH = 320
export const LAST_OVER = 20

/** For text in a chart: an edge in the colour of the page, so that it can be read where it crosses a line. */
export const CLEAR = 'stroke-night stroke-4 [paint-order:stroke]'

/** 10 legal balls are "1.4" overs, as on the scorecard. */
export function oversText(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`
}

/** "98/2 (12.4)". The sum of the overs, which is what the scorecard says too. */
export function scoreText({ overs }: InningsOvers): string {
  const last = overs.at(-1)
  const legalBalls = overs.reduce((sum, over) => sum + over.legalBalls, 0)
  return `${last?.totalRuns ?? 0}/${last?.totalWickets ?? 0} (${oversText(legalBalls)})`
}

/** Round numbers for the axis, from 0 to at least max, in at most 5 steps: 17 gives 0, 5, 10, 15, 20. */
export function ticksFor(max: number): number[] {
  const step = [5, 10, 20, 50, 100].find((size) => max / size <= 5) ?? 200
  const count = Math.max(1, Math.ceil(max / step))
  return Array.from({ length: count + 1 }, (_, i) => i * step)
}
