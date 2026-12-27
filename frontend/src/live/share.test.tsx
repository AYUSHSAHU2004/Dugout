import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball } from '../types'
import Feed from './Feed'
import { momentOfBall, momentOfSummary, momentText, type Moment } from './moment'
import { HEIGHT, makePicture, WIDTH } from './momentPicture'
import { makeBall, makeSummary } from './testServer'

const TEAMS = ['Team A', 'Team B']
const score = { battingTeam: 'Team A', runs: 98, wickets: 2, overs: '12.4', runRate: 7.74, target: null }
const six = makeBall(1, { runsBat: 6, runs: 6, commentary: 'What a six!', score })
const four = makeBall(2, { runsBat: 4, runs: 4, commentary: null, score })
const wicket = makeBall(3, {
  runsBat: 0, runs: 0, wicket: { playerOut: 'A1', kind: 'caught', fielder: 'B3' }, commentary: 'Safe hands.', score,
})
const LONG = 'Bartholomew-Maximilian Featherstonehaugh-Cholmondeley the Extraordinarily Long Named '

type Written = { text: string; left: number; right: number; top: number; bottom: number }

/** Stands in for the canvas of the browser. Every letter is 0.6 times as wide as it is high. */
class FakeCanvas {
  written: Written[] = []
  font = ''
  textAlign = 'left'
  size = () => Number(/(\d+)px/.exec(this.font)![1])
  measureText = (text: string) => ({ width: text.length * this.size() * 0.6 })
  fillText = (text: string, x: number, y: number) => {
    const { width } = this.measureText(text)
    const left = this.textAlign === 'right' ? x - width : this.textAlign === 'center' ? x - width / 2 : x
    this.written.push({ text, left, right: left + width, top: y - this.size() / 2, bottom: y + this.size() / 2 })
  }
  createRadialGradient = () => ({ addColorStop: () => {} })
  fillRect = () => {}
  beginPath = () => {}
  arc = () => {}
  fill = () => {}
  stroke = () => {}
}

let canvas: FakeCanvas
let phone: boolean
const share = vi.fn<(data: ShareData) => Promise<void>>()
const canShare = vi.fn<(data: ShareData) => boolean>()
const writeText = vi.fn<(text: string) => Promise<void>>()

beforeEach(() => {
  canvas = new FakeCanvas()
  phone = true
  share.mockReset().mockResolvedValue()
  canShare.mockReset().mockReturnValue(true)
  writeText.mockReset().mockResolvedValue()
  Object.assign(navigator, { share, canShare })
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  vi.stubGlobal('matchMedia', () => ({ matches: phone }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => canvas as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['png'])))
  URL.createObjectURL = vi.fn(() => 'blob:picture')
  URL.revokeObjectURL = vi.fn()
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (navigator as { share?: unknown }).share
  delete (navigator as { canShare?: unknown }).canShare
})

/** Draws the picture, and checks that no text is outside of it or on top of another one. */
async function textOn(moment: Moment): Promise<string> {
  await makePicture(moment)
  const { written } = canvas
  for (const one of written) {
    expect(one.left, one.text).toBeGreaterThanOrEqual(0)
    expect(one.right, one.text).toBeLessThanOrEqual(WIDTH)
    expect(one.top, one.text).toBeGreaterThanOrEqual(0)
    expect(one.bottom, one.text).toBeLessThanOrEqual(HEIGHT)
    for (const other of written) {
      const apart =
        one.right <= other.left || other.right <= one.left || one.bottom <= other.top || other.bottom <= one.top
      expect(one === other || apart, `"${one.text}" and "${other.text}"`).toBe(true)
    }
  }
  return written.map((one) => one.text).join(' ')
}

function openFeed(...balls: Ball[]) {
  render(<Feed balls={balls} summaries={[makeSummary(3)]} teams={TEAMS} skipped={false} catchUp={null} onCloseCatchUp={() => {}} />)
}

async function tapShare(name: string | RegExp) {
  await act(async () => fireEvent.click(screen.getByRole('button', { name })))
}

test('only big moments and the summary have a button, and each says what it shares', () => {
  openFeed(six, four, wicket, makeBall(4))
  expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
    'Share the summary of innings 1',
    'Share WICKET, caught, 12.4 overs',
    'Share FOUR, covers, 12.4 overs',
    'Share SIX, covers, 12.4 overs',
  ])
})

test('a wicket has everything on its picture', async () => {
  const text = await textOn(momentOfBall(wicket, TEAMS))
  for (const part of ['WICKET', 'B7 to A1', 'A1 is caught by B3.', 'Safe hands.', '98/2', '12.4 overs', 'Team A v Team B', 'Dugout']) {
    expect(text).toContain(part)
  }
  expect(text).toContain('Simulated demo match, not a real score')
  expect(text).toContain(location.host)
})

test('a six has its commentary line, and a four without one says what happened', async () => {
  expect(await textOn(momentOfBall(six, TEAMS))).toMatch(/SIX B7 to A1 What a six! Team A 12\.4 overs 98\/2/)
  canvas.written = []
  expect(await textOn(momentOfBall(four, TEAMS))).toMatch(/FOUR B7 to A1 Push, covers\./)
})

test('a summary has the outcome and all three highlights', async () => {
  const text = await textOn(momentOfSummary(makeSummary(6), TEAMS))
  expect(text).toMatch(/INNINGS 1 Team B need 151 to win/)
  for (const highlight of makeSummary(6).highlights) expect(text).toContain(highlight.text)
  expect(text).toMatch(/150\/7/)
})

test('very long names and lines are all there, and stay inside the picture', async () => {
  const name = LONG.repeat(2).trim()
  const unbroken = 'Z'.repeat(150)
  const ball = makeBall(1, {
    batter: name, bowler: unbroken, commentary: LONG.repeat(6).trim(),
    wicket: { playerOut: name, kind: 'caught', fielder: name }, score: { ...score, battingTeam: name },
  })
  const text = await textOn(momentOfBall(ball, [name, `Second ${name}`]))
  const letters = (value: string) => value.replaceAll(' ', '')
  expect(letters(text)).toContain(letters(`${name} v Second ${name}`))
  expect(letters(text)).toContain(letters(`${unbroken} to ${name}`))
  expect(letters(text)).toContain(letters(`${name} is caught by ${name}. ${LONG.repeat(6)}`))
})

test('a phone opens the share sheet with the picture and a short text', async () => {
  openFeed(wicket)
  await tapShare(/WICKET/)
  const data = share.mock.calls[0][0]
  expect(data.files![0].type).toBe('image/png')
  expect(data.text).toBe(
    `WICKET: B7 to A1. Team A 98/2 (12.4 overs). A simulated demo match on Dugout: ${location.origin}`,
  )
  expect(screen.queryByRole('dialog')).toBeNull()
})

test.each([
  ['a browser without a share sheet', () => delete (navigator as { share?: unknown }).share],
  ['a phone that cannot share pictures', () => canShare.mockReturnValue(false)],
  ['a computer', () => (phone = false)],
  ['a share sheet that does not open', () => share.mockRejectedValue(new DOMException('No', 'NotAllowedError'))],
])('%s gets the picture to download and the text to copy', async (_, prepare) => {
  prepare()
  openFeed(six)
  await tapShare(/SIX/)
  const link = screen.getByRole('link', { name: 'Download picture' })
  expect(link.getAttribute('href')).toBe('blob:picture')
  expect(link.getAttribute('download')).toBe('dugout.png')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy text' })))
  expect(writeText).toHaveBeenCalledWith(momentText(momentOfBall(six, TEAMS)))
  screen.getByText('Copied')

  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:picture')
})

test('closing the share sheet is no error, and the button works again', async () => {
  share.mockRejectedValue(new DOMException('Closed', 'AbortError'))
  openFeed(six)
  await tapShare(/SIX/)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
  await tapShare(/SIX/)
  expect(share).toHaveBeenCalledTimes(2)
})

test('without a picture only the text is shared', async () => {
  vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((done) => done(null))
  openFeed(six)
  await tapShare(/SIX/)
  expect(share).toHaveBeenCalledWith({ text: momentText(momentOfBall(six, TEAMS)) })

  phone = false
  await tapShare(/SIX/)
  screen.getByText('The picture could not be made, but you can share the text.')
  expect(screen.queryByRole('link', { name: 'Download picture' })).toBeNull()
  screen.getByRole('button', { name: 'Copy text' })
})

test('if copying is not allowed, the text is there to select', async () => {
  phone = false
  writeText.mockRejectedValue(new Error('no'))
  openFeed(six)
  await tapShare(/SIX/)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy text' })))
  screen.getByText(/Select the text above/)
  screen.getByText(momentText(momentOfBall(six, TEAMS)))
})
