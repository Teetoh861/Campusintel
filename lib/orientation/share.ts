import { QUESTION_COUNT } from './contract'
import { ordinal } from './personal'

export const SHARE_SIZES = { story: { width: 1080, height: 1920 }, square: { width: 1080, height: 1080 } } as const
export type ShareFormat = keyof typeof SHARE_SIZES
export type ShareResult = { position: number; total: number; correct: number; winner: boolean }
const NAVY = '#1E417C', PALE = '#D6E6F3', WHITE = '#FFFFFF'
// Lucide Trophy paths (ISC), in its native 24 × 24 viewbox.
const TROPHY_PATHS = [
  'M10 14.66v1.626a2 2 0 0 1-.976 1.696A5 5 0 0 0 7 21.978',
  'M14 14.66v1.626a2 2 0 0 0 .976 1.696A5 5 0 0 1 17 21.978',
  'M18 9h1.5a1 1 0 0 0 0-5H18', 'M4 22h16',
  'M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z',
  'M6 9H4.5a1 1 0 0 1 0-5H6',
]

/** Only aggregate result fields enter the artwork; personal names and prize codes are never read. */
export function resultLines(result: ShareResult): string[] {
  return ['I just competed in the', 'CampusIntell', 'Orientation Quiz', ...(result.winner ? ['Prize winner'] : []),
    ordinal(result.position), `out of ${result.total} players`, `${result.correct} of ${QUESTION_COUNT} correct`, 'campusintell.com']
}

/** Draw on demand, after the app's body font and the two approved brand assets are ready. */
export async function resultImage(result: ShareResult, format: ShareFormat = 'story'): Promise<Blob> {
  const family = getComputedStyle(document.body).fontFamily
  await document.fonts.ready
  await Promise.all([600, 700, 800].map(weight => document.fonts.load(`${weight} 128px ${family}`)))
  const pattern = new Image(), wordmark = new Image()
  pattern.src = '/brand/c-pattern-white.png'; wordmark.src = '/brand/campusintell-wordmark-white.png'
  await Promise.all([pattern.decode(), wordmark.decode()])
  const { width, height } = SHARE_SIZES[format], square = format === 'square', padding = square ? 80 : 96
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height
  const drawing = canvas.getContext('2d')
  if (!drawing) throw new Error('Image unavailable')
  const context = drawing
  context.fillStyle = NAVY; context.fillRect(0, 0, width, height)
  context.save(); context.globalAlpha = 0.1
  context.drawImage(pattern, width - 1026 + 180, square ? -77 : -137, 1026, 1026 * pattern.naturalHeight / pattern.naturalWidth)
  context.restore()
  const logoHeight = square ? 52 : 64
  context.drawImage(wordmark, padding, padding, logoHeight * wordmark.naturalWidth / wordmark.naturalHeight, logoHeight)
  context.textBaseline = 'top'
  function text(value: string, x: number, y: number, size: number, weight: number, colour = WHITE, maxWidth = width - padding * 2, spacing = 0) {
    context.font = `${weight} ${size}px ${family}`; context.fillStyle = colour
    context.letterSpacing = `${spacing}px`
    context.fillText(value, x, y, maxWidth)
  }
  const introY = square ? 220 : 460, titleSize = square ? 92 : 128
  text('I just competed in the', padding, introY, square ? 44 : 58, 600, PALE)
  text('CampusIntell', padding, introY + (square ? 70 : 94), titleSize, 800, WHITE, width - padding * 2, -titleSize * 0.035)
  text('Orientation Quiz', padding, introY + (square ? 70 : 94) + titleSize * 0.98, titleSize, 800, WHITE, width - padding * 2, -titleSize * 0.035)
  const dividerY = square ? (result.winner ? 680 : 770) : 902
  context.save(); context.globalAlpha = 0.22; context.fillStyle = WHITE
  context.fillRect(padding, dividerY, width - padding * 2, 2); context.restore()
  function winnerLine(y: number) {
    context.save(); context.translate(padding, y); context.scale(56 / 24, 56 / 24)
    context.strokeStyle = WHITE; context.lineWidth = 1.8; context.lineCap = 'round'; context.lineJoin = 'round'
    for (const path of TROPHY_PATHS) context.stroke(new Path2D(path))
    context.restore(); text('Prize winner', padding + 76, y, 56, 800)
  }
  if (square) {
    if (result.winner) winnerLine(718)
    const rightWidth = 400, rightX = width - padding - rightWidth
    text(ordinal(result.position), padding, 830, 210, 800, WHITE, rightX - padding - 40, -10.5)
    context.textAlign = 'right'
    text(`out of ${result.total} players`, width - padding, 828, 42, 600, PALE, rightWidth)
    text(`${result.correct} of ${QUESTION_COUNT} correct`, width - padding, 884, 42, 800, WHITE, rightWidth)
    text('campusintell.com', width - padding, 966, 32, 700, PALE, rightWidth)
  } else {
    const resultY = result.winner ? 1082 : 976
    if (result.winner) winnerLine(976)
    text(ordinal(result.position), padding, resultY, 300, 800, WHITE, width - padding * 2, -15)
    text(`out of ${result.total} players`, padding, resultY + 300, 56, 600, PALE)
    text(`${result.correct} of ${QUESTION_COUNT} correct`, padding, resultY + 378, 56, 800)
    text('campusintell.com', padding, height - padding - 52, 40, 700, PALE)
  }
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image unavailable')), 'image/png'))
}

/** Prefer native image sharing, retaining download and cancellation behavior on every device. */
export async function shareResult(result: ShareResult, format: ShareFormat = 'story'): Promise<void> {
  const blob = await resultImage(result, format)
  const file = new File([blob], `campusintell-orientation-${format}.png`, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] }) && navigator.share) {
    try { await navigator.share({ files: [file], title: 'Orientation quiz' }); return }
    catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return }
  }
  const url = URL.createObjectURL(blob), link = document.createElement('a')
  link.href = url; link.download = file.name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
