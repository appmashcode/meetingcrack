import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from './index.d'

const api: Api = {
  getState: () => ipcRenderer.invoke('state:get'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  addAccount: (label, key) => ipcRenderer.invoke('account:add', label, key),
  removeAccount: (id) => ipcRenderer.invoke('account:remove', id),
  activateAccount: (id) => ipcRenderer.invoke('account:activate', id),
  refreshUsage: () => ipcRenderer.invoke('usage:refresh'),
  onUsageChanged: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, d: Parameters<typeof cb>[0]): void => cb(d)
    ipcRenderer.on('usage-changed', listener)
    return () => ipcRenderer.removeListener('usage-changed', listener)
  },
  onAccountsChanged: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, d: Parameters<typeof cb>[0]): void => cb(d)
    ipcRenderer.on('accounts-changed', listener)
    return () => ipcRenderer.removeListener('accounts-changed', listener)
  },
  testApiKey: (key) => ipcRenderer.invoke('key:test', key),
  setProvider: (id, key, accountId) => ipcRenderer.invoke('provider:set', id, key, accountId),
  testProvider: (id) => ipcRenderer.invoke('provider:test', id),
  installLocalStt: () => ipcRenderer.invoke('stt:install'),
  installLocalLlm: () => ipcRenderer.invoke('llm:install'),
  installAllEngines: () => ipcRenderer.invoke('engines:install-all'),
  pauseDownloads: () => ipcRenderer.invoke('engines:pause'),
  systemInfo: () => ipcRenderer.invoke('system:info'),
  pickModelsFolder: () => ipcRenderer.invoke('models:pick-folder'),
  openModelsFolder: () => ipcRenderer.invoke('models:open'),
  importFile: () => ipcRenderer.invoke('file:import'),

  transcribe: (req) => ipcRenderer.invoke('ai:transcribe', req),
  analyze: (req) => ipcRenderer.invoke('ai:analyze', req),
  answer: (req) => ipcRenderer.invoke('ai:answer', req),
  cancelAnswer: (streamId) => ipcRenderer.invoke('ai:cancel', streamId),
  answerExtras: (req) => ipcRenderer.invoke('ai:extras', req),
  warmup: () => ipcRenderer.invoke('ai:warmup'),
  onAnswerDelta: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, d: Parameters<typeof cb>[0]): void => cb(d)
    ipcRenderer.on('answer-delta', listener)
    return () => ipcRenderer.removeListener('answer-delta', listener)
  },
  explain: (req) => ipcRenderer.invoke('ai:explain', req),
  compose: (req) => ipcRenderer.invoke('ai:compose', req),
  generateSkills: (req) => ipcRenderer.invoke('ai:skills', req),
  summary: (req) => ipcRenderer.invoke('ai:summary', req),
  writeStory: (req) => ipcRenderer.invoke('ai:story', req),
  writeReadyAnswer: (req) => ipcRenderer.invoke('ai:readyAnswer', req),
  writeField: (req) => ipcRenderer.invoke('ai:field', req),
  prepare: (req) => ipcRenderer.invoke('ai:prepare', req),

  saveMeeting: (rec) => ipcRenderer.invoke('history:save', rec),
  listMeetings: () => ipcRenderer.invoke('history:list'),
  getMeeting: (id) => ipcRenderer.invoke('history:get', id),
  searchMeetings: (query) => ipcRenderer.invoke('history:search', query),
  deleteMeeting: (id) => ipcRenderer.invoke('history:delete', id),
  setMeetingCompany: (id, company) => ipcRenderer.invoke('history:company', id, company),
  clearMeetings: () => ipcRenderer.invoke('history:clear'),

  copy: (text) => ipcRenderer.invoke('clipboard:write', text),
  saveNotes: (req) => ipcRenderer.invoke('notes:save', req),
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  readImageText: (png) => ipcRenderer.invoke('ocr:read', png),
  captureScreen: () => ipcRenderer.invoke('screen:capture'),
  openNotes: (path) => ipcRenderer.invoke('notes:open', path),
  setLive: (live) => ipcRenderer.invoke('window:live', live),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
  windowInfo: () => ipcRenderer.invoke('window:info'),
  onMaximized: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, maximized: boolean): void => cb(maximized)
    ipcRenderer.on('window-maximized', listener)
    return () => ipcRenderer.removeListener('window-maximized', listener)
  },
  close: () => ipcRenderer.invoke('window:close'),
  setOpacity: (v: number) => ipcRenderer.invoke('window:opacity', v),
  resetOverlayPlace: () => ipcRenderer.invoke('window:reset-place'),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),

  onHotkey: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, action: Parameters<typeof cb>[0]): void => cb(action)
    ipcRenderer.on('hotkey', listener)
    return () => ipcRenderer.removeListener('hotkey', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
