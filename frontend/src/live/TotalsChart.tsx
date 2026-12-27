import type { InningsOvers } from '../types'
import Grid from './Grid'
import { CLEAR, LAST_OVER, WIDTH, scoreText, ticksFor } from './chartScale'

const LEFT = 30
const RIGHT = WIDTH - 30 // Leaves room for "Inn 1" after the last over.
const TOP = 12
const BOTTOM = 190
const HEIGHT = 210
const LABEL_GAP = 13

// The dashes and the names tell the innings apart, also without seeing the colours.
const LINE = {
  1: { stroke: 'stroke-haze', fill: 'fill-haze', dashes: '6 4' },
  2: { stroke: 'stroke-ball', fill: 'fill-ball', dashes: undefined },
}

type Point = { x: number; y: number }

/** One line for each innings, from 0 to its score so far, and the target of a chase. */
export default function TotalsChart({ innings }: { innings: InningsOvers[] }) {
  const target = innings.at(-1)!.target
  const totals = innings.map((one) => one.overs.at(-1)?.totalRuns ?? 0)
  const ticks = ticksFor(Math.max(...totals, target ?? 0))
  const x = (overs: number) => LEFT + (overs / LAST_OVER) * (RIGHT - LEFT)
  const y = (runs: number) => BOTTOM - (runs / ticks[ticks.length - 1]) * (BOTTOM - TOP)

  const lines = innings.map((one) => ({
    ...LINE[one.innings as 1 | 2],
    name: `Inn ${one.innings}`,
    points: [
      { x: x(0), y: y(0) },
      // An unfinished over ends between two whole ones: after 2 of its 6 balls at a third.
      ...one.overs.map((over) => ({ x: x(over.over - 1 + over.legalBalls / 6), y: y(over.totalRuns) })),
    ],
  }))
  const ends = lines.map((line) => line.points.at(-1)!)

  return (
    <>
      <ul className="space-y-1 text-sm">
        {innings.map((one) => (
          <li key={one.innings} className="flex items-center gap-2">
            <svg aria-hidden="true" viewBox="0 0 28 4" className="w-7 shrink-0">
              <Line points={[{ x: 0, y: 2 }, { x: 28, y: 2 }]} {...LINE[one.innings as 1 | 2]} />
            </svg>
            <span>
              Innings {one.innings}: {one.battingTeam} {scoreText(one)}
            </span>
          </li>
        ))}
      </ul>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Line chart: total runs over by over. ${innings
          .map((one) => `Innings ${one.innings}: ${scoreText(one)}`)
          .join(', ')}${target === null ? '' : `, target ${target}`}. The table below has all numbers.`}
        className="mt-1 w-full"
      >
        <Grid
          ticks={ticks}
          left={LEFT}
          right={RIGHT}
          y={y}
          labels={[0, 5, 10, 15, 20].map((over) => ({ text: over, x: x(over) }))}
          labelY={BOTTOM + 15}
        />
        {target !== null && (
          <g data-testid="target">
            <line x1={LEFT} x2={RIGHT} y1={y(target)} y2={y(target)} strokeWidth="1.5" strokeDasharray="1.5 3" className="stroke-light" />
            <text x={LEFT + 4} y={y(target) - 4} className={`fill-light text-[12px] font-bold ${CLEAR}`}>
              Target {target}
            </text>
          </g>
        )}
        {lines.map((line, i) => (
          <g key={line.name} data-testid={line.name}>
            <Line points={line.points} stroke={line.stroke} dashes={line.dashes} />
            <circle cx={ends[i].x} cy={ends[i].y} r="4" className={line.fill} />
            <text
              x={ends[i].x + 7}
              y={labelY(ends, i) + 4}
              className={`fill-light text-[11px] font-bold [font-stretch:75%] ${CLEAR}`}
            >
              {line.name}
            </text>
          </g>
        ))}
      </svg>
    </>
  )
}

function Line({ points, stroke, dashes }: { points: Point[]; stroke: string; dashes?: string }) {
  return (
    <polyline
      points={points.map((point) => `${point.x},${point.y}`).join(' ')}
      fill="none"
      strokeWidth="2.5"
      strokeLinejoin="round"
      strokeDasharray={dashes}
      className={stroke}
    />
  )
}

/** Beside the end of the line. If both lines end at nearly the same place, the second name moves up or down. */
function labelY(ends: Point[], i: number): number {
  const { x, y } = ends[i]
  if (i === 0 || Math.abs(x - ends[0].x) > 35 || Math.abs(y - ends[0].y) >= LABEL_GAP) return y
  return y < ends[0].y ? ends[0].y - LABEL_GAP : ends[0].y + LABEL_GAP
}
