import { useState, type FormEvent } from 'react'
import { ApiError, login, signup } from '../api'
import { Link, navigate } from '../router'
import type { Session } from '../types'

type Field = 'name' | 'email' | 'password'
type Errors = Partial<Record<Field | 'form', string>>

// Which field a server error belongs to. All other codes are shown above the button.
const FIELD_OF_CODE: Record<string, Field> = {
  EMAIL_TAKEN: 'email',
  INVALID_CREDENTIALS: 'password',
}

/** Finds simple mistakes without asking the server. The server checks everything again. */
export function findMistakes(isSignup: boolean, name: string, email: string, password: string): Errors {
  const errors: Errors = {}
  if (isSignup && name.trim() === '') errors.name = 'Enter your name.'
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) errors.email = 'Enter a valid email address.'
  if (password === '') errors.password = 'Enter your password.'
  else if (isSignup && password.length < 8) errors.password = 'Password must be at least 8 characters.'
  return errors
}

/** Someone who came from a match to predict or to chat goes back to that tab, everyone else to the live match. */
function pathAfterLogin() {
  const query = new URLSearchParams(location.search)
  const matchId = query.get('match')
  const tab = query.get('tab') === 'chat' ? 'chat' : 'predict'
  return matchId ? `/matches/${encodeURIComponent(matchId)}#${tab}` : '/'
}

type Props = { mode: 'login' | 'signup'; onLogIn: (session: Session) => void }

export default function AuthPage({ mode, onLogIn }: Props) {
  const isSignup = mode === 'signup'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const mistakes = findMistakes(isSignup, name, email, password)
    setErrors(mistakes)
    const firstWrong = Object.keys(mistakes)[0]
    if (firstWrong) {
      document.getElementById(firstWrong)?.focus()
      return
    }

    setBusy(true)
    try {
      onLogIn(isSignup ? await signup(email, password, name) : await login(email, password))
      navigate(pathAfterLogin())
    } catch (e) {
      const { code, message } = e as ApiError
      const field = FIELD_OF_CODE[code]
      setErrors({ [field ?? 'form']: message })
      setBusy(false)
      if (field) document.getElementById(field)?.focus()
    }
  }

  return (
    <main className="mx-auto max-w-sm px-4 py-8">
      <h1 className="text-3xl font-extrabold">{isSignup ? 'Create your account' : 'Log in'}</h1>
      <p className="mt-2 text-haze">You can follow the match without an account.</p>

      {/* noValidate: we show our own messages, next to the field and in the same style as the server's. */}
      <form onSubmit={submit} noValidate className="mt-6 grid gap-5">
        {isSignup && (
          <Input id="name" label="Name" type="text" autoComplete="name" maxLength={50}
            value={name} onChange={setName} error={errors.name} />
        )}
        <Input id="email" label="Email" type="email" autoComplete="email" maxLength={254}
          value={email} onChange={setEmail} error={errors.email} />
        <Input id="password" label="Password" type="password"
          autoComplete={isSignup ? 'new-password' : 'current-password'}
          hint={isSignup ? 'At least 8 characters' : undefined}
          value={password} onChange={setPassword} error={errors.password} />
        {errors.form && (
          <p role="alert" className="rounded-lg border border-ball p-3">
            {errors.form}
          </p>
        )}
        <button type="submit" disabled={busy} className="h-12 rounded-lg bg-ball font-bold text-ink disabled:opacity-60">
          {busy ? 'Please wait' : isSignup ? 'Sign up' : 'Log in'}
        </button>
      </form>

      <p className="mt-6">
        {isSignup ? 'Already have an account?' : 'New here?'}{' '}
        <Link to={(isSignup ? '/login' : '/signup') + location.search} className="inline-flex h-11 items-center font-bold underline">
          {isSignup ? 'Log in' : 'Sign up'}
        </Link>
      </p>
    </main>
  )
}

type InputProps = {
  id: Field
  label: string
  type: string
  autoComplete: string
  maxLength?: number
  hint?: string
  value: string
  onChange: (value: string) => void
  error?: string
}

function Input({ id, label, hint, error, onChange, ...input }: InputProps) {
  return (
    <div>
      <label htmlFor={id} className="font-bold">
        {label}
      </label>
      {hint && (
        <span id={`${id}-hint`} className="ml-2 text-sm text-haze">
          {hint}
        </span>
      )}
      <input
        id={id}
        {...input}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== undefined}
        aria-describedby={[error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined}
        className={`mt-1.5 h-12 w-full rounded-lg border bg-panel px-3 text-base ${
          error ? 'border-2 border-ball' : 'border-haze'
        }`}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm font-semibold text-ball">
          {error}
        </p>
      )}
    </div>
  )
}
