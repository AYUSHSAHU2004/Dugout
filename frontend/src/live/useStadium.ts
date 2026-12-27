import { useEffect, useRef, useState } from 'react'
import type { Ball } from '../types'
import { kindOf } from './ballText'
import { closeSound, playCrowd, soundSupported, stopCrowd, unlockSound, type CrowdKind } from './crowdSound'
import { useVisible } from './useCatchUp'
import { useSavedChoice } from './useSavedChoice'

/** Balls that come within this time count as one event, and only the newest of them is celebrated. */
const TOGETHER_MS = 100
const VIBRATE_MS: Record<CrowdKind, number> = { four: 80, six: 150, wicket: 200 }

/**
 * Sound, vibration and a glow for a live four, six or wicket. moment is the newest one that came live.
 * busy is true while the fan looks at something that is not live.
 */
export function useStadium(moment: Ball | null, busy: boolean) {
  const [choice, setChoice] = useSavedChoice('dugout.stadium', ['off', 'on'], 'off')
  const [mute, setMute] = useSavedChoice('dugout.stadium-muted', ['off', 'on'], 'off')
  const [glow, setGlow] = useState<Ball | null>(null)
  const visible = useVisible()
  const tapped = useRef(false) // Since the page was loaded. Before that, browsers block sound and vibration.
  const on = choice === 'on'
  const muted = mute === 'on'
  const allowed = on && visible && !busy
  const now = useRef({ allowed, muted }) // What is true when the timer below ends.
  now.current = { allowed, muted }

  function onTap() {
    tapped.current = true
    unlockSound()
  }

  // After a reload the mode is still on, but the sound has to wait for the next tap anywhere on the page.
  useEffect(() => {
    if (!on) return
    window.addEventListener('click', onTap, true)
    window.addEventListener('keydown', onTap, true)
    return () => {
      window.removeEventListener('click', onTap, true)
      window.removeEventListener('keydown', onTap, true)
      closeSound()
    }
  }, [on])

  useEffect(() => {
    if (!moment || !now.current.allowed) return
    const timer = window.setTimeout(() => {
      if (now.current.allowed) celebrate(moment)
    }, TOGETHER_MS)
    return () => clearTimeout(timer)
  }, [moment])

  // Hidden, switched off, or looking at something old: what is still going on ends at once.
  useEffect(() => {
    if (allowed) return
    stopCrowd()
    setGlow(null)
  }, [allowed])

  function celebrate(ball: Ball) {
    const kind = kindOf(ball) as CrowdKind
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setGlow(ball)
    if (!now.current.muted) playCrowd(kind)
    if (tapped.current && 'vibrate' in navigator) navigator.vibrate(VIBRATE_MS[kind])
  }

  return {
    on,
    muted,
    soundSupported: soundSupported(),
    glow,
    endGlow: () => setGlow(null),
    toggle: () => {
      if (!on) onTap() // This tap counts too.
      setChoice(on ? 'off' : 'on')
    },
    toggleMute: () => {
      if (!muted) stopCrowd()
      setMute(muted ? 'off' : 'on')
    },
  }
}

export type Stadium = ReturnType<typeof useStadium>
