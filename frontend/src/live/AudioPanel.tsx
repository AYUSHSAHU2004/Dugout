import { useEffect, useRef, useState } from 'react'
import type { Ball, Score } from '../types'
import Choice from './Choice'
import LanguageChoice, { useVoiceLanguage } from './LanguageChoice'
import MicIcon from './MicIcon'
import { nextItem, radioText, scoreText } from './radio'
import type { Ask } from './useAsk'
import { useListening } from './useListening'
import { useReadAloud } from './useReadAloud'
import { useSavedChoice } from './useSavedChoice'

const SPEEDS = ['Slow', 'Normal', 'Fast']
const RATES: Record<string, number> = { Slow: 0.8, Normal: 1, Fast: 1.3 }

type Props = { balls: Ball[]; score: Score; ask: Ask; offline: boolean }

/** The match as a radio, and questions by voice. Everything stops when the fan goes to another tab. */
export default function AudioPanel({ balls, score, ask, offline }: Props) {
  const [radioOn, setRadioOn] = useState(false)
  const [caption, setCaption] = useState('')
  const [question, setQuestion] = useState('')
  const [reply, setReply] = useState('')
  const [muted, setMuted] = useSavedChoice('dugout.audio-muted', ['off', 'on'], 'off')
  const [speed, setSpeed] = useSavedChoice('dugout.audio-speed', SPEEDS, 'Normal')
  const [language, setLanguage] = useVoiceLanguage()
  const voice = useReadAloud()
  const listening = useListening(setQuestion)

  const waiting = useRef<Ball | null>(null) // The one ball that is spoken next.
  const seenUpTo = useRef(0)
  const saying = useRef<'ball' | 'wicket' | 'answer'>('ball')
  const asked = useRef(false) // A question of this panel is on its way to the server.

  const micOn = listening.state === 'starting' || listening.state === 'listening'
  const silent = muted === 'on' || !voice.supported

  function say(text: string, kind: 'ball' | 'wicket' | 'answer') {
    setCaption(text)
    saying.current = kind
    if (!silent) voice.speak(text, RATES[speed])
  }

  // 1. The fan has stopped talking, so the question is sent. After an error it may be only half a question.
  useEffect(() => {
    if (listening.state !== 'heard' || listening.problem !== null || !ask.canAsk) return
    listening.cancel()
    asked.current = true
    ask.suggest(question)
  }, [listening.state])

  // 2. The answer is there, or the reason why there is none.
  useEffect(() => {
    if (!asked.current || ask.asking) return
    asked.current = false
    const newest = ask.asked[0]
    const text = ask.problem ?? newest?.answer?.answer ?? newest?.error ?? ''
    setReply(ask.problem ? '' : text) // A problem has a place of its own, and goes away when the waiting is over.
    say(text, 'answer')
  }, [ask.asking])

  // 3. The radio. It runs after the two above, so it never talks over a question or an answer.
  useEffect(() => {
    waiting.current = radioOn ? nextItem(waiting.current, balls.filter((ball) => ball.seq > seenUpTo.current)) : null
    seenUpTo.current = balls.at(-1)?.seq ?? 0
    const ball = waiting.current
    if (!ball || micOn || asked.current) return
    // Only a wicket may interrupt, and only another ball.
    if (voice.isSpeaking() && !(ball.wicket && saying.current === 'ball')) return
    waiting.current = null
    say(radioText(ball), ball.wicket ? 'wicket' : 'ball')
  }, [balls, radioOn, micOn, ask.asking, voice.speaking])

  // "You are offline" must not stay on the screen when the fan is back.
  useEffect(() => {
    if (!offline) listening.setProblem(null)
  }, [offline])

  function onStartStop() {
    setRadioOn(!radioOn)
    if (radioOn) voice.stop()
    // Says something at once, so that the fan knows that the sound works. An iPhone needs it too.
    else if (!micOn && !asked.current) say(offline ? 'Radio on.' : `Radio on. ${scoreText(score)} after ${score.overs} overs.`, 'ball')
  }

  function onMicrophone() {
    if (listening.state === 'listening') listening.stop()
    else if (listening.state === 'starting') listening.cancel()
    else if (offline) listening.setProblem('You are offline. Voice questions need internet.')
    else if (ask.canAsk) {
      voice.stop() // Otherwise the microphone would hear the radio.
      if (!silent) voice.prepare()
      setQuestion('')
      setReply('')
      listening.start(language)
    }
  }

  function onMute() {
    if (muted === 'off') voice.stop()
    else if (!micOn && !voice.isSpeaking()) voice.prepare()
    setMuted(muted === 'off' ? 'on' : 'off')
  }

  let status = radioOn ? 'The radio is on' : 'The radio is off'
  if (radioOn && offline) status = 'You are offline. The radio goes on when you are back.'
  if (ask.asking) status = 'Looking it up'
  if (listening.state === 'starting') status = 'Waiting for the microphone'
  if (listening.state === 'listening') status = 'Listening, speak now'

  const problem = listening.problem ?? ask.problem ?? (muted === 'on' ? null : voice.problem)
  const bigButton = 'flex h-28 flex-col items-center justify-center gap-1.5 rounded-xl border-2 px-2 text-lg leading-tight font-extrabold'

  return (
    <section aria-label="Cricket radio" className="py-3">
      <div className="grid grid-cols-2 gap-3">
        {voice.supported ? (
          <button
            type="button"
            onClick={onStartStop}
            className={`${bigButton} ${radioOn ? 'border-light bg-light text-ink' : 'border-ball bg-ball text-ink'}`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-10" fill="currentColor">
              {radioOn ? <rect x="5" y="5" width="14" height="14" rx="2" /> : <path d="M7 4v16l13-8z" />}
            </svg>
            {radioOn ? 'Stop radio' : 'Start radio'}
          </button>
        ) : (
          <p className="self-center text-sm">The radio does not work in this browser, because it has no voice.</p>
        )}
        {listening.supported ? (
          <button
            type="button"
            aria-label={micOn ? 'Stop listening' : ask.canAsk ? 'Speak your question' : undefined}
            aria-disabled={!micOn && (!ask.canAsk || offline)}
            onClick={onMicrophone}
            className={`${bigButton} tabular-nums aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${
              micOn ? 'border-ball bg-ball text-ink' : 'border-light'
            }`}
          >
            <MicIcon active={micOn} className="size-10" />
            {micOn ? 'Stop' : ask.secondsLeft > 0 ? `Wait ${ask.secondsLeft} s` : ask.asking ? 'Asking' : 'Speak'}
          </button>
        ) : (
          <p className="self-center text-sm">Voice questions do not work in this browser. You can type in the Ask tab.</p>
        )}
      </div>
      <p role="status" data-testid="audio-status" className="mt-2 min-h-5 text-sm font-bold">
        {status}
      </p>
      {problem && (
        <p role="alert" className="mt-2 rounded-lg border border-ball px-3 py-2 text-sm">
          {problem}
        </p>
      )}

      {/* No live region: the voice already says it. Without a voice, the answer is read out below. */}
      <div className="mt-3 min-h-28 rounded-lg border-l-4 border-ball bg-panel px-3 py-2">
        <p className="flex flex-wrap justify-between gap-x-3 text-sm text-haze tabular-nums">
          <span>{muted === 'on' ? 'Sound is muted' : voice.speaking ? 'Speaking now' : 'Last spoken'}</span>
          <span data-testid="audio-score">
            {score.battingTeam} {score.runs}/{score.wickets} ({score.overs})
          </span>
        </p>
        <p data-testid="caption" className="mt-1 text-lg leading-snug wrap-anywhere">
          {caption || 'Wickets, fours, sixes and the score after every over.'}
        </p>
      </div>
      {question && (
        <div className="mt-3">
          <h2 className="text-sm text-haze">You asked</h2>
          <p dir="auto" data-testid="question" className="font-bold wrap-anywhere">
            {question}
          </p>
          {reply && <p className="mt-1 wrap-anywhere">{reply}</p>}
        </div>
      )}
      <p role="status" className="sr-only">
        {silent && reply}
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-3">
        {voice.supported && (
          <>
            <button
              type="button"
              aria-pressed={muted === 'on'}
              onClick={onMute}
              className={`h-11 rounded-lg border px-4 text-sm ${
                muted === 'on' ? 'border-light bg-light font-bold text-ink' : 'border-haze'
              }`}
            >
              Mute
            </button>
            <div>
              <p className="mb-1 text-xs text-haze">Speed</p>
              <Choice label="Speed" options={SPEEDS} selected={speed} onSelect={setSpeed} />
            </div>
          </>
        )}
        {listening.supported && (
          <div>
            <p className="mb-1 text-xs text-haze">Questions in</p>
            <LanguageChoice
              language={language}
              onSelect={(code) => {
                if (micOn) listening.cancel()
                setLanguage(code)
              }}
            />
          </div>
        )}
      </div>
      <p className="mt-4 text-sm">Audio stops when the phone is locked, or when you open another tab. Keep the screen on.</p>
      <p className="mt-1 text-xs text-haze">
        Answers are in English. Your browser may send what you say to its own speech service.
      </p>
    </section>
  )
}
