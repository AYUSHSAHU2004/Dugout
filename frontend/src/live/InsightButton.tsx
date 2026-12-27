import type { ReactNode } from 'react'
import type { Subject } from './useInsights'

type Props = { subject: Subject; onOpen: (subject: Subject) => void; bold?: boolean; children?: ReactNode }

/** A name that opens its insights. children is the text after the name. */
export default function InsightButton({ subject, onOpen, bold = false, children }: Props) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => onOpen(subject)}
      className="min-h-11 min-w-11 max-w-full text-left"
    >
      <span className={`underline decoration-haze decoration-dotted underline-offset-4 ${bold ? 'font-bold' : ''}`}>
        {subject.name}
      </span>
      {children}
    </button>
  )
}
