import { dialog, type BrowserWindow } from 'electron'
import { readFile } from 'fs/promises'
import { basename, extname } from 'path'
import mammoth from 'mammoth'
// Import the library file directly: the package index runs a debug script when loaded.
import pdfParse from 'pdf-parse/lib/pdf-parse.js'
import type { ApiResult, ImportedFile } from '@shared/types'

const MAX_CHARS = 20_000

async function extract(path: string): Promise<string> {
  const ext = extname(path).toLowerCase()
  const buffer = await readFile(path)
  if (ext === '.pdf') {
    const result = await pdfParse(buffer)
    return result.text
  }
  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer })
    return result.value
  }
  return buffer.toString('utf8')
}

export async function importTextFile(win: BrowserWindow | null): Promise<ApiResult<ImportedFile | null>> {
  const options = {
    title: 'Choose a file',
    properties: ['openFile' as const],
    filters: [
      { name: 'Documents', extensions: ['pdf', 'docx', 'txt', 'md'] },
      { name: 'All files', extensions: ['*'] }
    ]
  }
  const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (picked.canceled || !picked.filePaths[0]) return { ok: true, data: null }

  const path = picked.filePaths[0]
  try {
    const text = (await extract(path))
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    if (!text) {
      return {
        ok: false,
        error: 'No text found in this file. If the PDF is a scan or image, copy and paste the text instead.'
      }
    }
    return { ok: true, data: { name: basename(path), text: text.slice(0, MAX_CHARS) } }
  } catch (err) {
    console.error('File import failed:', err)
    return { ok: false, error: 'Could not read the file. Try a PDF, DOCX or TXT file.' }
  }
}
