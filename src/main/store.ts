import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import { mergeSettings } from '@shared/defaults'
import type { PublicState, Settings } from '@shared/types'

interface StoredData {
  settings: Settings
  /** API key, encrypted with the OS keychain (DPAPI on Windows) when available. */
  apiKey?: { encrypted: boolean; value: string }
}

const file = (): string => join(app.getPath('userData'), 'settings.json')

let data: StoredData | null = null

function load(): StoredData {
  if (data) return data
  try {
    if (existsSync(file())) {
      const raw = JSON.parse(readFileSync(file(), 'utf8'))
      data = { settings: mergeSettings(raw.settings), apiKey: raw.apiKey }
      return data
    }
  } catch (err) {
    console.error('Could not read settings, starting fresh:', err)
  }
  data = { settings: mergeSettings({}) }
  return data
}

function persist(): void {
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  // Write to a temp file first so a crash mid-write never corrupts the settings.
  const tmp = file() + '.tmp'
  writeFileSync(tmp, JSON.stringify(load(), null, 2), 'utf8')
  renameSync(tmp, file())
}

export function getSettings(): Settings {
  return load().settings
}

export function saveSettings(next: Settings): Settings {
  load().settings = mergeSettings(next)
  persist()
  return load().settings
}

export function getApiKey(): string {
  const stored = load().apiKey
  if (stored?.value) {
    try {
      return stored.encrypted
        ? safeStorage.decryptString(Buffer.from(stored.value, 'base64'))
        : stored.value
    } catch (err) {
      console.error('Could not decrypt API key:', err)
    }
  }
  return process.env.GROQ_API_KEY?.trim() ?? ''
}

export function setApiKey(key: string): void {
  const value = key.trim()
  const d = load()
  if (!value) {
    delete d.apiKey
  } else if (safeStorage.isEncryptionAvailable()) {
    d.apiKey = { encrypted: true, value: safeStorage.encryptString(value).toString('base64') }
  } else {
    d.apiKey = { encrypted: false, value }
  }
  persist()
}

export function getPublicState(): PublicState {
  const key = getApiKey()
  return {
    settings: getSettings(),
    hasApiKey: key.length > 0,
    apiKeyHint: key ? `${key.slice(0, 4)}…${key.slice(-4)}` : '',
    keyFromEnv: !load().apiKey?.value && !!process.env.GROQ_API_KEY
  }
}
