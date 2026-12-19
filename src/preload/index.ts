import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/api'

const on = (ch: string, cb: (...a: any[]) => void) => ipcRenderer.on(ch, (_e, ...a) => cb(...a))

const api: Api = {
  platform: process.platform,
  onLoadDocument: (cb) => on('doc:load', cb),
  saveDocument: (tabId, content, saveAs) => ipcRenderer.invoke('doc:save', tabId, content, saveAs),
  setDirty: (tabId, d) => ipcRenderer.send('doc:dirty', tabId, d),
  openWikilink: (tabId, name) => ipcRenderer.invoke('doc:wikilink', tabId, name),
  newTab: () => ipcRenderer.send('tab:new'),
  tabActivated: (tabId) => ipcRenderer.send('tab:activated', tabId),
  tabClosed: (tabId) => ipcRenderer.send('tab:closed', tabId),
  onActivateTab: (cb) => on('tab:activate', cb),
  confirmCloseTab: (tabId) => ipcRenderer.invoke('tab:confirm-close', tabId),
  onCloseRequest: (cb) => on('window:close-request', cb),
  closeResult: (ok) => ipcRenderer.send('window:close-result', ok),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (p) => ipcRenderer.send('settings:set', p),
  onSettingsChanged: (cb) => on('settings:changed', cb),
  listUserStyles: () => ipcRenderer.invoke('style:list'),
  importStyle: () => ipcRenderer.invoke('style:import'),
  exportStyle: (name, css) => ipcRenderer.invoke('style:export', name, css),
  onStylesChanged: (cb) => on('style:changed', cb),
  confirmUnsavedPdf: (tabId) => ipcRenderer.invoke('pdf:confirm-unsaved', tabId),
  exportPdf: (tabId, html, css, errs) => ipcRenderer.invoke('pdf:export', tabId, html, css, errs),
  onMenu: (cb) => on('menu', cb),
  onPrintContent: (cb) => on('print:content', cb),
  printReady: () => ipcRenderer.send('print:ready')
}

contextBridge.exposeInMainWorld('api', api)
