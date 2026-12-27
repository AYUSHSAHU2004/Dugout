import type { FormEvent } from 'react'
import ErrorBox from '../ErrorBox'
import type { AskAnswer } from '../types'
import type { Ask, Asked } from './useAsk'
import { MAX_LENGTH } from './useChat'

// The server understands all of these without an AI model, so they always work.
const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who is the best bowler?',
  'What happened in the last 6 balls?',
  'Who took the last wicket?',
  'Sabse zyada chhakke kisne maare?',
]

export default function AskPanel({ ask, offline }: { ask: Ask; offline: boolean }) {
  const newest = ask.asked[0]
  return (
    <section aria-label="Ask the match" className="py-3">
      {/* Always in the page, because a screen reader only reads out changes in a region it already knows. */}
      <p role="status" className="sr-only">
        {ask.asking ? 'Looking it up' : newest?.answer?.answer}
      </p>
      <Question ask={ask} offline={offline} />
      {/* On a phone one row that scrolls sideways, so that the answer below it is on the screen too. */}
      <ul aria-label="Suggested questions" className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pt-1 pb-3 lg:mx-0 lg:flex-wrap lg:px-0">
        {SUGGESTIONS.map((question) => (
          <li key={question} className="shrink-0">
            <button
              type="button"
              aria-disabled={!ask.canAsk || offline}
              onClick={() => !offline && ask.suggest(question)}
              className="h-11 rounded-full border border-line bg-panel px-4 text-sm whitespace-nowrap aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
            >
              {question}
            </button>
          </li>
        ))}
      </ul>
      {ask.asked.length === 0 ? (
        <p className="py-8 text-center text-haze">
          Ask in English or Hinglish. Every answer comes from the stored balls of this match.
        </p>
      ) : (
        <ol aria-label="Your questions, newest first" className="mt-4 flex flex-col gap-4">
          {ask.asked.map((one) => (
            <li key={one.id}>
              <h2 dir="auto" className="font-bold wrap-anywhere">
                {one.question}
              </h2>
              <Result one={one} onRetry={() => ask.retry(one)} />
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function Question({ ask, offline }: { ask: Ask; offline: boolean }) {
  const tooLong = ask.length > MAX_LENGTH

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!offline) ask.sendDraft()
  }

  return (
    <form onSubmit={submit}>
      {ask.problem && (
        <p id="ask-problem" role="alert" className="mb-2 rounded-lg border border-ball px-3 py-2 text-sm">
          {ask.problem}
        </p>
      )}
      <div className="flex gap-2">
        <input
          type="text"
          aria-label="Your question"
          aria-describedby={ask.problem ? 'ask-problem ask-counter' : 'ask-counter'}
          aria-invalid={tooLong}
          placeholder="Ask about this match"
          autoComplete="off"
          enterKeyHint="send"
          value={ask.draft}
          onChange={(event) => ask.edit(event.target.value)}
          className={`h-12 min-w-0 flex-1 rounded-lg border bg-panel px-3 text-base ${
            tooLong ? 'border-2 border-ball' : 'border-haze'
          }`}
        />
        <button
          type="submit"
          aria-disabled={!ask.canSend || offline}
          className="h-12 min-w-24 shrink-0 rounded-lg bg-ball px-3 font-bold text-ink tabular-nums aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
        >
          {ask.secondsLeft > 0 ? `Wait ${ask.secondsLeft} s` : ask.asking ? 'Asking' : 'Ask'}
        </button>
      </div>
      <p id="ask-counter" className={`mt-1 text-xs tabular-nums ${tooLong ? 'font-bold text-ball' : 'text-haze'}`}>
        {offline ? 'You are offline. Questions need internet. You can ask when you are back.' : `${ask.length} of ${MAX_LENGTH} characters`}
        {!offline && tooLong && '. Please make it shorter.'}
      </p>
    </form>
  )
}

function Result({ one, onRetry }: { one: Asked; onRetry: () => void }) {
  if (one.error) return <ErrorBox text={one.error} onRetry={onRetry} />
  // As high as a short answer, so that the questions below it hardly move.
  if (!one.answer) return <p className="mt-1 h-15 animate-pulse rounded-lg bg-panel px-3 py-2 text-haze">Looking it up</p>
  return one.answer.grounded ? <Answer answer={one.answer} /> : <Refusal answer={one.answer} />
}

/** The server ends an answer with the moment it is about. Here that part becomes a label of its own. */
function Answer({ answer }: { answer: AskAnswer }) {
  const start = answer.answer.lastIndexOf('As of ')
  const text = start > 0 ? answer.answer.slice(0, start) : answer.answer
  const asOf = start > 0 ? answer.answer.slice(start).replace(/\.$/, '') : 'From the match data'
  return (
    <div className="mt-1 rounded-lg border-l-4 border-ball bg-panel px-3 py-2">
      <p className="wrap-anywhere">{text}</p>
      <p className="mt-1 text-xs text-haze tabular-nums">
        {asOf} (ball {answer.asOfSeq})
      </p>
    </div>
  )
}

function Refusal({ answer }: { answer: AskAnswer }) {
  return (
    <div className="mt-1 rounded-lg border-2 border-dashed border-haze px-3 py-2 text-haze">
      <p className="text-xs font-bold text-light">Not answered</p>
      <p className="mt-1 text-sm wrap-anywhere">{answer.answer}</p>
    </div>
  )
}
