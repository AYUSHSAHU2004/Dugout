import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { Ball, InningsSummary } from '../types'
import { slidesOf } from './StorySlides'
import { useVisible } from './useCatchUp'
import type { OpenStory } from './useStory'

const SWIPE_PX = 40
const TAP_MS = 300 // Whoever holds longer wanted to pause, not to move on.

type Props = {
  opened: OpenStory
  pick: string | null
  summaries: InningsSummary[]
  latest: Ball | undefined
  offline: boolean
  onClose: () => void
}

/**
 * The story of a finished match, on top of the page. The page behind it goes on as always, so no ball is missed.
 * The bar of the current slide is also the clock: when its animation ends, the next slide comes. So a paused bar
 * is a paused story, and with reduced motion there is no animation and nothing moves on by itself.
 */
export default function StoryDialog({ opened: { story, auto }, pick, summaries, latest, offline, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const slide = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [reducedMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [playing, setPlaying] = useState(auto && !reducedMotion)
  const [held, setHeld] = useState(false)
  const pressed = useRef<{ x: number; at: number } | null>(null)
  const visible = useVisible()

  // The browser keeps the focus inside, closes it with Escape, and puts the focus back on the button that opened it.
  useEffect(() => {
    dialog.current?.showModal()
    slide.current?.focus()
  }, [])

  const slides = slidesOf({ story, pick, summaries, onRead: () => setPlaying(false) })
  const last = slides.length - 1

  function move(step: number) {
    setIndex((current) => Math.min(last, Math.max(0, current + step)))
    slide.current?.scrollTo?.(0, 0)
  }

  /** Keys and buttons are for fans who need their own speed, so from then on nothing moves by itself. */
  function moveByHand(step: number) {
    setPlaying(false)
    move(step)
  }

  function onKeyDown(event: KeyboardEvent) {
    // Enter and the space bar press a button, and that button decides.
    if (event.key !== 'Enter' && event.key !== ' ') setPlaying(false)
    if (event.key === 'ArrowRight') move(1)
    if (event.key === 'ArrowLeft') move(-1)
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest('button')) return
    pressed.current = { x: event.clientX, at: Date.now() }
    setHeld(true)
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (pressed.current === null) return
    const { x, at } = pressed.current
    release()
    const moved = event.clientX - x
    if (Math.abs(moved) >= SWIPE_PX) {
      move(moved < 0 ? 1 : -1)
    } else if (Date.now() - at < TAP_MS) {
      const box = event.currentTarget.getBoundingClientRect()
      move(event.clientX < box.left + box.width / 3 ? -1 : 1)
    }
  }

  function release() {
    pressed.current = null
    setHeld(false)
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="story-title"
      onClose={onClose}
      onKeyDown={onKeyDown}
      className="story floodlit m-auto h-dvh max-h-none w-screen max-w-none flex-col overflow-hidden text-light backdrop:bg-night/90 open:flex sm:h-[min(46rem,calc(100dvh-2rem))] sm:w-[27rem] sm:rounded-2xl sm:border sm:border-haze"
    >
      <LiveStrip latest={latest} storyRun={story.match.run} offline={offline} />
      <div aria-hidden="true" className="flex gap-1 px-4 pt-3">
        {slides.map(({ title }, i) => (
          <span key={title} className="h-1 flex-1 overflow-hidden rounded-full bg-light/25">
            {i < index && <span className="block h-full bg-light" />}
            {i === index && (
              <span
                data-testid="story-clock"
                onAnimationEnd={() => (index < last ? move(1) : setPlaying(false))}
                style={{ animationPlayState: held || !visible ? 'paused' : 'running' }}
                className={`block h-full bg-ball ${playing ? 'animate-story-clock' : ''}`}
              />
            )}
          </span>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 pr-1 pl-4">
        <h2 id="story-title" className="text-sm text-haze">
          Match story<span className="sr-only">: {story.match.first.team} against {story.match.second.team}</span>
        </h2>
        <button type="button" onClick={() => dialog.current?.close()} className="h-11 shrink-0 px-3 text-sm font-bold">
          Close
        </button>
      </div>

      {/* Read out after each move by hand, but not while the slides move by themselves. */}
      <div
        ref={slide}
        role="group"
        aria-label={`Slide ${index + 1} of ${slides.length}`}
        aria-live={playing ? 'off' : 'polite'}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={release}
        onPointerLeave={release}
        onContextMenu={(event) => event.preventDefault()}
        className="flex min-h-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain px-5 select-none focus:outline-none"
      >
        <section key={index} aria-labelledby="slide-title" className="m-auto w-full py-3">
          <h3 id="slide-title" className="text-lg font-bold text-haze">
            {slides[index].title}
          </h3>
          {slides[index].body}
        </section>
      </div>

      <div className="flex items-center justify-between gap-2 p-3 text-sm font-bold">
        <Control onClick={() => moveByHand(-1)} disabled={index === 0}>
          Back
        </Control>
        {!reducedMotion && (
          <Control onClick={() => setPlaying(!playing)} disabled={index === last && !playing}>
            {playing ? 'Pause' : 'Play'}
          </Control>
        )}
        <Control onClick={() => moveByHand(1)} disabled={index === last}>
          Next
        </Control>
      </div>
    </dialog>
  )
}

type ControlProps = { onClick: () => void; disabled: boolean; children: ReactNode }

/** aria-disabled and not disabled, because a disabled button would lose the keyboard focus on the last slide. */
function Control({ onClick, disabled, children }: ControlProps) {
  return (
    <button
      type="button"
      aria-disabled={disabled}
      onClick={() => !disabled && onClick()}
      className="h-11 min-w-20 rounded-lg border border-haze px-4 aria-disabled:cursor-not-allowed aria-disabled:border-line aria-disabled:text-haze"
    >
      {children}
    </button>
  )
}

/** The live score, so that nobody has to close the story to see it. */
function LiveStrip({ latest, storyRun, offline }: { latest: Ball | undefined; storyRun: number; offline: boolean }) {
  const isNewMatch = latest !== undefined && latest.run !== storyRun
  return (
    <p data-testid="story-live" className="flex justify-between gap-3 bg-night px-4 py-2 text-sm">
      <span className="font-bold">{offline ? 'Offline' : 'Live now'}</span>
      {isNewMatch ? (
        <span className="text-right tabular-nums">
          {latest.score.battingTeam}{' '}
          <span className="font-bold">
            {latest.score.runs}/{latest.score.wickets}
          </span>{' '}
          ({latest.score.overs})
        </span>
      ) : (
        <span className="text-right text-haze">The next match is about to start</span>
      )}
    </p>
  )
}
