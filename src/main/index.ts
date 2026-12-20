import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  screen,
  session,
  shell,
  type Rectangle
} from 'electron'
import { existsSync, readFileSync } from 'fs'
import { release } from 'os'
import { join } from 'path'
import type { AnswerRequest, BackupProviderId, HotkeyAction, OverlayPosition, Settings } from '@shared/types'
import * as ai from './ai'
import { importTextFile } from './files'
import { probeLimits, setLimitHandler, setRateHandler, testKey } from './groq'
import {
  addAccount,
  getApiKey,
  getPublicState,
  getSettings,
  importEnvAccounts,
  importEnvProviders,
  onKeyFailed,
  recordUsage,
  removeAccount,
  saveSettings,
  setActiveAccount,
  setProvider,
  usableAccountKeys
} from './store'
import { onAiStatus } from './aiStatus'
import { installLocalLlm, onLocalLlmStatus, refreshLocalLlm, startLocalLlm, stopLocalLlm } from './localLlm'
import { installLocalStt, onLocalSttStatus, startLocalStt, stopLocalStt } from './whisper'

let win: BrowserWindow | null = null
let setupBounds: Rectangle | null = null
let isLive = false
let warmTimer: ReturnType<typeof setInterval> | null = null
/** Answer streams that can still be cancelled, by stream id. */
const answerStreams = new Map<string, AbortController>()

/**
 * In development, reads GROQ_API_KEY / GROQ_API_KEY_<NAME> lines from .env.local in the
 * project folder (gitignored) so they are imported as accounts.
 */
function loadDevEnv(): void {
  if (app.isPackaged) return
  const path = join(app.getAppPath(), '.env.local')
  if (!existsSync(path)) return
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
    if (m && !line.trim().startsWith('#') && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
    }
  }
}

/** Windows 11 22H2+ can draw the translucent acrylic material behind the window. */
const SUPPORTS_MATERIAL = process.platform === 'win32' && Number(release().split('.')[2] ?? 0) >= 22621

const SETUP_SIZE = { width: 1120, height: 760 }

function applyWindowSettings(s: Settings): void {
  if (!win) return
  win.setContentProtection(s.hideFromScreenShare)
  win.setOpacity(isLive ? Math.min(1, Math.max(0.5, s.overlayOpacity)) : 1)
}

function overlayBounds(position: OverlayPosition): Rectangle {
  const display = win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay()
  const area = display.workArea
  if (position === 'top-center') {
    // Wide and short, right under the webcam so reading looks like eye contact.
    const width = Math.min(820, area.width - 40)
    const height = Math.min(430, area.height - 40)
    return { x: Math.round(area.x + (area.width - width) / 2), y: area.y + 8, width, height }
  }
  const width = Math.min(460, area.width - 40)
  const height = Math.min(820, area.height - 40)
  return { x: area.x + area.width - width - 16, y: area.y + 16, width, height }
}

/** Sends the latest state to the window; a non-empty message is also shown as a toast. */
function pushState(message = ''): void {
  win?.webContents.send('accounts-changed', { state: getPublicState(), message })
}

/** The local AI holds ~3 GB of the graphics card: keep it loaded only while it can be needed. */
function syncLocalLlm(): void {
  if (isLive && getSettings().backups.local) void startLocalLlm()
  else stopLocalLlm()
}

function setLive(live: boolean): void {
  if (!win) return
  isLive = live
  const s = getSettings()
  if (win.isMaximized()) win.unmaximize()
  if (warmTimer) clearInterval(warmTimer)
  warmTimer = null
  if (live) {
    // Keep the connection to Groq open during the meeting so answers never wait for a handshake.
    ai.warmup()
    warmTimer = setInterval(() => ai.warmup(), 45_000)
    registerHotkeys()
    setupBounds = win.getBounds()
    win.setMinimumSize(360, 300)
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setVisibleOnAllWorkspaces(true)
    win.setBounds(overlayBounds(s.overlayPosition), true)
  } else {
    globalShortcut.unregisterAll()
    win.setAlwaysOnTop(false)
    win.setVisibleOnAllWorkspaces(false)
    win.setMinimumSize(860, 600)
    if (setupBounds) win.setBounds(setupBounds, true)
  }
  applyWindowSettings(s)
  syncLocalLlm()
}

function createWindow(): void {
  win = new BrowserWindow({
    ...SETUP_SIZE,
    minWidth: 860,
    minHeight: 600,
    show: false,
    frame: false,
    // Transparent background so the acrylic material shows through the page.
    backgroundColor: SUPPORTS_MATERIAL ? '#00000000' : '#f3f3f3',
    ...(SUPPORTS_MATERIAL ? { backgroundMaterial: 'acrylic' as const } : {}),
    title: 'Break Language Barrier',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.on('ready-to-show', () => {
    applyWindowSettings(getSettings())
    win?.show()
  })
  const sendMaximized = (): void => {
    win?.webContents.send('window-maximized', win.isMaximized())
  }
  win.on('maximize', sendMaximized)
  win.on('unmaximize', sendMaximized)
  win.on('closed', () => {
    win = null
  })

  // Links (e.g. to the Groq console) open in the real browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('http://localhost') && !url.startsWith('file://')) event.preventDefault()
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function setupMediaPermissions(): void {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'media' || permission === 'clipboard-sanitized-write')
  })
  // getDisplayMedia() in the renderer gets the whole system's audio (loopback) without a picker.
  ses.setDisplayMediaRequestHandler(
    (_request, callback) => {
      desktopCapturer
        .getSources({ types: ['screen'] })
        .then((sources) => {
          if (!sources[0]) return callback({})
          callback({ video: sources[0], audio: 'loopback' })
        })
        .catch((err) => {
          console.error('desktopCapturer failed:', err)
          callback({})
        })
    },
    { useSystemPicker: false }
  )
}

const HOTKEYS: Record<string, HotkeyAction | 'toggle-window'> = {
  'CommandOrControl+Shift+Space': 'answer',
  'CommandOrControl+Shift+E': 'explain',
  'CommandOrControl+Shift+S': 'simplify',
  'CommandOrControl+Shift+L': 'toggle-listening',
  'CommandOrControl+Shift+H': 'toggle-window'
}

/** Hotkeys are global, so they are only held during a live session to avoid stealing them from other apps. */
function registerHotkeys(): void {
  globalShortcut.unregisterAll()
  for (const [accelerator, action] of Object.entries(HOTKEYS)) {
    const ok = globalShortcut.register(accelerator, () => {
      if (!win) return
      if (action === 'toggle-window') {
        if (win.isVisible()) win.hide()
        else win.showInactive()
        return
      }
      win.webContents.send('hotkey', action)
    })
    if (!ok) console.warn(`Hotkey ${accelerator} is used by another app`)
  }
}

function registerIpc(): void {
  ipcMain.handle('state:get', () => getPublicState())
  ipcMain.handle('settings:save', (_e, next: Settings) => {
    const saved = saveSettings(next)
    applyWindowSettings(saved)
    if (saved.localStt) void startLocalStt()
    else stopLocalStt()
    syncLocalLlm()
    return getPublicState()
  })
  ipcMain.handle('account:add', (_e, label: string, key: string) => {
    addAccount(String(label ?? ''), String(key ?? ''))
    return getPublicState()
  })
  ipcMain.handle('account:remove', (_e, id: string) => {
    removeAccount(String(id))
    return getPublicState()
  })
  ipcMain.handle('account:activate', (_e, id: string) => {
    setActiveAccount(String(id))
    return getPublicState()
  })
  ipcMain.handle('usage:refresh', async () => {
    const s = getSettings()
    const models = [...new Set([s.sttModel, s.fastModel, s.smartModel])]
    const errors: string[] = []
    await Promise.all(
      usableAccountKeys().flatMap((key) =>
        models.map((model) =>
          probeLimits(key, model).catch((err) => {
            errors.push(err instanceof Error ? err.message : String(err))
          })
        )
      )
    )
    return { state: getPublicState(), error: errors[0] ?? null }
  })
  ipcMain.handle('key:test', async (_e, key?: string) => {
    try {
      await testKey(key?.trim() || getApiKey())
      return { ok: true, data: null }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
  ipcMain.handle('provider:set', (_e, id: BackupProviderId, key: string, accountId?: string) => {
    if (id !== 'gemini' && id !== 'cloudflare') return getPublicState()
    setProvider(id, key ? { key: String(key), accountId: accountId ? String(accountId) : undefined } : null)
    return getPublicState()
  })
  ipcMain.handle('provider:test', (_e, id: BackupProviderId | 'local') => ai.testBackup(id))
  ipcMain.handle('llm:install', () => {
    void installLocalLlm()
  })
  ipcMain.handle('stt:install', () => {
    void installLocalStt()
  })
  ipcMain.handle('file:import', () => importTextFile(win))

  ipcMain.handle('ai:transcribe', (_e, req) => ai.transcribe(req))
  ipcMain.handle('ai:analyze', (_e, req) => ai.analyze(req))
  ipcMain.handle('ai:answer', async (e, req: AnswerRequest) => {
    const ctrl = new AbortController()
    answerStreams.set(req.streamId, ctrl)
    try {
      return await ai.answer(
        req,
        (text) => {
          if (!e.sender.isDestroyed()) e.sender.send('answer-delta', { streamId: req.streamId, text })
        },
        ctrl.signal
      )
    } finally {
      answerStreams.delete(req.streamId)
    }
  })
  ipcMain.handle('ai:cancel', (_e, streamId: string) => answerStreams.get(String(streamId))?.abort())
  ipcMain.handle('ai:extras', (_e, req) => ai.answerExtras(req))
  ipcMain.handle('ai:warmup', () => ai.warmup())
  ipcMain.handle('ai:explain', (_e, req) => ai.explain(req))
  ipcMain.handle('ai:compose', (_e, req) => ai.compose(req))
  ipcMain.handle('ai:summary', (_e, req) => ai.summarize(req))

  ipcMain.handle('clipboard:write', (_e, text: string) => clipboard.writeText(String(text ?? '')))
  ipcMain.handle('window:live', (_e, live: boolean) => setLive(!!live))
  ipcMain.handle('window:minimize', () => win?.minimize())
  ipcMain.handle('window:toggle-maximize', () => {
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  ipcMain.handle('window:info', () => ({ material: SUPPORTS_MATERIAL, maximized: !!win?.isMaximized() }))
  ipcMain.handle('window:close', () => win?.close())
  ipcMain.handle('open:external', (_e, url: string) => {
    if (typeof url === 'string' && url.startsWith('https://')) shell.openExternal(url)
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.breaklanguagebarrier.copilot')
    loadDevEnv()
    importEnvAccounts()
    importEnvProviders()
    // Speech-to-text on this computer: load the model now so the first line is fast.
    onLocalSttStatus(() => pushState())
    if (getSettings().localStt) void startLocalStt()
    // The local AI (last backup) is only loaded during a live session.
    onLocalLlmStatus(() => pushState())
    refreshLocalLlm()
    // Tell the UI which engine is working now, with a short message when answers change provider.
    onAiStatus((message) => pushState(message))
    // When one Groq account hits its limit, move to the next and tell the UI.
    setLimitHandler((key, waitMs, status) => {
      const next = onKeyFailed(key, waitMs, status)
      // Without another account the request just waits and retries; the error, if any, says so.
      win?.webContents.send('accounts-changed', { state: getPublicState(), message: next?.message ?? '' })
      return next?.key ?? null
    })
    // Every Groq response carries the remaining limits: keep them and show them live.
    let usageTimer: ReturnType<typeof setTimeout> | null = null
    setRateHandler((key, model, info) => {
      if (!recordUsage(key, model, info) || usageTimer) return
      usageTimer = setTimeout(() => {
        usageTimer = null
        win?.webContents.send('usage-changed', getPublicState().accounts)
      }, 300)
    })
    setupMediaPermissions()
    registerIpc()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    stopLocalStt()
    stopLocalLlm()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
