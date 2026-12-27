import type { InningsOvers } from '../types'
import Grid from './Grid'
import { CLEAR, LAST_OVER, WIDTH, ticksFor } from './chartScale'

const LEFT = 24
const RIGHT = WIDTH - 2
const BOTTOM = 160
const HEIGHT = 180
const SLOT = (RIGHT - LEFT) / LAST_OVER // The width that belongs to one over.
const BAR = 10
const LETTER = 11 // The height of one W.

/** One bar for each over, and above it one W for each wicket. */
export default function OversChart({ innings }: { innings: InningsOvers }) {
  const { overs } = innings
  const ticks = ticksFor(Math.max(...overs.map((over) => over.runs)))
  // Room for the letters above the highest bar.
  const top = 8 + LETTER * Math.max(...overs.map((over) => over.wickets))
  const y = (runs: number) => BOTTOM - (runs / ticks[ticks.length - 1]) * (BOTTOM - top)
  const middleOf = (over: number) => LEFT + (over - 0.5) * SLOT
  const best = overs.reduce((a, b) => (b.runs > a.runs ? b : a))

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`Bar chart: runs in each over of innings ${innings.innings}. The most were ${best.runs}, in over ${best.over}. The table below has all numbers.`}
      className="mt-1 w-full"
    >
      <Grid
        ticks={ticks}
        left={LEFT}
        right={RIGHT}
        y={y}
        labels={[1, 5, 10, 15, 20].map((over) => ({ text: over, x: middleOf(over) }))}
        labelY={BOTTOM + 15}
      />
      {overs.map(({ over, runs, wickets }) => (
        <g key={over}>
          <rect
            data-testid="bar"
            x={middleOf(over) - BAR / 2}
            y={y(runs)}
            width={BAR}
            height={BOTTOM - y(runs)}
            rx="1.5"
            className={innings.innings === 1 ? 'fill-haze' : 'fill-ball'}
          />
          {Array.from({ length: wickets }, (_, i) => (
            <text
              key={i}
              x={middleOf(over)}
              y={y(runs) - 3 - i * LETTER}
              textAnchor="middle"
              className={`fill-light text-[12px] font-extrabold [font-stretch:75%] ${CLEAR}`}
            >
              W
            </text>
          ))}
          {/* With a mouse: the numbers of this over, wherever the pointer is above it. */}
          <rect x={LEFT + (over - 1) * SLOT} y="0" width={SLOT} height={BOTTOM} fill="transparent">
            <title>{`Over ${over}: ${runs} runs, ${wickets} wickets`}</title>
          </rect>
        </g>
      ))}
    </svg>
  )
}
