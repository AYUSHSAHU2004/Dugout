type Props = {
  ticks: number[]
  left: number
  right: number
  y: (runs: number) => number
  labels: { text: number; x: number }[]
  labelY: number
}

/** The lines and numbers behind a chart: runs on the left, overs or matches at the bottom. */
export default function Grid({ ticks, left, right, y, labels, labelY }: Props) {
  return (
    <g className="fill-haze text-[11px] tabular-nums">
      {ticks.map((runs) => (
        <g key={runs}>
          <line x1={left} x2={right} y1={y(runs)} y2={y(runs)} className="stroke-line" />
          <text x={left - 5} y={y(runs) + 4} textAnchor="end">
            {runs}
          </text>
        </g>
      ))}
      {labels.map(({ text, x }) => (
        <text key={text} x={x} y={labelY} textAnchor="middle">
          {text}
        </text>
      ))}
    </g>
  )
}
