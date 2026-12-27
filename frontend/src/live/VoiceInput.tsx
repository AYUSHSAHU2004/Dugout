import { useEffect } from 'react'
import type { SpeechState, useListening } from './useListening'
import { useSavedChoice } from './useSavedChoice'

const LANGUAGES = [
  { code: 'en-IN', name: 'English' },
  { code: 'hi-IN', name: 'हिन्दी' },
] as const

const STATE_TEXT: Record<SpeechState, string> = {
  idle: '',
  starting: 'Waiting for the microphone',
  listening: 'Listening, speak now',
  heard: 'Check the text, then tap Ask',
}

type Props = { listening: ReturnType<typeof useListening>; heard: string; offline: boolean; onStart: () => void }

/** The microphone button with its language. heard is the text in the field, for screen readers. */
export default function VoiceInput({ listening, heard, offline, onStart }: Props) {
  const [language, setLanguage] = useSavedChoice('dugout.voice-language', ['en-IN', 'hi-IN'], 'en-IN')
  const { state, problem } = listening
  const active = state === 'starting' || state === 'listening'

  // "You are offline" must not stay on the screen when the fan is back.
  useEffect(() => {
    if (!offline) listening.setProblem(null)
  }, [offline])

  if (!listening.supported) {
    return <p className="mt-2 text-xs text-haze">Voice input does not work in this browser. Typing always works.</p>
  }

  function onMicrophone() {
    if (state === 'listening') listening.stop()
    else if (state === 'starting') listening.cancel()
    else if (offline) listening.setProblem('You are offline. Voice input needs internet.')
    else {
      onStart()
      listening.start(language)
    }
  }

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        {/* Two shapes and two words, so that the colour is not needed to see that it listens. */}
        <button
          type="button"
          aria-label={active ? 'Stop listening' : 'Speak your question'}
          onClick={onMicrophone}
          className={`flex h-11 items-center gap-2 rounded-lg border-2 px-3 text-sm font-bold ${
            active ? 'border-ball bg-ball text-ink' : 'border-haze'
          }`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-5 ${active ? 'animate-pulse' : ''}`}>
            {active ? (
              <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />
            ) : (
              <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </g>
            )}
          </svg>
          {active ? 'Stop' : 'Speak'}
        </button>
        <div role="group" aria-label="Language you speak" className="flex">
          {LANGUAGES.map(({ code, name }) => (
            <button
              key={code}
              type="button"
              lang={code}
              aria-pressed={code === language}
              onClick={() => {
                if (active) listening.cancel()
                setLanguage(code)
              }}
              className={`h-11 border px-3 text-sm first:rounded-l-lg last:rounded-r-lg ${
                code === language ? 'border-light bg-light font-bold text-ink' : 'border-haze text-haze'
              }`}
            >
              {name}
            </button>
          ))}
        </div>
        <p role="status" data-testid="voice-status" className="text-sm font-bold">
          {STATE_TEXT[state]}
          {state === 'heard' && <span className="sr-only">. The text is: {heard}</span>}
        </p>
      </div>
      {problem && (
        <p role="alert" className="mt-2 rounded-lg border border-ball px-3 py-2 text-sm">
          {problem}
        </p>
      )}
      <p className="mt-1 text-xs text-haze">Your browser may send the audio to its own speech service.</p>
    </div>
  )
}
