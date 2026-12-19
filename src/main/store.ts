import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { mergeSettings } from '@shared/defaults'
import type { PublicAccount, PublicState, Settings } from '@shared/types'

interface SecretValue {
  encrypted: boolean
  value: string
}

interface StoredAccount {
  id: string
  label: string
  /** API key, encrypted with the OS keychain (DPAPI on Windows) when available. */
  key: SecretValue
  /** Epoch ms until which Groq said this account is rate-limited. */
  limitedUntil?: number
  /** Groq rejected the key (401): never switch to it automatically. */
  invalid?: boolean
}

interface StoredData {
  settings: Settings
  accounts: StoredAccount[]
  activeId?: string
}

const file = (): string => join(app.getPath('userData'), 'settings.json')

let data: StoredData | null = null

function encrypt(value: string): SecretValue {
  return safeStorage.isEncryptionAvailable()
    ? { encrypted: true, value: safeStorage.encryptString(value).toString('base64') }
    : { encrypted: false, value }
}

function decrypt(secret: SecretValue | undefined): string {
  if (!secret?.value) return ''
  try {
    return secret.encrypted ? safeStorage.decryptString(Buffer.from(secret.value, 'base64')) : secret.value
  } catch (err) {
    console.error('Could not decrypt API key:', err)
    return ''
  }
}

function load(): StoredData {
  if (data) return data
  try {
    if (existsSync(file())) {
      const raw = JSON.parse(readFileSync(file(), 'utf8'))
      const accounts: StoredAccount[] = Array.isArray(raw.accounts) ? raw.accounts : []
      // Older versions kept a single key: turn it into the first account.
      if (raw.apiKey?.value && accounts.length === 0) {
        accounts.push({ id: randomUUID(), label: 'Default', key: raw.apiKey })
      }
      data = { settings: mergeSettings(raw.settings), accounts, activeId: raw.activeId ?? accounts[0]?.id }
      return data
    }
  } catch (err) {
    console.error('Could not read settings, starting fresh:', err)
  }
  data = { settings: mergeSettings({}), accounts: [] }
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

const isLimited = (a: StoredAccount): boolean => !!a.limitedUntil && a.limitedUntil > Date.now()

function activeAccount(): StoredAccount | undefined {
  const d = load()
  return d.accounts.find((a) => a.id === d.activeId) ?? d.accounts[0]
}

export function getApiKey(): string {
  return decrypt(activeAccount()?.key)
}

/** Adds an account, or renames the one that already holds this key. Returns false for a blank key. */
export function addAccount(label: string, key: string): boolean {
  const value = key.trim()
  if (!value) return false
  const d = load()
  const name = label.trim() || `Account ${d.accounts.length + 1}`
  const existing = d.accounts.find((a) => decrypt(a.key) === value)
  if (existing) {
    existing.label = name
    delete existing.invalid
  } else {
    const account = { id: randomUUID(), label: name, key: encrypt(value) }
    d.accounts.push(account)
    if (!activeAccount() || d.accounts.length === 1) d.activeId = account.id
  }
  persist()
  return true
}

export function removeAccount(id: string): void {
  const d = load()
  d.accounts = d.accounts.filter((a) => a.id !== id)
  if (d.activeId === id) {
    d.activeId = (d.accounts.find((a) => !a.invalid && !isLimited(a)) ?? d.accounts.find((a) => !a.invalid) ?? d.accounts[0])?.id
  }
  persist()
}

export function setActiveAccount(id: string): void {
  const d = load()
  const account = d.accounts.find((a) => a.id === id)
  if (!account) return
  d.activeId = id
  // The user chose it: give it another try.
  delete account.limitedUntil
  delete account.invalid
  persist()
}

/**
 * Called when Groq rejects a key: rate-limited (429) or invalid (401). Marks the account and
 * moves to the next usable one. Returns the new key and a message, or null when none is left.
 */
export function onKeyFailed(key: string, waitMs: number, status: number): { key: string; message: string } | null {
  const d = load()
  const failed = d.accounts.find((a) => decrypt(a.key) === key)
  if (!failed) return null
  if (status === 401) failed.invalid = true
  else failed.limitedUntil = Date.now() + Math.max(waitMs, 20_000)

  const start = d.accounts.indexOf(failed)
  const others = [...d.accounts.slice(start + 1), ...d.accounts.slice(0, start)].filter((a) => !a.invalid)
  const next = others.find((a) => !isLimited(a))
  if (next) {
    d.activeId = next.id
  } else if (failed.invalid) {
    // Never stay on a rejected key: fall back to the valid account whose limit ends first.
    const soonest = others.sort((a, b) => (a.limitedUntil ?? 0) - (b.limitedUntil ?? 0))[0]
    if (soonest) d.activeId = soonest.id
  }
  persist()
  if (!next) return null
  const why = status === 401 ? 'has an invalid key' : 'hit its Groq limit'
  return { key: decrypt(next.key), message: `"${failed.label}" ${why}. Switched to "${next.label}".` }
}

/** Imports GROQ_API_KEY and GROQ_API_KEY_<NAME> environment variables as accounts. */
export function importEnvAccounts(): void {
  const d = load()
  const known = new Set(d.accounts.map((a) => decrypt(a.key)))
  for (const [name, raw] of Object.entries(process.env)) {
    const match = /^GROQ_API_KEY(?:_(.+))?$/.exec(name)
    const value = raw?.trim()
    if (!match || !value || known.has(value)) continue
    const label = match[1] ? match[1].charAt(0) + match[1].slice(1).toLowerCase() : 'Default'
    addAccount(label, value)
    known.add(value)
  }
}

export function getPublicState(): PublicState {
  const active = activeAccount()
  const key = getApiKey()
  const accounts: PublicAccount[] = load().accounts.map((a) => {
    const k = decrypt(a.key)
    return {
      id: a.id,
      label: a.label,
      hint: k ? `${k.slice(0, 4)}…${k.slice(-4)}` : '',
      active: a.id === active?.id,
      limitedUntil: isLimited(a) ? a.limitedUntil : undefined,
      invalid: !!a.invalid
    }
  })
  return {
    settings: getSettings(),
    hasApiKey: key.length > 0,
    apiKeyHint: key ? `${key.slice(0, 4)}…${key.slice(-4)}` : '',
    accounts
  }
}
