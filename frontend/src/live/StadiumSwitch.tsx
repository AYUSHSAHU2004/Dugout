import type { Stadium } from './useStadium'

/** Turns the stadium mode on and off. The mute button is only there while there is something to mute. */
export default function StadiumSwitch({ stadium }: { stadium: Stadium }) {
  const { on, muted } = stadium
  return (
    <div className="flex shrink-0 items-center">
      {on && stadium.soundSupported && (
        <button
          type="button"
          aria-label="Mute the crowd"
          aria-pressed={muted}
          onClick={stadium.toggleMute}
          className="flex size-11 items-center justify-center"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" strokeLinejoin="round" />
            <path d={muted ? 'M17 9l5 6M22 9l-5 6' : 'M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11'} />
          </svg>
        </button>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={stadium.toggle}
        className="-mr-1 flex h-11 items-center gap-2 px-1 text-sm font-bold whitespace-nowrap"
      >
        Stadium mode
        <span
          aria-hidden="true"
          className={`flex h-6 w-10 items-center rounded-full border-2 px-0.5 ${
            on ? 'justify-end border-light bg-light' : 'border-haze'
          }`}
        >
          <span className={`size-4 rounded-full ${on ? 'bg-ink' : 'bg-haze'}`} />
        </span>
      </button>
    </div>
  )
}
