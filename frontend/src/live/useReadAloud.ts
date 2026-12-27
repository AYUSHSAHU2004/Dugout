import { useEffect, useRef, useState } from 'react'
import { setInUse } from './crowdSound'

const STARTS_WITHIN_MS = 5_000
const NO_VOICE =
  'No voice is available on this device, so you can only read the text. A voice can be added in the text-to-speech settings of the device.'
const PROBLEMS: Record<string, string> = {
  'voice-unavailable': NO_VOICE,
  'language-unavailable': NO_VOICE,
  'synthesis-unavailable': NO_VOICE,
  'not-allowed': 'The browser blocked the sound. Stop the radio and start it again.',
  network: 'The voice needs internet and could not be reached.',
}

/** Speaks with the browser's own voice. Every text is written in English. */
export function useReadAloud() {
  const [speaking, setSpeaking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null) // Why the last text was not spoken.
  const current = useRef<SpeechSynthesisUtterance | null>(null)
  const timer = useRef(0)
  const supported = 'speechSynthesis' in window

  function speak(text: string, rate = 1) {
    stop()
    // "23/1" is read as "23 for 1", as a commentator says it.
    const speech = new SpeechSynthesisUtterance(text.replace(/(\d+)\/(\d+)/g, '$1 for $2'))
    speech.lang = 'en-IN'
    speech.rate = rate
    const isCurrent = () => current.current === speech
    const fail = (error: string) => {
      if (!isCurrent()) return
      stop()
      setProblem(PROBLEMS[error] ?? 'The last text could not be spoken.')
    }
    speech.onstart = () => {
      if (!isCurrent()) return
      setProblem(null)
      // Some browsers never say that a speech has ended. This is much longer than any voice needs.
      clearTimeout(timer.current)
      timer.current = window.setTimeout(stop, 5_000 + (text.length * 150) / rate)
    }
    speech.onend = () => {
      if (isCurrent()) stop()
    }
    speech.onerror = ({ error }) => fail(error)
    current.current = speech
    setSpeaking(true)
    // Without any voice, some browsers send no event at all.
    timer.current = window.setTimeout(() => fail('voice-unavailable'), STARTS_WITHIN_MS)
    speechSynthesis.speak(speech)
  }

  function stop() {
    clearTimeout(timer.current)
    current.current = null
    setSpeaking(false)
    if (supported) speechSynthesis.cancel()
  }

  /**
   * An iPhone only speaks if the first speech comes from a tap. The answer comes later than the tap, so this
   * says nothing at the tap itself.
   */
  function prepare() {
    speechSynthesis.speak(new SpeechSynthesisUtterance(''))
  }

  // The crowd of the stadium mode is silent while an answer or the radio is spoken.
  useEffect(() => {
    setInUse('voice', speaking)
    return () => setInUse('voice', false)
  }, [speaking])

  // Silent when the fan goes to another tab, and when the page is closed.
  useEffect(() => {
    window.addEventListener('pagehide', stop)
    return () => {
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [])

  /** isSpeaking() is right at once. speaking is right after the next drawing. */
  return { supported, speaking, isSpeaking: () => current.current !== null, problem, speak, stop, prepare }
}
