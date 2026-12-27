/** "9:42 PM", or "26 Dec, 9:42 PM" if that was not today. */
export function timeText(time: number, now = new Date()): string {
  const date = new Date(time)
  const clock = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (date.toDateString() === now.toDateString()) return clock
  return `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${clock}`
}

/** Says that the match on the screen is old, and how old. */
export default function OfflineBanner({ updatedAt }: { updatedAt: number }) {
  return (
    // From edge to edge, and exactly as high as the line about the fans, so that nothing below it moves.
    <p className="-mx-4 h-11 bg-light px-4 text-sm leading-11 font-bold text-ink">
      Offline, last updated {timeText(updatedAt)}
    </p>
  )
}
