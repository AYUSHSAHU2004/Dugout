import type { Bucket, OverRef, Prediction } from '../types'

export const BUCKETS: Bucket[] = ['0-5', '6-10', '11+']

export function overName({ over, innings }: OverRef): string {
  return `Over ${over}, innings ${innings}`
}

export function bucketText(bucket: Bucket): string {
  return bucket.replace('-', '–')
}

export function countText(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

/** The short result next to a pick. Always words too, so that it does not depend on the colour. */
export function resultText(prediction: Prediction): string {
  if (prediction.status === 'void') return 'Void'
  if (prediction.points === 10) return '+10 Exact'
  if (prediction.points === 3) return '+3 Close'
  return '0 Missed'
}

/** The same as a sentence for screen readers. */
export function newsText(prediction: Prediction): string {
  const over = overName(prediction)
  if (prediction.status === 'void') return `${over} was never bowled, so your pick is void.`
  return `${over} brought ${countText(prediction.overRuns!, 'run')}. You get ${countText(prediction.points!, 'point')}.`
}
