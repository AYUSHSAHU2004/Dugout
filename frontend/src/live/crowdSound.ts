/** The crowd of the stadium mode. Every sound is calculated here, so there is no sound file to load. */

export type CrowdKind = 'wicket' | 'six' | 'four'

/** pitch goes from the first number to the second: a cheer goes up, a gasp goes down. rise and length are seconds. */
const SOUNDS: Record<CrowdKind, { pitch: [number, number]; rise: number; length: number; volume: number }> = {
  six: { pitch: [0.9, 1.2], rise: 0.25, length: 1.8, volume: 1.5 },
  four: { pitch: [0.9, 1.1], rise: 0.2, length: 1.2, volume: 1.1 },
  wicket: { pitch: [1.1, 0.65], rise: 0.08, length: 1.3, volume: 1.2 },
}

const VOICES = 24

let context: AudioContext | null = null
let crowd: AudioBuffer | null = null
let playing: AudioBufferSourceNode | null = null
const inUse = new Set<'microphone' | 'voice'>()

export const soundSupported = () => 'AudioContext' in window

/** Browsers allow sound only after a tap, so this must be called from one. Calling it again does no harm. */
export function unlockSound() {
  if (!soundSupported()) return
  try {
    if (!context) {
      context = new AudioContext()
      crowd = makeCrowd(context)
    }
    // An iPhone stops the sound after a phone call. The next tap brings it back.
    if (context.state !== 'running') context.resume().catch(() => {})
  } catch {
    // This device has no sound. Everything else goes on without it.
  }
}

/** One second of many people shouting "aah": voices of different pitch, and some noise for their breath. */
function makeCrowd(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let voice = 0; voice < VOICES; voice++) {
    // A whole number of waves fits into the second, so the end of the buffer goes on smoothly at its start.
    const pitch = Math.round(140 + Math.random() * 280)
    const start = Math.random()
    for (let i = 0; i < samples.length; i++) {
      const wave = (start + (i * pitch) / samples.length) % 1
      samples[i] += (wave * 2 - 1) / VOICES
    }
  }
  for (let i = 0; i < samples.length; i++) samples[i] += (Math.random() * 2 - 1) * 0.3
  return buffer
}

/** Does nothing before the first tap, and while the microphone or the voice of the app is in use. */
export function playCrowd(kind: CrowdKind) {
  if (!context || context.state !== 'running' || inUse.size > 0) return
  stopCrowd()
  const { pitch, rise, length, volume } = SOUNDS[kind]
  const now = context.currentTime
  const end = now + length

  const source = context.createBufferSource()
  source.buffer = crowd
  source.loop = true
  source.playbackRate.setValueAtTime(pitch[0], now)
  source.playbackRate.linearRampToValueAtTime(pitch[1], end)

  // Lets through what an open mouth does, so that the waves sound like voices.
  const mouth = context.createBiquadFilter()
  mouth.type = 'bandpass'
  mouth.frequency.value = 900
  mouth.Q.value = 0.8

  const loudness = context.createGain()
  loudness.gain.setValueAtTime(0, now)
  loudness.gain.linearRampToValueAtTime(volume, now + rise)
  loudness.gain.linearRampToValueAtTime(0, end)

  source.connect(mouth).connect(loudness).connect(context.destination)
  source.start(now)
  source.stop(end)
  playing = source
}

export function stopCrowd() {
  playing?.stop()
  playing = null
}

/** The microphone would hear the crowd, and nobody could understand an answer through it. */
export function setInUse(who: 'microphone' | 'voice', used: boolean) {
  if (used) {
    inUse.add(who)
    stopCrowd()
  } else {
    inUse.delete(who)
  }
}

/** An open context keeps the sound chip of a phone awake, so it is closed when the stadium mode goes off. */
export function closeSound() {
  stopCrowd()
  context?.close().catch(() => {})
  context = null
}
