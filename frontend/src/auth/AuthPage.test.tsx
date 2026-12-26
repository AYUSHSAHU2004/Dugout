import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import AuthPage from './AuthPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function serverAnswers(status: number, error: string, message: string) {
  const fetch = vi.fn(async () => Response.json({ error, message }, { status }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

test('a wrong password is shown at the password field, with the text of the server', async () => {
  serverAnswers(401, 'INVALID_CREDENTIALS', 'Wrong email or password.')
  render(<AuthPage mode="login" onLogIn={() => {}} />)
  type('Email', 'fan@example.com')
  type('Password', 'wrong-one')
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
  const error = await screen.findByText('Wrong email or password.')
  expect(screen.getByLabelText('Password').getAttribute('aria-describedby')).toBe(error.id)
})

test('a taken email is shown at the email field', async () => {
  serverAnswers(409, 'EMAIL_TAKEN', 'An account with this email already exists.')
  render(<AuthPage mode="signup" onLogIn={() => {}} />)
  type('Name', 'Fan')
  type('Email', 'fan@example.com')
  type('Password', 'long-enough')
  fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))
  const error = await screen.findByText('An account with this email already exists.')
  expect(screen.getByLabelText('Email').getAttribute('aria-describedby')).toBe(error.id)
})

test.each([
  ['?match=sandbox', '#predict'],
  ['?match=sandbox&tab=chat', '#chat'],
])('a fan who came from a match with %s goes back to %s, also by way of the signup page', async (query, hash) => {
  history.pushState(null, '', '/login' + query)
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async () => Response.json({ token: 'x', user: {} }))
  render(<AuthPage mode="login" onLogIn={() => {}} />)
  expect(screen.getByRole('link', { name: 'Sign up' }).getAttribute('href')).toBe('/signup' + query)
  type('Email', 'fan@example.com')
  type('Password', 'some-password')
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
  await vi.waitFor(() => expect(location.pathname + location.hash).toBe('/matches/sandbox' + hash))
  history.pushState(null, '', '/')
})

test('other errors are shown above the button', async () => {
  serverAnswers(429, 'RATE_LIMITED', 'Too many failed logins.')
  render(<AuthPage mode="login" onLogIn={() => {}} />)
  type('Email', 'fan@example.com')
  type('Password', 'wrong-one')
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
  expect((await screen.findByRole('alert')).textContent).toBe('Too many failed logins.')
})

test('simple mistakes are found without asking the server', () => {
  const fetch = serverAnswers(500, 'INTERNAL_ERROR', '')
  render(<AuthPage mode="signup" onLogIn={() => {}} />)
  type('Password', 'short')
  fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))
  expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
    'Enter your name.', 'Enter a valid email address.', 'Password must be at least 8 characters.',
  ])
  expect(document.activeElement).toBe(screen.getByLabelText('Name'))
  expect(fetch).not.toHaveBeenCalled()
})
