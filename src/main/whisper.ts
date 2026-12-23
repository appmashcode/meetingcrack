// Local speech-to-text: runs whisper.cpp's whisper-server on this computer (on the NVIDIA GPU
// when there is one). It is free and has no daily limit, so Groq's Whisper limit stops being
// the thing that ends a long meeting. Groq stays as the fallback.
import { net } from 'electron'
import { spawn, type ChildProcess } from 'child_process'
import { existsSync, mkdirSync } from 'fs'
import { join } from 'path'
import type { LocalEngineStatus } from '@shared/types'
import type { TranscriptionOut } from './groq'
import { download, findFile, wasPaused, freePort, hasNvidiaGpu, mb, runGently, toolsDir, unzip, waitForHttp } from './localTools'

const RELEASE = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907'
const MODELS = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main'

/** What to install: a CUDA build and the turbo model on an NVIDIA GPU, a small CPU build otherwise. */
const ASSETS = {
  gpu: { zip: 'whisper-bin-win-cuda-12.4.0-x64.zip', model: 'ggml-large-v3-turbo-q5_0.bin', size: '1.3 GB' },
  cpu: { zip: 'whisper-bin-x64.zip', model: 'ggml-small-q5_1.bin', size: '200 MB' }
}

const root = (): string => toolsDir('whisper')
export const whisperBinDir = (): string => join(root(), 'bin')
const binDir = whisperBinDir
const modelDir = (): string => join(root(), 'models')

let status: LocalEngineStatus = { state: 'missing', message: '', gpu: false, model: '' }
let listener: (s: LocalEngineStatus) => void = () => undefined
let proc: ChildProcess | null = null
let port = 0
let installing = false

export function getLocalSttStatus(): LocalEngineStatus {
  return status
}

export function onLocalSttStatus(fn: (s: LocalEngineStatus) => void): void {
  listener = fn
  // Installed but not loaded yet (it loads when the window opens): say so instead of "missing".
  if (status.state === 'missing' && findFile(binDir(), 'whisper-server.exe') && installedModel()) {
    const model = installedModel()!.split(/[\\/]/).pop()!.replace(/^ggml-|\.bin$/g, '')
    status = { state: 'stopped', message: '', gpu: !!findFile(binDir(), 'ggml-cuda.dll') && hasNvidiaGpu(), model }
  }
}

function setStatus(patch: Partial<LocalEngineStatus>): void {
  status = { ...status, ...patch }
  listener(status)
}

export const localSttReady = (): boolean => status.state === 'ready' && !!proc

function installedModel(): string | null {
  for (const m of [ASSETS.gpu.model, ASSETS.cpu.model]) {
    const p = join(modelDir(), m)
    if (existsSync(p)) return p
  }
  return null
}

let starting: Promise<void> | null = null

/** Starts whisper-server when it is installed. Safe to call more than once. */
export function startLocalStt(): Promise<void> {
  if (starting) return starting
  if (proc || installing) return Promise.resolve()
  starting ??= start().finally(() => {
    starting = null
  })
  return starting
}

async function start(): Promise<void> {
  const exe = findFile(binDir(), 'whisper-server.exe')
  const model = installedModel()
  const gpu = !!findFile(binDir(), 'ggml-cuda.dll') && hasNvidiaGpu()
  const modelName = model ? model.split(/[\\/]/).pop()!.replace(/^ggml-|\.bin$/g, '') : ''
  if (!exe || !model) {
    setStatus({ state: 'missing', message: '', gpu: hasNvidiaGpu(), model: '' })
    return
  }
  setStatus({ state: 'starting', message: 'Loading the speech model…', gpu, model: modelName, progress: undefined })
  port = await freePort()
  const args = [
    '-m', model,
    '--host', '127.0.0.1',
    '--port', String(port),
    // On the graphics card the CPU only feeds it: 2 threads leave the rest of the PC free.
    '-t', gpu ? '2' : '4',
    // Greedy decoding without temperature fallback: one pass, predictable speed.
    '-bo', '1',
    '-nf',
    // No "[music]" or "(laughs)" tokens; no per-language probability list in the reply.
    '-sns',
    '-nlp',
    '-l', 'auto'
  ]
  if (!gpu) args.push('-ng')
  const child = spawn(exe, args, { cwd: join(exe, '..'), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
  proc = child
  runGently(child.pid)
  let stderr = ''
  child.stderr?.on('data', (d: Buffer) => {
    stderr = (stderr + d.toString()).slice(-2000)
  })
  child.on('exit', (code) => {
    if (proc !== child) return
    proc = null
    if (status.state !== 'missing') {
      const why = stderr.trim().split(/\r?\n/).pop() ?? ''
      setStatus({ state: 'error', message: `Local Whisper stopped (code ${code}). ${why}`.trim() })
    }
  })

  // Wait until the server answers, then run one tiny request so the GPU is warm for the first real line.
  await waitForHttp(`http://127.0.0.1:${port}/`, () => proc === child, 60_000)
  if (proc !== child) return
  try {
    await inference(silentWav(), undefined, undefined, 30_000)
    setStatus({ state: 'ready', message: '' })
  } catch (err) {
    setStatus({ state: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}

export function stopLocalStt(): void {
  const child = proc
  if (!child) return
  proc = null
  child.kill()
  if (!installing) setStatus({ state: installedModel() ? 'stopped' : 'missing', message: '' })
}

/** Checks the disk again, e.g. after the models folder changed. */
export function refreshLocalStt(): void {
  if (proc || installing) return
  const model = installedModel()
  const ready = !!model && !!findFile(binDir(), 'whisper-server.exe')
  setStatus({
    state: ready ? 'stopped' : 'missing',
    message: '',
    progress: undefined,
    gpu: ready ? !!findFile(binDir(), 'ggml-cuda.dll') && hasNvidiaGpu() : hasNvidiaGpu(),
    model: ready ? model!.split(/[\\/]/).pop()!.replace(/^ggml-|\.bin$/g, '') : ''
  })
}

/** Downloads whisper.cpp and a model, unpacks them and starts the server. */
export async function installLocalStt(): Promise<void> {
  if (installing) return
  installing = true
  const gpu = hasNvidiaGpu()
  const asset = gpu ? ASSETS.gpu : ASSETS.cpu
  try {
    stopLocalStt()
    mkdirSync(binDir(), { recursive: true })
    mkdirSync(modelDir(), { recursive: true })
    const steps: { url: string; dest: string; label: string; skip: boolean }[] = [
      {
        url: `${MODELS}/${asset.model}`,
        dest: join(modelDir(), asset.model),
        label: 'speech model',
        skip: existsSync(join(modelDir(), asset.model))
      },
      {
        url: `${RELEASE}/${asset.zip}`,
        dest: join(root(), asset.zip),
        label: gpu ? 'Whisper (GPU build)' : 'Whisper',
        skip: !!findFile(binDir(), 'whisper-server.exe')
      }
    ]
    for (const step of steps.filter((s) => !s.skip)) {
      await download(step.url, step.dest, (done, total) =>
        setStatus({
          state: 'installing',
          gpu,
          model: '',
          message: `Downloading ${step.label}… ${mb(done)}${total ? ` / ${mb(total)}` : ''} MB`,
          progress: total ? done / total : undefined,
          done,
          total
        })
      )
      if (step.dest.endsWith('.zip')) {
        setStatus({ state: 'installing', message: 'Unpacking…', progress: undefined })
        unzip(step.dest, binDir())
      }
    }
  } catch (err) {
    installing = false
    // Paused: what was downloaded stays and Resume goes on from there.
    if (wasPaused(err)) setStatus({ state: 'paused', message: 'Paused' })
    else setStatus({ state: 'error', message: err instanceof Error ? err.message : String(err) })
    return
  }
  installing = false
  await startLocalStt()
}

/**
 * Whisper always encodes a 30 s window, which costs ~1 s on a GTX 1070 even for a 3 s line.
 * Encoding only as much as the clip needs (plus a second of headroom) gives the same text
 * in ~0.2-0.3 s. One audio_ctx unit is 20 ms; the full window is 1500.
 */
function audioCtx(wav: ArrayBuffer): number {
  const seconds = Math.max(0, wav.byteLength - 44) / 32000 // 16 kHz, 16-bit mono
  const units = Math.ceil(((seconds + 1) * 50) / 64) * 64
  return Math.min(1500, Math.max(256, units))
}

/** Raw call to whisper-server's /inference endpoint. */
async function inference(
  wav: ArrayBuffer,
  languageCode: string | undefined,
  prompt: string | undefined,
  timeoutMs: number
): Promise<TranscriptionOut> {
  const form = new FormData()
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav')
  form.append('response_format', 'verbose_json')
  form.append('temperature', '0')
  form.append('language', languageCode || 'auto')
  form.append('audio_ctx', String(audioCtx(wav)))
  if (prompt) form.append('prompt', prompt)
  const res = await net.fetch(`http://127.0.0.1:${port}/inference`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(timeoutMs)
  })
  if (!res.ok) throw new Error(`Local Whisper error ${res.status}`)
  const body = (await res.json()) as {
    text?: string
    language?: string
    error?: string
    segments?: { no_speech_prob?: number }[]
  }
  if (body.error) throw new Error(`Local Whisper: ${body.error}`)
  const segs = body.segments ?? []
  const noSpeechProb = segs.length ? segs.reduce((sum, s) => sum + (s.no_speech_prob ?? 0), 0) / segs.length : 0
  return { text: (body.text ?? '').replace(/\s+/g, ' ').trim(), language: body.language ?? '', noSpeechProb }
}

/** Transcribes one utterance on this computer. Throws so the caller can fall back to Groq. */
// Whisper works on one clip at a time. Clips wait here, and the other person's speech goes
// ahead of the user's own, so a question is never stuck behind the microphone.
const waiting: { urgent: boolean; run: () => void }[] = []
let working = false

function nextClip(): void {
  if (working || !waiting.length) return
  const i = waiting.findIndex((j) => j.urgent)
  const job = waiting.splice(i >= 0 ? i : 0, 1)[0]
  working = true
  job.run()
}

export function transcribeLocal(
  wav: ArrayBuffer,
  languageCode?: string,
  prompt?: string,
  urgent = false,
  partial = false
): Promise<TranscriptionOut> {
  if (!localSttReady()) return Promise.reject(new Error('Local Whisper is not running'))
  // A look at speech still going on is only worth it when Whisper is free: finished lines come first.
  if (partial && (working || waiting.length)) return Promise.resolve({ text: '', language: '', noSpeechProb: 1 })
  return new Promise((resolve, reject) => {
    waiting.push({
      urgent,
      run: () =>
        inference(wav, languageCode, prompt, partial ? 4_000 : 12_000)
          .then(resolve, reject)
          .finally(() => {
            working = false
            nextClip()
          })
    })
    nextClip()
  })
}

/** A quarter second of silence as a 16 kHz WAV. */
function silentWav(): ArrayBuffer {
  const samples = 4000
  const buf = new ArrayBuffer(44 + samples * 2)
  const v = new DataView(buf)
  const str = (o: number, t: string): void => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, 36 + samples * 2, true)
  str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, 16000, true)
  v.setUint32(28, 32000, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  str(36, 'data')
  v.setUint32(40, samples * 2, true)
  return buf
}

/** How big the install will be on this computer, for the button label. */
export function installSize(): string {
  return (hasNvidiaGpu() ? ASSETS.gpu : ASSETS.cpu).size
}
