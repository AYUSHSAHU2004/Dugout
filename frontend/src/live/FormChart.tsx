import Grid from './Grid'
import { CLEAR, WIDTH, ticksFor } from './chartScale'
import { runsText, type Form } from './playerStats'

const LEFT = 26
const RIGHT = WIDTH - 2
const TOP = 18 // Room for the runs above the highest bar.
const BOTTOM = 130
const HEIGHT = 150
const BAR = 16

/** One bar with the runs of each match, oldest first. "46*" is not out, and "–" did not bat. */
export default function FormChart({ form }: { form: Form[] }) {
  const slot = (RIGHT - LEFT) / form.length // The width that belongs to one match.
  const middleOf = (i: number) => LEFT + (i + 0.5) * slot
  const ticks = ticksFor(Math.max(...form.map(({ batting }) => batting?.runs ?? 0)))
  const y = (runs: number) => BOTTOM - (runs / ticks[ticks.length - 1]) * (BOTTOM - TOP)

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label="Bar chart: runs in each match, oldest first. The table below has all numbers."
      className="mt-2 w-full"
    >
      <Grid
        ticks={ticks}
        left={LEFT}
        right={RIGHT}
        y={y}
        labels={form.map((_, i) => ({ text: i + 1, x: middleOf(i) }))}
        labelY={BOTTOM + 15}
      />
      {form.map(({ run, batting }, i) => {
        const top = y(batting?.runs ?? 0)
        return (
          <g key={run}>
            <rect x={middleOf(i) - BAR / 2} y={top} width={BAR} height={BOTTOM - top} rx="1.5" className="fill-ball" />
            <text x={middleOf(i)} y={top - 4} textAnchor="middle" className={`fill-light text-[12px] font-bold ${CLEAR}`}>
              {batting ? runsText(batting) : '–'}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
