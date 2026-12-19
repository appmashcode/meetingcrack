// Voice-activity segmenter: turns a stream of 100 ms frames into utterances.
// An utterance ends after a pause, so each one is roughly one sentence or question.

export interface SegmenterOptions {
  sampleRate: number
  onSegment: (samples: Float32Array) => void
  onLevel?: (level: number, speaking: boolean) => void
}

const FRAME_MS = 100
const START_FRAMES = 2 // 200 ms of voice before a segment starts
const END_SILENCE_MS = 500 // pause that ends a sentence (lower = faster answers, but may cut mid-sentence)
const SOFT_CUT_AFTER_MS = 12_000 // after this, a shorter pause is enough to cut
const SOFT_SILENCE_MS = 350
const MAX_SEGMENT_MS = 25_000
const MIN_VOICED_MS = 400
const PREROLL_FRAMES = 3
const MIN_THRESHOLD = 0.006

export class Segmenter {
  private noiseFloor = 0.004
  private speaking = false
  private aboveCount = 0
  private silenceMs = 0
  private voicedMs = 0
  private frames: Float32Array[] = []
  private preroll: Float32Array[] = []

  constructor(private readonly opts: SegmenterOptions) {}

  push(frame: Float32Array): void {
    let sum = 0
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i]
    const rms = Math.sqrt(sum / frame.length)
    const threshold = Math.max(MIN_THRESHOLD, this.noiseFloor * 3)
    const voiced = rms > threshold

    if (!this.speaking) {
      // Slowly learn the background noise level while nobody talks.
      if (!voiced) this.noiseFloor = this.noiseFloor * 0.95 + rms * 0.05
      this.preroll.push(frame)
      if (this.preroll.length > PREROLL_FRAMES) this.preroll.shift()
      this.aboveCount = voiced ? this.aboveCount + 1 : 0
      if (this.aboveCount >= START_FRAMES) {
        this.speaking = true
        this.frames = [...this.preroll]
        this.preroll = []
        this.voicedMs = this.aboveCount * FRAME_MS
        this.silenceMs = 0
      }
    } else {
      this.frames.push(frame)
      if (voiced) {
        this.voicedMs += FRAME_MS
        this.silenceMs = 0
      } else {
        this.silenceMs += FRAME_MS
      }
      const lengthMs = this.frames.length * FRAME_MS
      const pauseNeeded = lengthMs > SOFT_CUT_AFTER_MS ? SOFT_SILENCE_MS : END_SILENCE_MS
      if (this.silenceMs >= pauseNeeded) {
        this.finish()
      } else if (lengthMs >= MAX_SEGMENT_MS) {
        this.finish(true)
      }
    }

    this.opts.onLevel?.(Math.min(1, rms / 0.12), this.speaking)
  }

  /** Emits whatever is buffered (used when the user stops listening). */
  flush(): void {
    if (this.speaking) this.finish()
  }

  private finish(keepSpeaking = false): void {
    const frames = this.frames
    const voicedMs = this.voicedMs
    // Drop most of the trailing silence; keep a little so words are not clipped.
    const trailing = Math.max(0, Math.floor(this.silenceMs / FRAME_MS) - 3)
    const kept = trailing ? frames.slice(0, frames.length - trailing) : frames

    this.frames = []
    this.voicedMs = 0
    this.silenceMs = 0
    this.aboveCount = 0
    this.speaking = keepSpeaking

    if (voicedMs < MIN_VOICED_MS || !kept.length) return
    const total = kept.reduce((n, f) => n + f.length, 0)
    const out = new Float32Array(total)
    let offset = 0
    for (const f of kept) {
      out.set(f, offset)
      offset += f.length
    }
    this.opts.onSegment(out)
  }
}
