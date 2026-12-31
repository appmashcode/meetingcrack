import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  session,
  shell,
  Tray,
  type Rectangle
} from 'electron'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { release } from 'os'
import { dirname, join, resolve } from 'path'
import { MIN_OPACITY } from '@shared/defaults'
import type { AnswerRequest, BackupProviderId, HotkeyAction, OverlayPosition, Settings } from '@shared/types'
import * as ai from './ai'
import { importTextFile } from './files'
import { readScreenshotText } from './vision'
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
  unlockSecrets,
  usableAccountKeys
} from './store'
import { onAiStatus } from './aiStatus'
import { getLocalLlmStatus, installLocalLlm, onLocalLlmStatus, refreshLocalLlm, startLocalLlm, stopLocalLlm } from './localLlm'
import { getLocalSttStatus, installLocalStt, onLocalSttStatus, refreshLocalStt, startLocalStt, stopLocalStt } from './whisper'
import { pauseDownloads, setModelsDir } from './localTools'
import { systemInfo } from './system'
import { deleteAllMeetings, deleteMeeting, getMeeting, listMeetings, purgeOldMeetings, saveMeeting, searchMeetings, setMeetingCompany } from './history'

export const APP_NAME = 'BridgeTalk'
const APP_ID = 'com.bridgetalk.app'
/** The id Windows knew the app by before it was called BridgeTalk (start-up entry, taskbar). */
const OLD_APP_ID = 'com.breaklanguagebarrier.copilot'

/**
 * Settings live in %APPDATA%\BridgeTalk. The first time, the ones saved under the app's old name are
 * copied over (with Local State, which holds the key that unlocks the saved API keys), so nothing is lost.
 * The old folder stays as it was, as a backup.
 */
function useAppFolder(): void {
  if (app.commandLine.hasSwitch('user-data-dir')) return
  const appData = app.getPath('appData')
  const dir = join(appData, APP_NAME)
  app.setPath('userData', dir)
  if (existsSync(join(dir, 'settings.json'))) return
  for (const old of ['break-language-barrier', 'Break Language Barrier']) {
    const from = join(appData, old)
    if (!existsSync(join(from, 'settings.json'))) continue
    mkdirSync(dir, { recursive: true })
    for (const f of ['settings.json', 'Local State', 'overlay.json']) {
      if (existsSync(join(from, f))) copyFileSync(join(from, f), join(dir, f))
    }
    return
  }
}
app.setName(APP_NAME)
useAppFolder()

let win: BrowserWindow | null = null
let tray: Tray | null = null
/** Set when the user really quits (tray menu), so closing the window no longer just hides it. */
let quitting = false
let toldAboutTray = false
/** Windows started the app at sign-in: stay in the tray until the user opens it. */
const startHidden = process.argv.includes('--hidden')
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

const ICON_PATH = join(app.getAppPath(), 'resources', 'icon.ico')

/** Brings the window back from the tray or from behind other windows. */
function showWindow(): void {
  if (!win) return createWindow(true)
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function quitApp(): void {
  quitting = true
  app.quit()
}

/** The icon next to the clock: click opens the app, right-click has the menu. */
function createTray(): void {
  tray = new Tray(nativeImage.createFromPath(ICON_PATH))
  tray.setToolTip(APP_NAME)
  tray.on('click', showWindow)
  updateTrayMenu()
}

function updateTrayMenu(): void {
  if (!tray) return
  const s = getSettings()
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Open ${APP_NAME}`, click: showWindow },
      { type: 'separator' },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: s.startWithWindows,
        click: (item) => {
          saveSettings({ ...getSettings(), startWithWindows: item.checked })
          applyStartup()
          pushState()
        }
      },
      { type: 'separator' },
      { label: 'Quit', click: quitApp }
    ])
  )
}

/**
 * Registers (or removes) the app in Windows' startup list. It starts with --hidden so it only
 * appears in the tray. During development the project's Electron is registered with the project folder.
 */
function applyStartup(): void {
  if (process.platform !== 'win32') return
  const openAtLogin = getSettings().startWithWindows
  // The start-up entry under the old name would open the app a second time: take it away.
  app.setLoginItemSettings({ openAtLogin: false, name: OLD_APP_ID })
  app.setLoginItemSettings(
    app.isPackaged
      ? { openAtLogin, args: ['--hidden'] }
      : { openAtLogin, path: process.execPath, args: [app.getAppPath(), '--hidden'] }
  )
  updateTrayMenu()
}

function applyWindowSettings(s: Settings): void {
  if (!win) return
  win.setContentProtection(s.hideFromScreenShare)
  win.setOpacity(isLive ? Math.min(1, Math.max(MIN_OPACITY, s.overlayOpacity)) : 1)
}

/** Where the user last put the meeting window, per position (kept apart from settings). */
const overlayFile = (): string => join(app.getPath('userData'), 'overlay.json')
let rectsCache: Partial<Record<OverlayPosition, Rectangle>> | null = null
function savedRects(): Partial<Record<OverlayPosition, Rectangle>> {
  if (!rectsCache) {
    try {
      rectsCache = JSON.parse(readFileSync(overlayFile(), 'utf8'))
    } catch {
      rectsCache = {}
    }
  }
  return rectsCache ?? {}
}
function saveRects(next: Partial<Record<OverlayPosition, Rectangle>>): void {
  rectsCache = next
  try {
    writeFileSync(overlayFile(), JSON.stringify(next))
  } catch (err) {
    console.warn('[overlay] could not save its place:', err)
  }
}
/** Ignore move/resize events caused by placing the window ourselves. */
let placingUntil = 0

/** A saved place is only used while it still fits on a screen (screens change). */
function fitsOnScreen(r: Rectangle): boolean {
  const area = screen.getDisplayMatching(r).workArea
  return (
    r.width >= 300 &&
    r.height >= 160 &&
    r.width <= area.width + 16 &&
    r.height <= area.height + 16 &&
    r.x >= area.x - 16 &&
    r.y >= area.y - 16 &&
    r.x + r.width <= area.x + area.width + 16 &&
    r.y + r.height <= area.y + area.height + 16
  )
}

function overlayBounds(position: OverlayPosition): Rectangle {
  const saved = savedRects()[position]
  if (saved && fitsOnScreen(saved)) return saved
  const display = win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay()
  const area = display.workArea
  // A wide, short bar at the top: the rest of the screen stays free for other work.
  const width = Math.min(1480, Math.round(area.width * 0.72))
  const height = Math.min(340, Math.max(240, Math.round(area.height * 0.33)))
  return { x: Math.round(area.x + (area.width - width) / 2), y: area.y + 8, width, height }
}

/**
 * Pinned: during a meeting the window cannot be dragged, resized or maximized, so it stays
 * exactly where the user put it. The setup screen always moves freely.
 */
/**
 * A pinned meeting window stays on top of everything, a full-screen browser or call too: another
 * window that makes itself top-most can cover it, so it takes the top back (without the focus)
 * when it loses the focus and every two seconds.
 */
let topTimer: ReturnType<typeof setInterval> | null = null
function keepOnTop(): void {
  if (!win || win.isDestroyed() || !isLive || !getSettings().overlayPinned) return
  if (!win.isVisible() || win.isMinimized()) return
  win.setAlwaysOnTop(true, 'screen-saver')
}

function applyPin(): void {
  if (!win) return
  const locked = isLive && getSettings().overlayPinned
  win.setMovable(!locked)
  win.setResizable(!locked)
  win.setMaximizable(!locked)
  if (topTimer) clearInterval(topTimer)
  topTimer = locked ? setInterval(keepOnTop, 2000) : null
  keepOnTop()
}

function placeOverlay(): void {
  if (!win) return
  placingUntil = Date.now() + 1000
  win.setBounds(overlayBounds(getSettings().overlayPosition))
}

/** The user moved or resized the meeting window: open it there next time. */
function rememberOverlay(): void {
  if (!win || !isLive || Date.now() < placingUntil || win.isMaximized() || win.isMinimized()) return
  saveRects({ ...savedRects(), [getSettings().overlayPosition]: win.getBounds() })
}

/** Sends the latest state to the window; a non-empty message is also shown as a toast. */
function pushState(message = ''): void {
  win?.webContents.send('accounts-changed', { state: getPublicState(), message })
}

/**
 * For one-off jobs outside a meeting (e.g. writing skills): when the local AI is the only engine
 * switched on, load it just for this job and unload it again afterwards.
 */
let borrowers = 0
let lendTimer: ReturnType<typeof setTimeout> | null = null
/** How long the local AI stays loaded after a job outside a meeting, for the next one. */
const LEND_IDLE_MS = 60_000

/**
 * Outside a meeting, a job (prepared answers, a story, skills…) that only the local AI can do
 * loads it first. It stays loaded for a minute after the last job, so jobs that come in a row
 * (prepared answers are written five at a time) do not find it shutting down or wait for it again.
 */
async function withEngine<T>(job: () => Promise<T>): Promise<T> {
  const borrow = getSettings().backups.local && !ai.canAnswerOnline()
  if (borrow) {
    borrowers++
    if (lendTimer) clearTimeout(lendTimer)
    lendTimer = null
    pushState()
    await startLocalLlm()
  }
  try {
    return await job()
  } finally {
    if (borrow) {
      borrowers--
      if (!borrowers) {
        lendTimer = setTimeout(() => {
          lendTimer = null
          if (!borrowers) syncLocalLlm()
        }, LEND_IDLE_MS)
      }
    }
  }
}

let sttIdleTimer: ReturnType<typeof setTimeout> | null = null
const STT_IDLE_MS = 2 * 60_000

/**
 * Local Whisper holds RAM and ~1.5 GB of the graphics card. It loads when the window is open
 * (so Start listening is instant) or during a meeting, and is let go 2 minutes after the app
 * goes back to the tray, so a PC that starts the app with Windows is not slowed all day.
 */
function syncLocalStt(): void {
  if (sttIdleTimer) clearTimeout(sttIdleTimer)
  sttIdleTimer = null
  if (!getSettings().localStt) return stopLocalStt()
  if (isLive || win?.isVisible()) void startLocalStt()
  else sttIdleTimer = setTimeout(stopLocalStt, STT_IDLE_MS)
}

/** The local AI holds ~3 GB of the graphics card: keep it loaded only while it can be needed. */
function syncLocalLlm(): void {
  if (isLive && getSettings().backups.local) void startLocalLlm().then(() => (isLive ? ai.primeLocal() : undefined))
  // A job outside the meeting is still using it (or may come again in a moment): it stops after that.
  else if (!borrowers && !lendTimer) stopLocalLlm()
}

/**
 * Only the user minimizes the window: with its own minimize button. "Show desktop" (Win+D),
 * Win+M or another app minimizing it brings it straight back, without taking the focus.
 * Hiding it (close to tray, Ctrl+Shift+H) is not minimizing and still works.
 */
let minimizeAllowed = false
function minimizeWindow(): void {
  if (!win) return
  minimizeAllowed = true
  win.minimize()
}
function keepUnminimized(): void {
  if (minimizeAllowed) {
    minimizeAllowed = false
    return
  }
  // Right after Windows finishes minimizing; showInactive restores it without activating it.
  setTimeout(() => {
    if (win && !win.isDestroyed() && win.isMinimized()) win.showInactive()
  }, 0)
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
    placeOverlay()
  } else {
    globalShortcut.unregisterAll()
    win.setAlwaysOnTop(false)
    win.setVisibleOnAllWorkspaces(false)
    win.setMinimumSize(860, 600)
    if (setupBounds) win.setBounds(setupBounds, true)
  }
  applyWindowSettings(s)
  applyPin()
  syncLocalLlm()
  syncLocalStt()
}

function createWindow(show = !startHidden): void {
  win = new BrowserWindow({
    ...SETUP_SIZE,
    icon: ICON_PATH,
    minWidth: 860,
    minHeight: 600,
    show: false,
    frame: false,
    // Transparent background so the acrylic material shows through the page.
    backgroundColor: SUPPORTS_MATERIAL ? '#00000000' : '#f3f3f3',
    ...(SUPPORTS_MATERIAL ? { backgroundMaterial: 'acrylic' as const } : {}),
    title: APP_NAME,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.on('ready-to-show', () => {
    applyWindowSettings(getSettings())
    if (show) win?.show()
  })
  // With the tray on, closing only hides the window; the app keeps running next to the clock.
  win.on('close', (event) => {
    if (quitting || !tray || !getSettings().closeToTray) return
    event.preventDefault()
    win?.hide()
    if (!toldAboutTray) {
      toldAboutTray = true
      tray.displayBalloon({
        iconType: 'info',
        title: 'Still running',
        content: `${APP_NAME} is in the tray by the clock. Right-click its icon to quit.`
      })
    }
  })
  const sendMaximized = (): void => {
    win?.webContents.send('window-maximized', win.isMaximized())
  }
  // Remember the meeting window's place shortly after it stops moving (any way it was moved).
  let rememberTimer: ReturnType<typeof setTimeout> | null = null
  const rememberSoon = (): void => {
    if (!isLive || Date.now() < placingUntil) return
    if (rememberTimer) clearTimeout(rememberTimer)
    rememberTimer = setTimeout(rememberOverlay, 500)
  }
  win.on('move', rememberSoon)
  win.on('resize', rememberSoon)
  win.on('minimize', keepUnminimized)
  win.on('blur', () => setTimeout(keepOnTop, 50))
  win.on('restore', () => (minimizeAllowed = false))
  win.on('maximize', sendMaximized)
  win.on('unmaximize', sendMaximized)
  // Opening the window loads local Whisper; going back to the tray lets it go after a while.
  win.on('show', syncLocalStt)
  win.on('hide', syncLocalStt)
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

/** The image on the clipboard as PNG (a screenshot from Win+Shift+S), or null when there is none. */
async function clipboardImage(): Promise<Buffer | null> {
  try {
    for (const item of await clipboard.read()) {
      const type = item.types.includes('image/png') ? 'image/png' : item.types.find((t) => t.startsWith('image/'))
      if (!type) continue
      const data = Buffer.from(await ((await item.getType(type)) as Blob).arrayBuffer())
      if (!data.length) continue
      if (type === 'image/png') return data
      // Another image kind (a bitmap, a JPEG): turned into PNG, which the rest of the app reads.
      const image = nativeImage.createFromBuffer(data)
      if (!image.isEmpty()) return image.toPNG()
    }
  } catch (err) {
    console.warn('[clipboard] could not read an image:', err instanceof Error ? err.message : err)
  }
  return null
}

function setupMediaPermissions(): void {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    // Since Electron 45 the system sound (getDisplayMedia) asks for "display-capture", the mic for "media".
    callback(permission === 'media' || permission === 'display-capture' || permission === 'clipboard-sanitized-write')
  })
  // getDisplayMedia() in the renderer gets the whole system's audio (loopback) without a picker.
  ses.setDisplayMediaRequestHandler(
    (_request, callback) => {
      desktopCapturer
        // No thumbnails: only the screen's id is needed to reach its sound.
        .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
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

/**
 * A picture of the screen the window is on, without the window: it is kept out of screen captures
 * for that moment (as "Hide from screen share" does), so it stays on screen with no flash.
 */
async function captureScreen(): Promise<{ ok: true; data: { png: string } } | { ok: false; error: string }> {
  if (!win || win.isDestroyed()) return { ok: false, error: 'The window is not open.' }
  const display = screen.getDisplayMatching(win.getBounds())
  const hidden = getSettings().hideFromScreenShare
  try {
    if (!hidden) {
      win.setContentProtection(true)
      // Windows applies it with the next frame.
      await new Promise((r) => setTimeout(r, 100))
    }
    const f = display.scaleFactor || 1
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: Math.round(display.size.width * f), height: Math.round(display.size.height * f) }
    })
    const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0]
    if (!source || source.thumbnail.isEmpty()) return { ok: false, error: 'Could not take a screenshot. Try again.' }
    return { ok: true, data: { png: source.thumbnail.toPNG().toString('base64') } }
  } catch (err) {
    console.error('screen capture failed:', err)
    return { ok: false, error: 'Could not take a screenshot. Try again.' }
  } finally {
    if (!hidden && win && !win.isDestroyed()) win.setContentProtection(false)
  }
}

const HOTKEYS: Record<string, HotkeyAction | 'toggle-window'> = {
  'CommandOrControl+Shift+Space': 'answer',
  'CommandOrControl+Shift+E': 'explain',
  'CommandOrControl+Shift+S': 'simplify',
  'CommandOrControl+Shift+L': 'toggle-listening',
  'CommandOrControl+Shift+H': 'toggle-window',
  // Answer whatever was copied (a question or a screenshot), even from another app.
  'CommandOrControl+Shift+V': 'paste'
}

// ---------- meeting notes ----------

const notesDir = (): string => join(app.getPath('downloads'), 'Meetings')
const isInNotes = (path: string): boolean => dirname(resolve(path)) === resolve(notesDir())

/** A free file name in the Meetings folder: "name.pdf", or "name (2).pdf" when taken. */
function freeNotesPath(name: string): string {
  // Characters Windows does not allow in a file name are dropped.
  const base = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim() || 'Meeting'
  let path = join(notesDir(), `${base}.pdf`)
  for (let n = 2; existsSync(path); n++) path = join(notesDir(), `${base} (${n}).pdf`)
  return path
}

/** Prints the notes page to a PDF in Downloads\Meetings; the same file is updated when the summary arrives. */
async function saveNotes(req: {
  name?: string
  html?: string
  path?: string
}): Promise<{ ok: true; data: { path: string } } | { ok: false; error: string }> {
  // An offscreen page that only holds the notes: no scripts, nothing from the internet.
  const page = new BrowserWindow({
    show: false,
    webPreferences: { javascript: false, sandbox: true }
  })
  // A file, not a data: URL, so even a very long meeting fits.
  const pageFile = join(app.getPath('temp'), `meeting-notes-${Date.now()}.html`)
  try {
    mkdirSync(notesDir(), { recursive: true })
    page.webContents.on('will-navigate', (e) => e.preventDefault())
    writeFileSync(pageFile, String(req.html ?? ''), 'utf8')
    await page.loadFile(pageFile)
    const pdf = await page.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })
    let path = req.path && isInNotes(req.path) ? resolve(req.path) : freeNotesPath(String(req.name ?? 'Meeting'))
    try {
      writeFileSync(path, pdf)
    } catch {
      // The earlier file is open in a PDF reader that locks it: save the full version beside it.
      path = freeNotesPath(String(req.name ?? 'Meeting'))
      writeFileSync(path, pdf)
    }
    return { ok: true, data: { path } }
  } catch (err) {
    return { ok: false, error: `Could not save the meeting notes: ${err instanceof Error ? err.message : String(err)}` }
  } finally {
    page.destroy()
    rmSync(pageFile, { force: true })
  }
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
    const before = getSettings().startWithWindows
    const wasPinned = getSettings().overlayPinned
    const keptDays = getSettings().historyDays
    const saved = saveSettings(next)
    if (saved.historyDays !== keptDays) purgeOldMeetings(saved.historyDays)
    // Another models folder: the engines look for their files there from now on.
    if (setModelsDir(saved.modelsDir)) {
      stopLocalStt()
      if (!isLive) stopLocalLlm()
      refreshLocalStt()
      refreshLocalLlm()
    }
    if (saved.overlayPinned !== wasPinned) {
      // Pinning keeps the current place for every meeting after this one too.
      if (saved.overlayPinned && isLive) rememberOverlay()
      applyPin()
    }
    applyWindowSettings(saved)
    if (saved.startWithWindows !== before) applyStartup()
    syncLocalStt()
    syncLocalLlm()
    return getPublicState()
  })
  ipcMain.handle('account:add', async (_e, label: string, key: string) => {
    await addAccount(String(label ?? ''), String(key ?? ''))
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
  ipcMain.handle('provider:set', async (_e, id: BackupProviderId, key: string, accountId?: string) => {
    if (id !== 'gemini' && id !== 'cloudflare') return getPublicState()
    await setProvider(id, key ? { key: String(key), accountId: accountId ? String(accountId) : undefined } : null)
    return getPublicState()
  })
  ipcMain.handle('provider:test', (_e, id: BackupProviderId | 'local') => ai.testBackup(id))
  ipcMain.handle('llm:install', () => {
    void installLocalLlm()
  })
  ipcMain.handle('stt:install', () => {
    void installLocalStt()
  })
  // First-run setup: listening first, then answers. Resolves when both are done, paused or failed.
  let installingAll: Promise<void> | null = null
  ipcMain.handle('engines:install-all', () => {
    installingAll ??= (async () => {
      const done = (s: string): boolean => s === 'stopped' || s === 'ready' || s === 'starting'
      if (!done(getLocalSttStatus().state)) await installLocalStt()
      if (done(getLocalSttStatus().state) && !done(getLocalLlmStatus().state)) await installLocalLlm()
    })().finally(() => (installingAll = null))
    return installingAll
  })
  ipcMain.handle('engines:pause', () => pauseDownloads())
  ipcMain.handle('system:info', () => systemInfo())
  ipcMain.handle('models:pick-folder', async () => {
    const res = await dialog.showOpenDialog(win!, {
      title: 'Choose where to keep the AI models',
      properties: ['openDirectory', 'createDirectory']
    })
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0]
  })
  ipcMain.handle('models:open', () => {
    const dir = systemInfo().modelsDir
    mkdirSync(dir, { recursive: true })
    return shell.openPath(dir)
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
  ipcMain.handle('ai:skills', (_e, req) => withEngine(() => ai.skills(req)))
  ipcMain.handle('ai:summary', (_e, req) => ai.summarize(req))
  ipcMain.handle('ai:story', (_e, req) => withEngine(() => ai.writeStory(req)))
  ipcMain.handle('ai:readyAnswer', (_e, req) => withEngine(() => ai.writeReadyAnswer(req)))
  ipcMain.handle('ai:field', (_e, req) => withEngine(() => ai.writeField(req)))
  ipcMain.handle('ai:prepare', (_e, req) => withEngine(() => ai.prepare(req)))

  ipcMain.handle('history:save', (_e, rec) => {
    const res = saveMeeting(rec)
    purgeOldMeetings(getSettings().historyDays)
    return res
  })
  ipcMain.handle('history:list', () => listMeetings())
  ipcMain.handle('history:get', (_e, id: string) => getMeeting(id))
  ipcMain.handle('history:search', (_e, query: string) => searchMeetings(query))
  ipcMain.handle('history:delete', (_e, id: string) => deleteMeeting(id))
  ipcMain.handle('history:company', (_e, id: string, company: string) => setMeetingCompany(id, company))
  ipcMain.handle('history:clear', () => deleteAllMeetings())

  ipcMain.handle('clipboard:write', (_e, text: string) => clipboard.writeText(String(text ?? '')))
  // What was copied last: a screenshot wins over text, because Win+Shift+S puts only an image there.
  ipcMain.handle('clipboard:read', async () => {
    const png = await clipboardImage()
    if (png) return { kind: 'image', png: png.toString('base64') }
    const text = (await clipboard.readText()).trim()
    return text ? { kind: 'text', text } : { kind: 'empty' }
  })
  ipcMain.handle('screen:capture', () => captureScreen())
  ipcMain.handle('ocr:read', async (_e, pngBase64: string) => {
    try {
      const text = await readScreenshotText(Buffer.from(String(pngBase64 ?? ''), 'base64'))
      return { ok: true, data: { text } }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
  ipcMain.handle('notes:save', (_e, req: { name?: string; text?: string; path?: string }) => saveNotes(req))
  ipcMain.handle('notes:open', (_e, path?: string) => {
    const dir = notesDir()
    if (path && isInNotes(path) && existsSync(path)) shell.openPath(path)
    else {
      mkdirSync(dir, { recursive: true })
      shell.openPath(dir)
    }
  })
  ipcMain.handle('window:live', (_e, live: boolean) => setLive(!!live))
  // Live preview while dragging the opacity slider; the setting itself is saved separately.
  ipcMain.handle('window:opacity', (_e, v: number) => {
    if (win && isLive) win.setOpacity(Math.min(1, Math.max(MIN_OPACITY, Number(v) || 1)))
  })
  ipcMain.handle('window:reset-place', () => {
    const pos = getSettings().overlayPosition
    const rest = { ...savedRects() }
    delete rest[pos]
    saveRects(rest)
    if (!isLive || !win) return
    if (win.isMaximized()) win.unmaximize()
    placeOverlay()
  })
  ipcMain.handle('window:minimize', () => minimizeWindow())
  ipcMain.handle('window:toggle-maximize', () => {
    // A pinned meeting window keeps its size and place.
    if (!win || (isLive && getSettings().overlayPinned)) return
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
  // Opening the app again (shortcut, Start menu) shows the running one, also from the tray.
  app.on('second-instance', showWindow)

  app.whenReady().then(async () => {
    app.setAppUserModelId(APP_ID)
    loadDevEnv()
    // The saved keys are opened first: everything below may need one.
    await unlockSecrets()
    await importEnvAccounts()
    await importEnvProviders()
    // The folder the user chose for the AI models, before the engines look for their files.
    setModelsDir(getSettings().modelsDir)
    // Meetings older than the user wants to keep are deleted when the app starts.
    purgeOldMeetings(getSettings().historyDays)
    // Speech-to-text on this computer: loaded while the window is open or listening (syncLocalStt).
    onLocalSttStatus(() => pushState())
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
    createTray()
    applyStartup()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('before-quit', () => {
    quitting = true
  })
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    stopLocalStt()
    stopLocalLlm()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !tray) app.quit()
  })
}
