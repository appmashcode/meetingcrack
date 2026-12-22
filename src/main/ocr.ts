// Reads the text in a screenshot with the OCR built into Windows (Windows.Media.Ocr). It runs on
// this computer, needs no internet and no AI provider, and takes under a second, so a pasted
// screenshot can be answered by any engine, the local AI included.
import { app } from 'electron'
import { spawn } from 'child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'

const SCRIPT = `param([string]$Path)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Path)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) { throw 'Windows has no text recognition for your language. Add English in Settings > Time & language.' }
$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$result.Lines | ForEach-Object { $_.Text }
`

const dir = (): string => join(app.getPath('temp'), 'break-language-barrier-ocr')

/** The text in a PNG image, line by line. */
export function readImageText(png: Buffer): Promise<string> {
  mkdirSync(dir(), { recursive: true })
  const script = join(dir(), 'ocr-v1.ps1')
  if (!existsSync(script)) writeFileSync(script, SCRIPT, 'utf8')
  const image = join(dir(), `shot-${Date.now()}.png`)
  writeFileSync(image, png)
  return new Promise<string>((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, image],
      { windowsHide: true }
    )
    let out = ''
    let err = ''
    child.stdout.on('data', (d: Buffer) => (out += d.toString('utf8')))
    child.stderr.on('data', (d: Buffer) => (err += d.toString('utf8')))
    const timer = setTimeout(() => child.kill(), 20_000)
    const done = (): void => {
      clearTimeout(timer)
      rmSync(image, { force: true })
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
