import type { Moment } from './moment'

export const WIDTH = 1080
export const HEIGHT = 1350
const MARGIN = 72
const INNER = WIDTH - 2 * MARGIN
const LINE_HEIGHT = 1.2

// The colours of index.css. A canvas cannot use the names from there.
const NIGHT = '#0e1729'
const DUSK = '#1a2947'
const PANEL = '#15213a'
const LIGHT = '#f5f2e9'
const HAZE = '#a9b8d3'
const BALL = '#ff5c8a'
const INK = '#1c0a14'

/** The band behind the big word looks like the one on the scoreboard. */
const BANDS: Record<Moment['kind'], { band: string; word: string }> = {
  wicket: { band: BALL, word: INK },
  six: { band: LIGHT, word: INK },
  four: { band: NIGHT, word: LIGHT },
  summary: { band: DUSK, word: LIGHT },
}

type Box = { top: number; height: number; size: number; weight: number; color: string; italic?: boolean; left?: number; width?: number; align?: CanvasTextAlign }

/** Puts words on lines that are not wider than width. A word that is too long alone is cut into two lines. */
function wrap(canvas: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const longer = line === '' ? word : `${line} ${word}`
    if (canvas.measureText(longer).width <= width) {
      line = longer
      continue
    }
    if (line !== '') lines.push(line)
    line = ''
    for (const letter of word) {
      if (line !== '' && canvas.measureText(line + letter).width > width) {
        lines.push(line)
        line = ''
      }
      line += letter
    }
  }
  return [...lines, line]
}

/** Writes the texts below each other, in the middle of the box. The letters get smaller until everything fits. */
function write(canvas: CanvasRenderingContext2D, texts: string[], box: Box) {
  const { left = MARGIN, width = INNER, align = 'left' } = box
  let size = box.size
  let lines: string[]
  do {
    canvas.font = `${box.italic ? 'italic ' : ''}${box.weight} ${size}px "Archivo Variable", system-ui, sans-serif`
    lines = texts.flatMap((text) => wrap(canvas, text, width))
    size -= 2
  } while (lines.length * (size + 2) * LINE_HEIGHT > box.height && size > 0)
  const lineHeight = (size + 2) * LINE_HEIGHT
  canvas.fillStyle = box.color
  canvas.textAlign = align
  canvas.textBaseline = 'middle'
  const x = align === 'right' ? left + width : align === 'center' ? left + width / 2 : left
  const first = box.top + (box.height - lines.length * lineHeight) / 2 + lineHeight / 2
  lines.forEach((line, i) => canvas.fillText(line, x, first + i * lineHeight))
}

function drawBackground(canvas: CanvasRenderingContext2D) {
  canvas.fillStyle = NIGHT
  canvas.fillRect(0, 0, WIDTH, HEIGHT)
  // Two floodlights shining in from the top corners, as on the page.
  for (const x of [0, WIDTH]) {
    const light = canvas.createRadialGradient(x, 0, 0, x, 0, 800)
    light.addColorStop(0, 'rgb(245 242 233 / 0.22)')
    light.addColorStop(1, 'rgb(245 242 233 / 0)')
    canvas.fillStyle = light
    canvas.fillRect(0, 0, WIDTH, HEIGHT)
  }
}

/** The pink ball with its seam: the logo of the app. */
function drawLogo(canvas: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  canvas.fillStyle = BALL
  canvas.beginPath()
  canvas.arc(x, y, radius, 0, 2 * Math.PI)
  canvas.fill()
  canvas.strokeStyle = INK
  canvas.lineWidth = radius / 8
  canvas.beginPath()
  canvas.arc(x - radius * 1.35, y, radius * 1.3, -0.72, 0.72)
  canvas.stroke()
}

/** Draws with the font that the page has already loaded, so it also works offline. */
export async function makePicture(moment: Moment): Promise<Blob> {
  const element = document.createElement('canvas')
  element.width = WIDTH
  element.height = HEIGHT
  const canvas = element.getContext('2d')
  if (!canvas) throw new Error('This browser has no canvas')

  drawBackground(canvas)
  drawLogo(canvas, MARGIN + 32, 96, 32)
  write(canvas, ['Dugout'], { top: 56, height: 80, size: 56, weight: 800, color: LIGHT, left: MARGIN + 84, width: 300 })
  write(canvas, [moment.teams[0], `v ${moment.teams[1]}`], { top: 56, height: 80, size: 32, weight: 500, color: HAZE, left: 480, width: WIDTH - MARGIN - 480, align: 'right' })

  const { band, word } = BANDS[moment.kind]
  canvas.fillStyle = band
  canvas.fillRect(0, 184, WIDTH, 290)
  if (moment.kind === 'four') {
    canvas.fillStyle = LIGHT
    canvas.fillRect(0, 184, WIDTH, 12)
    canvas.fillRect(0, 462, WIDTH, 12)
  }
  write(canvas, [moment.word], { top: 199, height: 260, size: 210, weight: 800, color: word, align: 'center' })

  write(canvas, [moment.players], { top: 506, height: 130, size: 54, weight: 800, color: LIGHT })
  write(canvas, moment.lines, { top: 650, height: 250, size: 42, weight: 400, color: LIGHT, italic: moment.kind !== 'summary' })

  canvas.fillStyle = PANEL
  canvas.fillRect(MARGIN, 930, INNER, 210)
  canvas.fillStyle = BALL
  canvas.fillRect(MARGIN, 930, 10, 210)
  write(canvas, [moment.battingTeam, moment.overs], { top: 945, height: 180, size: 44, weight: 600, color: LIGHT, left: MARGIN + 44, width: 450 })
  write(canvas, [moment.score], { top: 945, height: 180, size: 140, weight: 800, color: LIGHT, left: 590, width: 390, align: 'right' })

  write(canvas, ['Simulated demo match, not a real score'], { top: 1166, height: 64, size: 40, weight: 800, color: BALL })
  write(canvas, [location.host], { top: 1232, height: 56, size: 36, weight: 500, color: HAZE })

  return new Promise((resolve, reject) => {
    element.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture is empty'))), 'image/png')
  })
}
