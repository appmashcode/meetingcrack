// Helpers shared by the local engines (Whisper for listening, llama.cpp for answers):
// where they live on disk, downloading, unpacking and finding a free port.
import { app, net } from 'electron'
import { spawnSync } from 'child_process'
import { constants, setPriority } from 'os'
import { createWriteStream, existsSync, readdirSync, renameSync, rmSync, statSync } from 'fs'
import { createServer } from 'node:net'
import { join } from 'path'

/** %LOCALAPPDATA%\BreakLanguageBarrier\<name>: big files stay out of the roaming profile. */
export const toolsDir = (name: string): string =>
  join(process.env.LOCALAPPDATA || app.getPath('userData'), 'BreakLanguageBarrier', name)

let gpuCache: boolean | null = null
export function hasNvidiaGpu(): boolean {
  if (gpuCache === null) {
    try {
      gpuCache = spawnSync('nvidia-smi', ['-L'], { timeout: 5000, windowsHide: true }).status === 0
    } catch {
      gpuCache = false
    }
  }
  return gpuCache
}

/** Finds a file by name anywhere under a folder (the zips nest their files differently). */
export function findFile(dir: string, name: string): string | null {
  if (!existsSync(dir)) return null
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (entry.toLowerCase() === name.toLowerCase()) return full
    if (statSync(full).isDirectory()) {
      const found = findFile(full, name)
      if (found) return found
    }
  }
  return null
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const p = (srv.address() as { port: number }).port
      srv.close(() => resolve(p))
    })
  })
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Downloads to dest (via a .part file), reporting bytes done and the total size. */
export async function download(
  url: string,
  dest: string,
  onProgress: (done: number, total: number) => void
): Promise<void> {
  const res = await net.fetch(url)
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status}): ${url.split('/').pop()}`)
  const total = Number(res.headers.get('content-length')) || 0
  const tmp = dest + '.part'
  const out = createWriteStream(tmp)
  const reader = res.body.getReader()
  let done = 0
  let reported = 0
  try {
    for (;;) {
      const { value, done: end } = await reader.read()
      if (end) break
      done += value.length
      if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()))
      // Chunks arrive thousands of times a second: report a few times a second.
      if (Date.now() - reported > 250) {
        reported = Date.now()
        onProgress(done, total)
      }
    }
  } finally {
    await new Promise<void>((r) => out.end(r))
  }
  if (total && done < total) throw new Error('Download was cut off. Please try again.')
  renameSync(tmp, dest)
}

/** Unpacks a zip with Windows' own tar and deletes the zip. */
export function unzip(zip: string, dir: string): void {
  const tar = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  const r = spawnSync(tar, ['-xf', zip, '-C', dir], { windowsHide: true })
  if (r.status !== 0) throw new Error(`Could not unpack ${zip.split(/[\\/]/).pop()}: ${r.stderr?.toString().slice(0, 200)}`)
  rmSync(zip, { force: true })
}

/** Polls a local URL until it answers 200, the process dies (alive() false) or time runs out. */
export async function waitForHttp(url: string, alive: () => boolean, maxMs = 90_000): Promise<boolean> {
  for (const end = Date.now() + maxMs; Date.now() < end && alive(); ) {
    try {
      const res = await net.fetch(url, { signal: AbortSignal.timeout(1000) })
      if (res.ok) return true
    } catch {
      /* not up yet */
    }
    await sleep(250)
  }
  return false
}

export const mb = (bytes: number): string => (bytes / 1e6).toFixed(0)

/**
 * Runs a local engine below normal priority, so the user's other apps (browser, editor, the
 * meeting itself) stay smooth. The heavy work is on the graphics card, so answers barely slow down.
 */
export function runGently(pid: number | undefined): void {
  if (!pid) return
  try {
    setPriority(pid, constants.priority.PRIORITY_BELOW_NORMAL)
  } catch {
    // Not allowed on this system: it just runs at normal priority.
  }
}
