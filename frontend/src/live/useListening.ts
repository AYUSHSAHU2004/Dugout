import { useEffect, useRef, useState } from 'react'
import { setInUse } from './crowdSound'

/** The part of the browser's speech recognition that is used here. TypeScript does not know it. */
type Recognition = {
  lang: string
  interimResults: boolean
  onstart: () => void
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onerror: (event: { error: string }) => void
  onend: () => void
  start: () => void
  stop: () => void
  abort: () => void
}

// Chrome and Safari still use the name with "webkit". Firefox has none.
const browser = window as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }

const NOTHING_HEARD = 'No speech was heard. Tap Speak and try again, or type your question.'
const PROBLEMS: Record<string, string> = {
  'no-speech': NOTHING_HEARD,
  'not-allowed': 'The microphone is blocked. Allow it for this site in your browser settings, or type your question.',
  'service-not-allowed': 'This browser does not allow speech recognition here. Please type your question.',
  'audio-capture': 'No microphone was found. Please type your question.',
  network: 'The speech service could not be reached. Check your connection, or type your question.',
  'language-not-supported': 'This browser cannot recognise this language. Please type your question.',
}

export type SpeechState = 'idle' | 'starting' | 'listening' | 'heard'

/** Turns speech into text. onText gets everything heard so far, again and again while the fan speaks. */
export function useListening(onText: (text: string) => void) {
  const [state, setState] = useState<SpeechState>('idle')
  const [problem, setProblem] = useState<string | null>(null)
  // The recognition that may still change the text. A stopped one can send events for a moment longer.
  const current = useRef<Recognition | null>(null)

  const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition

  function start(lang: string) {
    if (!Recognition) return
    cancel()
    const recognition = new Recognition()
    const isCurrent = () => current.current === recognition
    let text = ''
    let failed = false
    recognition.lang = lang
    recognition.interimResults = true // Also the words that it is not sure about yet.
    recognition.onstart = () => {
      if (isCurrent()) setState('listening')
    }
    recognition.onresult = ({ results }) => {
      if (!isCurrent()) return
      text = Array.from(results, (result) => result[0].transcript).join(' ').replace(/\s+/g, ' ').trim()
      if (text !== '') onText(text)
    }
    recognition.onerror = ({ error }) => {
      if (!isCurrent()) return
      failed = true
      setProblem(PROBLEMS[error] ?? 'Speech recognition did not work. Please type your question.')
    }
    // Comes last in every case, also after an error.
    recognition.onend = () => {
      if (!isCurrent()) return
      current.current = null
      setState(text === '' ? 'idle' : 'heard')
      if (text === '' && !failed) setProblem(NOTHING_HEARD)
    }
    current.current = recognition
    setState('starting') // Until the fan has answered the browser's question about the microphone.
    recognition.start()
  }

  /** Ends the listening and forgets what comes after this. The text so far stays. */
  function cancel() {
    const recognition = current.current
    current.current = null
    recognition?.abort()
    setState('idle')
    setProblem(null)
  }

  // The crowd of the stadium mode is silent for as long as the microphone is on.
  const micOn = state === 'starting' || state === 'listening'
  useEffect(() => {
    setInUse('microphone', micOn)
    return () => setInUse('microphone', false)
  }, [micOn])

  // The panel is gone when the fan looks at another tab. The microphone must not stay on then.
  useEffect(() => () => {
    const recognition = current.current
    current.current = null
    recognition?.abort()
  }, [])

  return {
    supported: Recognition !== undefined,
    state,
    problem,
    start,
    /** The fan has finished speaking. The last words may still come. */
    stop: () => current.current?.stop(),
    cancel,
    setProblem,
  }
}
