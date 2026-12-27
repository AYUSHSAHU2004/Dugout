/** A microphone, or a square while it listens. */
export default function MicIcon({ active, className }: { active: boolean; className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`${className} ${active ? 'animate-pulse' : ''}`}>
      {active ? (
        <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </g>
      )}
    </svg>
  )
}
