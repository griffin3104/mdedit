import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/api'

const on = (ch: string, cb: (...a: any[]) => void) => ipcRenderer.on(ch, (_e, ...a) => cb(...a))

const api: Api = {
  platform: process.platform,
  onLoadDocument: (cb) => on('doc:load', cb),
  saveDocument: (content, saveAs) => ipcRenderer.invoke('doc:save', content, saveAs),
  setDirty: (d) => ipcRenderer.send('doc:dirty', d),
  openWikilink: (name) => ipcRenderer.invoke('doc:wikilink', name),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (p) => ipcRenderer.send('settings:set', p),
  onSettingsChanged: (cb) => on('settings:changed', cb),
  listUserStyles: () => ipcRenderer.invoke('style:list'),
  importStyle: () => ipcRenderer.invoke('style:import'),
  exportStyle: (name, css) => ipcRenderer.invoke('style:export', name, css),
  onStylesChanged: (cb) => on('style:changed', cb),
  confirmUnsavedPdf: () => ipcRenderer.invoke('pdf:confirm-unsaved'),
  exportPdf: (html, css, errs) => ipcRenderer.invoke('pdf:export', html, css, errs),
  onMenu: (cb) => on('menu', cb),
  onSaveAndClose: (cb) => on('doc:save-and-close', cb),
  closeConfirmed: () => ipcRenderer.send('doc:close-confirmed'),
  onPrintContent: (cb) => on('print:content', cb),
  printReady: () => ipcRenderer.send('print:ready')
}

contextBridge.exposeInMainWorld('api', api)
