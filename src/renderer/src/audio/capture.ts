import { Segmenter } from './segmenter'
import { encodeWav } from './wav'

const SAMPLE_RATE = 16_000
const FRAME_SAMPLES = SAMPLE_RATE / 10 // 100 ms

// Runs on the audio thread: downmixes to mono and posts 100 ms frames.
const WORKLET_SOURCE = `
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = ${FRAME_SAMPLES};
    this.buf = new Float32Array(this.size);
    this.n = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (input && input.length) {
      const a = input[0];
      const b = input[1];
      for (let i = 0; i < a.length; i++) {
        this.buf[this.n++] = b ? (a[i] + b[i]) * 0.5 : a[i];
        if (this.n === this.size) {
          this.port.postMessage(this.buf, [this.buf.buffer]);
          this.buf = new Float32Array(this.size);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('pcm-capture', PcmCapture);
`

let workletUrl: string | null = null
function getWorkletUrl(): string {
  if (!workletUrl) {
    workletUrl = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'application/javascript' }))
  }
  return workletUrl
}

/** All audio the computer plays: the meeting app's voices, whichever app it is. */
export async function getSystemAudioStream(): Promise<MediaStream> {
  // Video is only requested because the API needs it. Ask for the smallest, slowest picture and
  // stop it at once: a running screen capture would keep the CPU and graphics card busy all meeting.
  const stream = await navigator.mediaDevices.getDisplayMedia({
    audio: true,
    video: { width: 1, height: 1, frameRate: 1 }
  })
  stream.getVideoTracks().forEach((t) => {
    t.stop()
    stream.removeTrack(t)
  })
  if (!stream.getAudioTracks().length) {
    stream.getTracks().forEach((t) => t.stop())
    throw new Error('No system audio found. Check your speakers or headphones.')
  }
  return stream
}

export async function getMicStream(deviceId: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: deviceId && deviceId !== 'default' ? { exact: deviceId } : undefined,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }
  })
}

export async function listMicrophones(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices.filter((d) => d.kind === 'audioinput')
}

export interface CaptureCallbacks {
  /** `asPartial`: the same words as the last onPartial (nothing was said after it). */
  onUtterance: (wav: ArrayBuffer, asPartial: boolean) => void
  /** Speech so far, at a short pause before the utterance ends (only when given). */
  onPartial?: (wav: ArrayBuffer) => void
  /** The last seconds of speech, about every second, while setProgress(true). */
  onProgress?: (wav: ArrayBuffer) => void
  onLevel: (level: number, speaking: boolean) => void
}

/** Pipes a MediaStream through the worklet and segmenter, emitting WAV utterances. */
export class AudioCapture {
  private ctx: AudioContext | null = null
  private node: AudioWorkletNode | null = null
  private segmenter: Segmenter
  private paused = false

  constructor(
    private readonly stream: MediaStream,
    cb: CaptureCallbacks
  ) {
    this.segmenter = new Segmenter({
      sampleRate: SAMPLE_RATE,
      onSegment: (samples, asPartial) => cb.onUtterance(encodeWav(samples, SAMPLE_RATE), asPartial),
      onPartial: cb.onPartial ? (samples) => cb.onPartial!(encodeWav(samples, SAMPLE_RATE)) : undefined,
      onProgress: cb.onProgress ? (samples) => cb.onProgress!(encodeWav(samples, SAMPLE_RATE)) : undefined,
      onLevel: cb.onLevel
    })
  }

  async start(): Promise<void> {
    // The context resamples whatever the device gives to 16 kHz, which is what Whisper wants.
    this.ctx = new AudioContext({ sampleRate: SAMPLE_RATE })
    await this.ctx.audioWorklet.addModule(getWorkletUrl())
    const source = this.ctx.createMediaStreamSource(this.stream)
    this.node = new AudioWorkletNode(this.ctx, 'pcm-capture')
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (!this.paused) this.segmenter.push(e.data)
    }
    // The node must reach the destination to be processed; a muted gain keeps it silent.
    const mute = this.ctx.createGain()
    mute.gain.value = 0
    source.connect(this.node)
    this.node.connect(mute)
    mute.connect(this.ctx.destination)
  }

  /** Sends the last seconds of speech about every second (for the reading guide), or stops. */
  setProgress(on: boolean): void {
    this.segmenter.setProgress(on)
  }

  setPaused(paused: boolean): void {
    if (paused && !this.paused) this.segmenter.flush()
    this.paused = paused
  }

  async stop(): Promise<void> {
    this.segmenter.flush()
    if (this.node) this.node.port.onmessage = null
    this.node?.disconnect()
    this.stream.getTracks().forEach((t) => t.stop())
    await this.ctx?.close().catch(() => undefined)
    this.ctx = null
    this.node = null
  }
}
