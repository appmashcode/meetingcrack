// Reads the text in a screenshot with the OCR built into Windows (Windows.Media.Ocr). It runs on
// this computer, needs no internet and no AI provider, and takes under a second, so a pasted
// screenshot can be answered by any engine, the local AI included.
import { app, nativeImage } from 'electron'
import { spawn } from 'child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'

const SCRIPT = `param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Paths)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) { throw 'Windows has no text recognition for your language. Add English in Settings > Time & language.' }
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$first = $true
foreach ($Path in $Paths) {
  if (-not $first) { '=====BRIDGETALK-NEXT-IMAGE=====' }
  $first = $false
  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Path)) ([Windows.Storage.StorageFile])
  $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
  $result.Lines | ForEach-Object { $_.Text }
  $stream.Dispose()
}
`

const dir = (): string => join(app.getPath('temp'), 'bridgetalk-ocr')

/** Windows OCR refuses larger images; twice a full-HD screen fits. */
const MAX_SIDE = 4000
const letters = (text: string): number => (text.match(/[\p{L}\p{N}]/gu) ?? []).length

/**
 * Two versions of the screenshot for the OCR, both made larger (small text is read much better
 * at twice the size: "olleh" was read "Olleh"): as it is, and with pure red removed, since the
 * red wavy underline of a code editor hides the words above it (a whole line of code went
 * missing). Red text (an error message) is lost in the second, so the one with more text is used.
 */
function prepare(png: Buffer): Buffer[] {
  let image = nativeImage.createFromBuffer(png)
  const size = image.getSize()
  if (!size.width || !size.height) return [png]
  const scale = Math.min(2, MAX_SIDE / Math.max(size.width, size.height))
  if (scale > 1.2) {
    image = image.resize({ width: Math.round(size.width * scale), height: Math.round(size.height * scale), quality: 'good' })
  }
  const { width, height } = image.getSize()
  const px = image.toBitmap() // BGRA
  // The background: the most common colour among some of the pixels.
  const seen = new Map<number, number>()
  for (let i = 0; i < px.length; i += 4 * 97) {
    const key = ((px[i + 2] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i] >> 4)
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }
  const bg = [...seen.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
  const [bgR, bgG, bgB] = [((bg >> 8) & 15) * 17, ((bg >> 4) & 15) * 17, (bg & 15) * 17]
  let red = 0
  for (let i = 0; i < px.length; i += 4) {
    const b = px[i]
    const g = px[i + 1]
    const r = px[i + 2]
    if (r > 120 && r > g * 1.8 && r > b * 1.8) {
      px[i] = bgB
      px[i + 1] = bgG
      px[i + 2] = bgR
      red++
    }
  }
  // JPEG: encoding two large PNGs took most of a second.
  const larger = image.toJPEG(92)
  return red ? [larger, nativeImage.createFromBitmap(px, { width, height }).toJPEG(92)] : [larger]
}

/** The text in a PNG image, line by line. */
export async function readImageText(png: Buffer): Promise<string> {
  let images: Buffer[]
  try {
    images = prepare(png)
  } catch {
    images = [png]
  }
  // Both read at the same time, in two processes: about a third faster than one after the other.
  const texts = (await Promise.all(images.map((image, i) => runOcr(image, i)))).map((t) => t.trim())
  // On a tie the red-free version wins: it is the one without hidden words.
  return fixSlips(texts.reduce((best, t) => (letters(t) >= letters(best) ? t : best), ''))
}

/**
 * Reading slips that are never right, fixed so the AI gets real names: "g" read as "q" (English
 * has "inq" only before "u": reverseStrinq is reverseString), "l" read as "I" in console.log.
 */
export function fixSlips(text: string): string {
  return text.replace(/inq(?!u)/g, 'ing').replace(/\bconsole\.Iog\b/g, 'console.log')
}

function runOcr(jpg: Buffer, tag: number): Promise<string> {
  mkdirSync(dir(), { recursive: true })
  const script = join(dir(), 'ocr-v2.ps1')
  if (!existsSync(script)) writeFileSync(script, SCRIPT, 'utf8')
  // Windows reads the format from the bytes, so the name does not matter (a PNG falls back here too).
  const files = [join(dir(), `shot-${Date.now()}-${tag}.jpg`)]
  writeFileSync(files[0], jpg)
  return new Promise<string>((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...files],
      { windowsHide: true }
    )
    let out = ''
    let err = ''
    child.stdout.on('data', (d: Buffer) => (out += d.toString('utf8')))
    child.stderr.on('data', (d: Buffer) => (err += d.toString('utf8')))
    const timer = setTimeout(() => child.kill(), 20_000)
    const done = (): void => {
      clearTimeout(timer)
      for (const f of files) rmSync(f, { force: true })
    }
    child.on('error', (e) => {
      done()
      reject(e)
    })
    child.on('close', (code) => {
      done()
      if (code === 0) resolve(out.replace(/\r/g, '').trim())
      else {
        const why = err.split('\n').find((l) => l.trim() && !l.startsWith('At ')) ?? ''
        reject(new Error(`Could not read the screenshot. ${why.trim()}`.trim()))
      }
    })
  })
}
