// Voice-activity segmenter: turns a stream of 100 ms frames into utterances.
// An utterance ends after a pause, so each one is roughly one sentence or question.

export interface SegmenterOptions {
  sampleRate: number
  /** `asPartial`: nothing was said after the last onPartial, so it holds the same words. */
  onSegment: (samples: Float32Array, asPartial: boolean) => void
  onLevel?: (level: number, speaking: boolean) => void
  /**
   * Called at a short pause inside an utterance (before the pause is long enough to end it) with
   * everything said so far, so a question can be read and answered a moment earlier.
   */
  onPartial?: (samples: Float32Array) => void
  /**
   * While following is on (setProgress): about every second of speech, its last few seconds, so
   * the reading guide can find the word the user is on.
   */
  onProgress?: (samples: Float32Array) => void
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
const PARTIAL_PAUSE_MS = 200 // a short pause: maybe the end of the question, maybe a breath
const PARTIAL_MIN_VOICED_MS = 800
const PROGRESS_EVERY_MS = 1000
const PROGRESS_TAIL_FRAMES = 35 // 3.5 s: enough for the last few words, short for Whisper

export class Segmenter {
  private noiseFloor = 0.004
  private speaking = false
  private aboveCount = 0
  private partialVoicedMs = -1 // voicedMs when onPartial last fired in this utterance
  private silenceMs = 0
  private voicedMs = 0
  private frames: Float32Array[] = []
  private preroll: Float32Array[] = []
  private progress = false
  private progressAtMs = 0 // utterance length when onProgress last fired

  constructor(private readonly opts: SegmenterOptions) {}

  /** Turns the every-second look at the speech on or off. */
  setProgress(on: boolean): void {
    this.progress = on
  }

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
      if (this.progress && this.opts.onProgress && voiced && lengthMs - this.progressAtMs >= PROGRESS_EVERY_MS && this.voicedMs >= 600) {
        this.progressAtMs = lengthMs
        this.opts.onProgress(join(this.frames.slice(-PROGRESS_TAIL_FRAMES)))
      }
      if (this.opts.onPartial && this.silenceMs === PARTIAL_PAUSE_MS && this.voicedMs >= PARTIAL_MIN_VOICED_MS) {
        this.partialVoicedMs = this.voicedMs
        this.opts.onPartial(join(this.frames.slice(0, this.frames.length - 1)))
      }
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
    const asPartial = this.partialVoicedMs === voicedMs
    this.partialVoicedMs = -1
    this.progressAtMs = 0
    // Drop most of the trailing silence; keep a little so words are not clipped.
    const trailing = Math.max(0, Math.floor(this.silenceMs / FRAME_MS) - 3)
    const kept = trailing ? frames.slice(0, frames.length - trailing) : frames

    this.frames = []
    this.voicedMs = 0
    this.silenceMs = 0
    this.aboveCount = 0
    this.speaking = keepSpeaking

    if (voicedMs < MIN_VOICED_MS || !kept.length) return
    this.opts.onSegment(join(kept), asPartial)
  }
}

function join(frames: Float32Array[]): Float32Array {
  const out = new Float32Array(frames.reduce((n, f) => n + f.length, 0))
  let offset = 0
  for (const f of frames) {
    out.set(f, offset)
    offset += f.length
  }
  return out
}
