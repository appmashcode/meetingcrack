// This computer, for the first-run check: Windows version, memory, processor, graphics card,
// and the free space on each drive so the user can choose where the AI models go.
import { existsSync, statfsSync } from 'fs'
import { arch, cpus, release, totalmem } from 'os'
import type { SystemInfo } from '@shared/types'
import { defaultModelsDir, gpuInfo, modelsDir } from './localTools'

const GB = 1024 ** 3
const round = (n: number): number => Math.round(n * 10) / 10

/** Space the download takes (engines, models and room to unpack), in GB. */
const NEED_GPU = 5
const NEED_CPU = 4

function drives(): SystemInfo['drives'] {
  const out: SystemInfo['drives'] = []
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const root = `${letter}:\\`
    try {
      if (!existsSync(root)) continue
      const s = statfsSync(root)
      const total = s.blocks * s.bsize
      // Card readers and empty DVD drives report nothing: leave them out.
      if (total > 0) out.push({ root, freeGB: round((s.bavail * s.bsize) / GB), totalGB: round(total / GB) })
    } catch {
      // A drive that is not ready (no disc, locked): skip it.
    }
  }
  return out
}

export function systemInfo(): SystemInfo {
  const [major, , build] = release().split('.').map(Number)
  const win11 = major === 10 && build >= 22000
  const gpu = gpuInfo()
  const list = cpus()
  return {
    os: `Windows ${win11 ? '11' : major === 10 ? '10' : release()} (${arch() === 'x64' ? '64-bit' : arch()})`,
    osOk: major >= 10 && arch() === 'x64',
    ramGB: Math.round(totalmem() / GB),
    cpu: (list[0]?.model ?? 'Unknown').replace(/\s+/g, ' ').trim(),
    cores: list.length,
    gpu,
    drives: drives(),
    defaultDir: defaultModelsDir(),
    modelsDir: modelsDir(),
    needGB: gpu ? NEED_GPU : NEED_CPU
  }
}
