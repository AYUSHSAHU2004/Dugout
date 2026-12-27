import { useEffect, useRef, useState } from 'react'

/** Reads answers with the browser's own voice. Every answer is written in English. */
export function useReadAloud() {
  const [speaking, setSpeaking] = useState(false)
  const current = useRef<SpeechSynthesisUtterance | null>(null)
  const supported = 'speechSynthesis' in window

  function speak(text: string) {
    stop()
    // "23/1" is read as "23 for 1", as a commentator says it.
    const speech = new SpeechSynthesisUtterance(text.replace(/(\d+)\/(\d+)/g, '$1 for $2'))
    speech.lang = 'en-IN'
    const done = () => {
      if (current.current !== speech) return
      current.current = null
      setSpeaking(false)
    }
    speech.onend = done
    speech.onerror = done
    current.current = speech
    setSpeaking(true)
    speechSynthesis.speak(speech)
  }

  function stop() {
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

  // Silent when the fan goes to another tab.
  useEffect(() => stop, [])

  return { supported, speaking, speak, stop, prepare }
}
