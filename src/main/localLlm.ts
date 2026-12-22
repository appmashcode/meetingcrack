// Local AI: the last backup for translation and answers. Runs llama.cpp's llama-server with a
// small model (Qwen3.5-4B) on the NVIDIA GPU. It is slower and simpler than the cloud models
// but has no limit and needs no internet. It is loaded only during a live session, so the
// graphics card's memory is free the rest of the time.
import { net } from 'electron'
import { spawn, type ChildProcess } from 'child_process'
import { copyFileSync, existsSync, mkdirSync } from 'fs'
import { join } from 'path'
import type { LocalEngineStatus } from '@shared/types'
import { download, findFile, wasPaused, freePort, hasNvidiaGpu, mb, runGently, toolsDir, unzip, waitForHttp } from './localTools'
import { whisperBinDir } from './whisper'

const BUILD = 'b13548'
const RELEASE = `https://github.com/ggml-org/llama.cpp/releases/download/${BUILD}`
// CUDA 12.4: CUDA 13 dropped support for older cards such as the GTX 10 series.
const ZIP_GPU = `llama-${BUILD}-bin-win-cuda-12.4-x64.zip`
const ZIP_CUDART = 'cudart-llama-bin-win-cuda-12.4-x64.zip'
const ZIP_CPU = `llama-${BUILD}-bin-win-cpu-x64.zip`
const MODEL = 'Qwen3.5-4B-Q4_K_M.gguf'
const MODEL_URL = `https://huggingface.co/ggml-org/Qwen3.5-4B-GGUF/resolve/main/${MODEL}`
export const LOCAL_MODEL_NAME = 'Qwen3.5 4B'
const CUDA_DLLS = ['cudart64_12.dll', 'cublas64_12.dll', 'cublasLt64_12.dll']

const root = (): string => toolsDir('llm')
const binDir = (): string => join(root(), 'bin')
const modelPath = (): string => join(root(), 'models', MODEL)

let status: LocalEngineStatus = { state: 'missing', message: '', gpu: false, model: '' }
let listener: (s: LocalEngineStatus) => void = () => undefined
let proc: ChildProcess | null = null
let port = 0
let installing = false
let starting: Promise<void> | null = null

export const getLocalLlmStatus = (): LocalEngineStatus => status
export const onLocalLlmStatus = (fn: (s: LocalEngineStatus) => void): void => {
  listener = fn
}
function setStatus(patch: Partial<LocalEngineStatus>): void {
  status = { ...status, ...patch }
  listener(status)
}

const serverExe = (): string | null => findFile(binDir(), 'llama-server.exe')
const installed = (): boolean => !!serverExe() && existsSync(modelPath())
const usesGpu = (): boolean => !!findFile(binDir(), 'ggml-cuda.dll') && hasNvidiaGpu()

export const localLlmReady = (): boolean => status.state === 'ready' && !!proc
export const localLlmBase = (): string => `http://127.0.0.1:${port}/v1`

/** Sets the status from what is on disk (call once at startup). */
export function refreshLocalLlm(): void {
  if (proc || installing) return
  setStatus({
    state: installed() ? 'stopped' : 'missing',
    message: '',
    gpu: installed() ? usesGpu() : hasNvidiaGpu(),
    model: installed() ? LOCAL_MODEL_NAME : '',
    progress: undefined
  })
}

/** Loads the model into memory. Safe to call more than once. */
export function startLocalLlm(): Promise<void> {
  // Still loading: callers wait for the same load instead of finding it "not ready".
  if (starting) return starting
  if (proc || installing || !installed()) return Promise.resolve()
  starting ??= start().finally(() => {
    starting = null
  })
  return starting
}

async function start(): Promise<void> {
  const exe = serverExe()!
  const gpu = usesGpu()
  setStatus({ state: 'starting', message: 'Loading the local AI model…', gpu, model: LOCAL_MODEL_NAME })
  port = await freePort()
  const args = [
    '-m', modelPath(),
    '--host', '127.0.0.1',
    '--port', String(port),
    // Two requests at once (translation and answer), 8k tokens each: enough for the CV and the conversation.
    '-c', '16384',
    '-np', '2',
    '--jinja',
    // No hidden "thinking" before the answer: it would only add seconds.
    '--reasoning-budget', '0',
    '-ngl', gpu ? '99' : '0',
    // The model goes straight to the graphics card instead of also keeping a ~3 GB copy in RAM.
    ...(gpu ? ['--load-mode', 'none', '-t', '2'] : [])
  ]
  const child = spawn(exe, args, { cwd: join(exe, '..'), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
  proc = child
  runGently(child.pid)
  let stderr = ''
  child.stderr?.on('data', (d: Buffer) => {
    stderr = (stderr + d.toString()).slice(-3000)
  })
  child.on('exit', (code) => {
    if (proc !== child) return
    proc = null
    const why = stderr.trim().split(/\r?\n/).pop() ?? ''
    setStatus({ state: 'error', message: `Local AI stopped (code ${code}). ${why}`.trim() })
  })

  const up = await waitForHttp(`http://127.0.0.1:${port}/health`, () => proc === child, 120_000)
  if (proc !== child) return
  if (!up) {
    stopLocalLlm()
    setStatus({ state: 'error', message: 'The local AI model took too long to load.' })
    return
  }
  // One tiny request so the first real answer does not pay for warming up the GPU.
  await net
    .fetch(`${localLlmBase()}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // A few hundred tokens, so the GPU code for long prompts is ready before the first real line.
      body: JSON.stringify({
        messages: [{ role: 'user', content: `${'The meeting is about a React Native app and its release. '.repeat(40)}Reply OK.` }],
        max_tokens: 4,
        chat_template_kwargs: { enable_thinking: false }
      }),
      signal: AbortSignal.timeout(30_000)
    })
    .catch(() => undefined)
  if (proc === child) setStatus({ state: 'ready', message: '' })
}

/** Frees the graphics card's memory again. */
export function stopLocalLlm(): void {
  const child = proc
  if (!child) return
  proc = null
  child.kill()
  if (!installing) refreshLocalLlm()
}

/** Downloads llama.cpp and the model, then leaves it ready to load. */
export async function installLocalLlm(): Promise<void> {
  if (installing) return
  installing = true
  const gpu = hasNvidiaGpu()
  try {
    mkdirSync(binDir(), { recursive: true })
    mkdirSync(join(root(), 'models'), { recursive: true })
    const progress = (label: string) => (done: number, total: number) =>
      setStatus({
        state: 'installing',
        gpu,
        model: '',
        message: `Downloading ${label}… ${mb(done)}${total ? ` / ${mb(total)}` : ''} MB`,
        progress: total ? done / total : undefined,
        done,
        total
      })
    if (!existsSync(modelPath())) await download(MODEL_URL, modelPath(), progress('the AI model'))
    if (!serverExe()) {
      const zip = join(root(), gpu ? ZIP_GPU : ZIP_CPU)
      await download(`${RELEASE}/${gpu ? ZIP_GPU : ZIP_CPU}`, zip, progress('llama.cpp'))
      setStatus({ state: 'installing', message: 'Unpacking…', progress: undefined })
      unzip(zip, binDir())
    }
    if (gpu) {
      // The CUDA runtime is the same one local Whisper already has: copy it instead of downloading 400 MB.
      const exeDir = join(serverExe()!, '..')
      const missing = CUDA_DLLS.filter((dll) => !existsSync(join(exeDir, dll)))
      const fromWhisper = missing.map((dll) => findFile(whisperBinDir(), dll))
      if (missing.length && fromWhisper.every(Boolean)) {
        missing.forEach((dll, i) => copyFileSync(fromWhisper[i]!, join(exeDir, dll)))
      } else if (missing.length) {
        const zip = join(root(), ZIP_CUDART)
        await download(`${RELEASE}/${ZIP_CUDART}`, zip, progress('the CUDA runtime'))
        unzip(zip, exeDir)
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
  refreshLocalLlm()
}
