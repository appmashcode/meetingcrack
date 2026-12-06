import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from './index.d'

const api: Api = {
  getState: () => ipcRenderer.invoke('state:get'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  setApiKey: (key) => ipcRenderer.invoke('key:set', key),
  testApiKey: (key) => ipcRenderer.invoke('key:test', key),
  importFile: () => ipcRenderer.invoke('file:import'),

  transcribe: (req) => ipcRenderer.invoke('ai:transcribe', req),
  analyze: (req) => ipcRenderer.invoke('ai:analyze', req),
  answer: (req) => ipcRenderer.invoke('ai:answer', req),
  answerExtras: (req) => ipcRenderer.invoke('ai:extras', req),
  warmup: () => ipcRenderer.invoke('ai:warmup'),
  onAnswerDelta: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, d: Parameters<typeof cb>[0]): void => cb(d)
    ipcRenderer.on('answer-delta', listener)
    return () => ipcRenderer.removeListener('answer-delta', listener)
  },
  explain: (req) => ipcRenderer.invoke('ai:explain', req),
  compose: (req) => ipcRenderer.invoke('ai:compose', req),
  summary: (req) => ipcRenderer.invoke('ai:summary', req),

  copy: (text) => ipcRenderer.invoke('clipboard:write', text),
  setLive: (live) => ipcRenderer.invoke('window:live', live),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  close: () => ipcRenderer.invoke('window:close'),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),

  onHotkey: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, action: Parameters<typeof cb>[0]): void => cb(action)
    ipcRenderer.on('hotkey', listener)
    return () => ipcRenderer.removeListener('hotkey', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
