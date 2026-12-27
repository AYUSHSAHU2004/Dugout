import type { Story } from './story'

type Props = { story: Story; title: string; onOpen: (auto: boolean) => void; className?: string }

/** Opens the story. Without a mouse or a finger (detail is 0 then) the slides do not move by themselves. */
export default function StoryButton({ story: { winner, margin }, title, onOpen, className = '' }: Props) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => onOpen(event.detail > 0)}
      className={`flex min-h-14 w-full items-center gap-3 rounded-lg border border-haze bg-panel px-4 py-2 text-left ${className}`}
    >
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ball text-ink">
        ▶
      </span>
      <span>
        <span className="block font-bold">{title}</span>
        <span className="block text-sm text-haze">{winner ? `${winner} won by ${margin}` : 'The match was a tie'}</span>
      </span>
    </button>
  )
}
