import type { ReactNode } from 'react'
import { NOT_ENOUGH } from './insights'

type Props = { title: string; sample: string; enough?: boolean; children: ReactNode }

/** One part of the insights. sample says how much is behind it. With too little, no number is shown at all. */
export default function InsightSection({ title, sample, enough = true, children }: Props) {
  return (
    <section aria-label={title} className="mt-7">
      <h3 className="font-bold">{title}</h3>
      <p className="text-xs text-haze">{sample}</p>
      {enough ? children : <p className="mt-2 text-sm">{NOT_ENOUGH}</p>}
    </section>
  )
}
