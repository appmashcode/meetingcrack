import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { mergeSettings } from '@shared/defaults'
import type {
  BackupProviderId,
  LimitBucket,
  ModelUsage,
  PublicAccount,
  PublicProvider,
  PublicState,
  Settings
} from '@shared/types'
import { getAiStatus } from './aiStatus'
import { getLocalLlmStatus } from './localLlm'
import { getLocalSttStatus } from './whisper'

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

/** A backup AI provider used when every Groq account is busy. */
interface StoredProvider {
  key: SecretValue
  /** Cloudflare only: the account the Workers AI token belongs to. */
  accountId?: string
}

interface StoredData {
  settings: Settings
  accounts: StoredAccount[]
  activeId?: string
  /** Latest Groq limits per account id, then per model. Not secret. */
  usage: Record<string, Record<string, ModelUsage>>
  providers: Partial<Record<BackupProviderId, StoredProvider>>
}

const file = (): string => join(app.getPath('userData'), 'settings.json')

let data: StoredData | null = null

// Keys are locked with the OS (DPAPI on Windows) through Electron's async safeStorage. They are
// opened once when the app starts (unlockSecrets) and then read from memory, so nothing that needs
// a key ever waits for it.
const opened = new Map<string, string>()
let canEncrypt = false

/** Locks a key for saving; remembers it open, so it can be used at once. */
async function encrypt(value: string): Promise<SecretValue> {
  if (!canEncrypt) return { encrypted: false, value }
  const locked = (await safeStorage.encryptStringAsync(value)).toString('base64')
  opened.set(locked, value)
  return { encrypted: true, value: locked }
}

/** The open key: from memory, filled by unlockSecrets and encrypt. */
function decrypt(secret: SecretValue | undefined): string {
  if (!secret?.value) return ''
  return secret.encrypted ? (opened.get(secret.value) ?? '') : secret.value
}

/**
 * Opens every saved key once, when the app is ready and before anything uses one. A key the OS asks
 * to lock again (its own key changed), or one saved while locking was not available, is locked
 * again and saved.
 */
export async function unlockSecrets(): Promise<void> {
  canEncrypt = await safeStorage.isAsyncEncryptionAvailable().catch(() => false)
  const d = load()
  const secrets = [...d.accounts.map((a) => a.key), ...Object.values(d.providers).map((p) => p?.key)].filter(
    (s): s is SecretValue => !!s?.value
  )
  let changed = false
  await Promise.all(
    secrets.map(async (s) => {
      try {
        let value = s.value
        let lockAgain = !s.encrypted
        if (s.encrypted) {
          const res = await safeStorage.decryptStringAsync(Buffer.from(s.value, 'base64'))
          // A key locked on another PC or Windows account opens as nothing: say so instead of failing quietly.
          if (!res.result) throw new Error('it opened empty (saved on another PC or Windows account?)')
          opened.set(s.value, res.result)
          value = res.result
          lockAgain = res.shouldReEncrypt
        }
        if (lockAgain && canEncrypt) {
          Object.assign(s, await encrypt(value))
          changed = true
        }
      } catch (err) {
        console.error('Could not decrypt API key:', err instanceof Error ? err.message : err)
      }
    })
  )
  if (changed) persist()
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
      data = {
        settings: mergeSettings(raw.settings),
        accounts,
        activeId: raw.activeId ?? accounts[0]?.id,
        usage: raw.usage && typeof raw.usage === 'object' ? raw.usage : {},
        providers: raw.providers && typeof raw.providers === 'object' ? raw.providers : {}
      }
      return data
    }
  } catch (err) {
    console.error('Could not read settings, starting fresh:', err)
  }
  data = { settings: mergeSettings({}), accounts: [], usage: {}, providers: {} }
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
export async function addAccount(label: string, key: string): Promise<boolean> {
  const value = key.trim()
  if (!value) return false
  const d = load()
  const name = label.trim() || `Account ${d.accounts.length + 1}`
  const existing = d.accounts.find((a) => decrypt(a.key) === value)
  if (existing) {
    existing.label = name
    delete existing.invalid
  } else {
    const account = { id: randomUUID(), label: name, key: await encrypt(value) }
    d.accounts.push(account)
    if (!activeAccount() || d.accounts.length === 1) d.activeId = account.id
  }
  persist()
  return true
}

export function removeAccount(id: string): void {
  const d = load()
  d.accounts = d.accounts.filter((a) => a.id !== id)
  delete d.usage[id]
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

let usageSaveTimer: ReturnType<typeof setTimeout> | null = null

/** Saves the limits Groq just reported for a model. Returns false for an unknown key. */
export function recordUsage(key: string, model: string, info: { requests?: LimitBucket; tokens?: LimitBucket }): boolean {
  const d = load()
  const account = d.accounts.find((a) => decrypt(a.key) === key)
  if (!account) return false
  const byModel = (d.usage[account.id] ??= {})
  byModel[model] = { ...byModel[model], ...stripUndefined(info), model, at: Date.now() }
  // Limits change on every request: write them to disk at most every few seconds.
  if (!usageSaveTimer) {
    usageSaveTimer = setTimeout(() => {
      usageSaveTimer = null
      persist()
    }, 3000)
  }
  return true
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>
}

/** True while at least one Groq account is neither rejected nor rate-limited. */
export function groqAvailable(): boolean {
  return load().accounts.some((a) => !a.invalid && !isLimited(a) && decrypt(a.key))
}

export interface ProviderCreds {
  key: string
  accountId?: string
}

/** Decrypted credentials of a backup provider, or null when it is not set up. */
export function getProvider(id: BackupProviderId): ProviderCreds | null {
  const p = load().providers[id]
  const key = decrypt(p?.key)
  if (!key || (id === 'cloudflare' && !p?.accountId)) return null
  return { key, accountId: p?.accountId }
}

export async function setProvider(id: BackupProviderId, creds: ProviderCreds | null): Promise<void> {
  const d = load()
  if (creds?.key.trim()) {
    d.providers[id] = { key: await encrypt(creds.key.trim()), accountId: creds.accountId?.trim() || undefined }
  } else {
    delete d.providers[id]
  }
  persist()
}

/** Decrypted keys of the accounts Groq has not rejected, for checking their limits. */
export function usableAccountKeys(): string[] {
  return load()
    .accounts.filter((a) => !a.invalid)
    .map((a) => decrypt(a.key))
    .filter(Boolean)
}

/** Imports GROQ_API_KEY and GROQ_API_KEY_<NAME> environment variables as accounts. */
export async function importEnvAccounts(): Promise<void> {
  const d = load()
  const known = new Set(d.accounts.map((a) => decrypt(a.key)))
  for (const [name, raw] of Object.entries(process.env)) {
    const match = /^GROQ_API_KEY(?:_(.+))?$/.exec(name)
    const value = raw?.trim()
    if (!match || !value || known.has(value)) continue
    const label = match[1] ? match[1].charAt(0) + match[1].slice(1).toLowerCase() : 'Default'
    await addAccount(label, value)
    known.add(value)
  }
}

/**
 * Imports backup providers from GEMINI_API_KEY[_<NAME>] and the matching pair
 * CLOUDFLARE_ACCOUNT_ID[_<NAME>] + CLOUDFLARE_API_TOKEN[_<NAME>]. Never overwrites a key set in the app.
 */
export async function importEnvProviders(): Promise<void> {
  const env = process.env
  const byPrefix = (prefix: string): [string, string][] =>
    Object.entries(env)
      .filter(([k, v]) => (k === prefix || k.startsWith(prefix + '_')) && v?.trim())
      .map(([k, v]) => [k.slice(prefix.length), v!.trim()] as [string, string])
      .sort(([a], [b]) => a.localeCompare(b))
  if (!load().providers.gemini) {
    const gemini = byPrefix('GEMINI_API_KEY')[0]
    if (gemini) await setProvider('gemini', { key: gemini[1] })
  }
  if (!load().providers.cloudflare) {
    for (const [suffix, token] of byPrefix('CLOUDFLARE_API_TOKEN')) {
      const accountId = env[`CLOUDFLARE_ACCOUNT_ID${suffix}`]?.trim()
      if (accountId) {
        await setProvider('cloudflare', { key: token, accountId })
        break
      }
    }
  }
}

const hintOf = (k: string): string => (k ? `${k.slice(0, 4)}…${k.slice(-4)}` : '')

function publicProviders(): PublicProvider[] {
  return (['cloudflare', 'gemini'] as BackupProviderId[]).map((id) => {
    const p = getProvider(id)
    return { id, configured: !!p, hint: p ? hintOf(p.key) : '', accountHint: p?.accountId ? hintOf(p.accountId) : '' }
  })
}

/** When the first rate-limited Groq account comes back, if every usable one is limited. */
function groqBusyUntil(): number | undefined {
  if (groqAvailable()) return undefined
  const ends = load()
    .accounts.filter((a) => !a.invalid && isLimited(a))
    .map((a) => a.limitedUntil!)
  return ends.length ? Math.min(...ends) : undefined
}

export function getPublicState(): PublicState {
  const active = activeAccount()
  const key = getApiKey()
  const accounts: PublicAccount[] = load().accounts.map((a) => {
    const k = decrypt(a.key)
    return {
      id: a.id,
      label: a.label,
      hint: hintOf(k),
      active: a.id === active?.id,
      limitedUntil: isLimited(a) ? a.limitedUntil : undefined,
      invalid: !!a.invalid,
      usage: Object.values(load().usage[a.id] ?? {})
    }
  })
  return {
    settings: getSettings(),
    hasApiKey: key.length > 0,
    apiKeyHint: hintOf(key),
    accounts,
    providers: publicProviders(),
    localStt: getLocalSttStatus(),
    localLlm: getLocalLlmStatus(),
    ai: getAiStatus(),
    groqBusyUntil: groqBusyUntil()
  }
}
