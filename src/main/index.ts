import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell } from 'electron'
import type { MenuItemConstructorOptions } from 'electron'
import { promises as fs, existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { DEFAULT_SETTINGS, type AppSettings, type MenuCommand, type UserStyle } from '../shared/api'
import { fileKey, stripPageSize, findEmbed, isImagePath, safeStyleName } from './util'

protocol.registerSchemesAsPrivileged([
  { scheme: 'mdasset', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

interface TabState {
  path: string | null
  dirty: boolean
}
interface WindowState {
  tabs: Map<number, TabState>
  active: number
  /** 確認が済んで、そのまま閉じてよい */
  closing: boolean
  /** 画面側の受け口ができるまで待つ */
  loaded: Promise<void>
  /** 閉じてよいかを画面側に問い合わせている間だけ入る */
  closeCheck: { promise: Promise<boolean>; resolve: (ok: boolean) => void } | null
}
/** ドキュメントのウィンドウだけが入る（環境設定とPDF用は入らない） */
const windows = new Map<number, WindowState>()
let nextTabId = 1
let lastDocWindow: BrowserWindow | null = null
const pendingOpen: string[] = []

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json')
const stylesDir = () => path.join(app.getPath('userData'), 'styles')
let settings: AppSettings = { ...DEFAULT_SETTINGS }

// ---------- ウィンドウとドキュメント ----------

function rendererUrl(hash = ''): { url?: string; file?: string } {
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    return { url: process.env.ELECTRON_RENDERER_URL + (hash ? `#${hash}` : '') }
  }
  return { file: path.join(__dirname, '../renderer/index.html') }
}

function loadRenderer(win: BrowserWindow, hash = ''): Promise<void> {
  const r = rendererUrl(hash)
  return r.url ? win.loadURL(r.url) : win.loadFile(r.file!, { hash })
}

function webPreferences(): Electron.WebPreferences {
  return {
    preload: path.join(__dirname, '../preload/index.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true
  }
}

const docName = (d?: TabState): string => (d?.path ? path.basename(d.path) : '無題')
const hasDirty = (w?: WindowState): boolean => !!w && [...w.tabs.values()].some((t) => t.dirty)

function updateTitle(win: BrowserWindow): void {
  const w = windows.get(win.id)
  const d = w?.tabs.get(w.active)
  if (!w || !d) return
  win.setTitle(`${d.dirty && process.platform !== 'darwin' ? '● ' : ''}${docName(d)} — mdedit`)
  win.setRepresentedFilename(d.path ?? '')
  win.setDocumentEdited(hasDirty(w))
}

/** 前に出ているドキュメントのウィンドウ。アプリが背面にあるときは最後に使っていたもの */
function currentWindow(): BrowserWindow | null {
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && windows.has(focused.id)) return focused
  if (lastDocWindow && windows.has(lastDocWindow.id)) return lastDocWindow
  return BrowserWindow.getAllWindows().find((w) => windows.has(w.id)) ?? null
}

function bringToFront(win: BrowserWindow): void {
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

async function createWindow(filePath: string | null, content = ''): Promise<void> {
  const prev = currentWindow()
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 600,
    minHeight: 400,
    show: false,
    webPreferences: webPreferences()
  })
  if (prev) {
    const [x, y] = prev.getPosition()
    win.setPosition(x + 24, y + 24)
  }
  const tabId = nextTabId++
  const loaded = new Promise<void>((resolve) => win.webContents.once('did-finish-load', () => resolve()))
  const id = win.id
  windows.set(id, {
    tabs: new Map([[tabId, { path: filePath, dirty: false }]]),
    active: tabId,
    closing: false,
    loaded,
    closeCheck: null
  })
  lastDocWindow = win
  updateTitle(win)
  guardNavigation(win)

  win.on('focus', () => (lastDocWindow = win))
  win.on('close', (e) => {
    const w = windows.get(id)
    if (!w || w.closing || !hasDirty(w)) return
    e.preventDefault()
    void confirmWindow(win).then((ok) => {
      if (!ok || win.isDestroyed()) return
      w.closing = true
      win.close()
    })
  })
  win.on('closed', () => {
    windows.get(id)?.closeCheck?.resolve(true)
    windows.delete(id)
    if (lastDocWindow === win) lastDocWindow = null
  })
  win.once('ready-to-show', () => win.show())
  await loadRenderer(win)
  win.webContents.send('doc:load', { tabId, path: filePath, content })
  if (filePath) app.addRecentDocument(filePath)
}

/** 未保存のタブを順に確認する。1つでもキャンセルされたら false */
function confirmWindow(win: BrowserWindow): Promise<boolean> {
  const w = windows.get(win.id)
  if (!w || !hasDirty(w)) return Promise.resolve(true)
  if (w.closeCheck) return w.closeCheck.promise
  let resolve!: (ok: boolean) => void
  const promise = new Promise<boolean>((r) => (resolve = r))
  w.closeCheck = { promise, resolve }
  bringToFront(win)
  win.webContents.send('window:close-request')
  return promise
}

ipcMain.on('window:close-result', (e, ok: boolean) => {
  const w = windows.get(senderWindow(e).id)
  const check = w?.closeCheck
  if (!w || !check) return
  w.closeCheck = null
  check.resolve(ok)
})

function guardNavigation(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) e.preventDefault()
  })
}

/** win に新しいタブを作る（win がなければウィンドウごと作る） */
async function addTab(win: BrowserWindow | null, filePath: string | null, content = ''): Promise<void> {
  const w = win && windows.get(win.id)
  if (!win || !w) return createWindow(filePath, content)
  await w.loaded
  if (win.isDestroyed()) return createWindow(filePath, content)
  const tabId = nextTabId++
  w.tabs.set(tabId, { path: filePath, dirty: false })
  w.active = tabId
  win.webContents.send('doc:load', { tabId, path: filePath, content })
  updateTitle(win)
}

/** ファイルを開いているタブを、全ウィンドウから探す */
function findTab(filePath: string): { win: BrowserWindow; tabId: number } | null {
  const key = fileKey(filePath)
  for (const win of BrowserWindow.getAllWindows()) {
    for (const [tabId, t] of windows.get(win.id)?.tabs ?? []) {
      if (t.path && fileKey(t.path) === key) return { win, tabId }
    }
  }
  return null
}

/** 既に開いていればそのタブへ。前のタブが空で未変更の無題ならそこへ。それ以外は新しいタブで開く */
async function openNow(filePath: string): Promise<void> {
  const found = findTab(filePath)
  if (found) {
    await windows.get(found.win.id)?.loaded
    found.win.webContents.send('tab:activate', found.tabId)
    bringToFront(found.win)
    return
  }
  let content: string
  try {
    content = await fs.readFile(filePath, 'utf8')
  } catch (err) {
    dialog.showErrorBox('ファイルを開けませんでした', String(err))
    return
  }
  const win = currentWindow()
  const w = win && windows.get(win.id)
  const d = w?.tabs.get(w.active)
  if (win && w && d && !d.path && !d.dirty) {
    const tabId = w.active
    d.path = filePath
    await w.loaded
    win.webContents.send('doc:load', { tabId, path: filePath, content })
    updateTitle(win)
  } else {
    await addTab(win, filePath, content)
  }
  if (win && !win.isDestroyed()) bringToFront(win)
  app.addRecentDocument(filePath)
}

// 複数のファイルが同時に届いても、同じ空きタブを取り合わないように1つずつ開く
let openQueue: Promise<void> = Promise.resolve()
function openPath(filePath: string): Promise<void> {
  openQueue = openQueue.then(() => openNow(filePath)).catch((err) => console.error(err))
  return openQueue
}

async function openDialog(): Promise<void> {
  const r = await dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }]
  })
  for (const p of r.filePaths) await openPath(p)
}

function senderWindow(e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): BrowserWindow {
  return BrowserWindow.fromWebContents(e.sender)!
}

/** 送り主のウィンドウの、指定されたタブ */
function senderTab(e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent, tabId: number): TabState | undefined {
  return windows.get(senderWindow(e).id)?.tabs.get(tabId)
}

ipcMain.handle('doc:save', async (e, tabId: number, content: string, saveAs: boolean) => {
  const win = senderWindow(e)
  const d = senderTab(e, tabId)
  if (!d) return null
  let target = d.path
  if (!target || saveAs) {
    const r = await dialog.showSaveDialog(win, {
      defaultPath: d.path ?? '無題.md',
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    })
    if (r.canceled || !r.filePath) return null
    target = r.filePath
    const other = findTab(target)
    if (other && other.tabId !== tabId) {
      await dialog.showMessageBox(win, {
        type: 'warning',
        buttons: ['OK'],
        message: `「${path.basename(target)}」は別のタブで開いています。`,
        detail: '片方の変更が消えるのを防ぐため、保存しませんでした。別の名前で保存するか、開いているタブを閉じてからやり直してください。'
      })
      return null
    }
  }
  try {
    await fs.writeFile(target, content, 'utf8')
  } catch (err) {
    dialog.showErrorBox('保存できませんでした', String(err))
    return null
  }
  d.path = target
  d.dirty = false
  updateTitle(win)
  app.addRecentDocument(target)
  return target
})

ipcMain.on('doc:dirty', (e, tabId: number, dirty: boolean) => {
  const d = senderTab(e, tabId)
  if (d && d.dirty !== dirty) {
    d.dirty = dirty
    updateTitle(senderWindow(e))
  }
})

ipcMain.handle('doc:wikilink', async (e, tabId: number, name: string) => {
  const d = senderTab(e, tabId)
  if (!d?.path) return false
  const base = path.basename(name.split('#')[0])
  const file = path.join(path.dirname(d.path), base.endsWith('.md') ? base : `${base}.md`)
  if (!existsSync(file)) return false
  await openPath(file)
  return true
})

// ---------- タブ ----------

ipcMain.on('tab:new', (e) => void addTab(senderWindow(e), null))

ipcMain.on('tab:activated', (e, tabId: number) => {
  const win = senderWindow(e)
  const w = windows.get(win.id)
  if (!w?.tabs.has(tabId)) return
  w.active = tabId
  updateTitle(win)
})

ipcMain.on('tab:closed', (e, tabId: number) => {
  const win = senderWindow(e)
  const w = windows.get(win.id)
  if (!w) return
  w.tabs.delete(tabId)
  if (w.tabs.size) return updateTitle(win)
  w.closing = true
  win.close()
})

ipcMain.handle('tab:confirm-close', async (e, tabId: number) => {
  const c = await dialog.showMessageBox(senderWindow(e), {
    type: 'warning',
    buttons: ['保存', '保存しない', 'キャンセル'],
    defaultId: 0,
    cancelId: 2,
    message: `「${docName(senderTab(e, tabId))}」の変更を保存しますか？`,
    detail: '保存しないと変更は失われます。'
  })
  return (['save', 'skip', 'cancel'] as const)[c.response]
})

// ---------- 環境設定ウィンドウ ----------

let settingsWin: BrowserWindow | null = null

async function openSettings(): Promise<void> {
  if (settingsWin) {
    settingsWin.show()
    settingsWin.focus()
    return
  }
  const win = new BrowserWindow({
    title: '環境設定',
    width: 560,
    height: 680,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    webPreferences: webPreferences()
  })
  settingsWin = win
  win.setMenuBarVisibility(false)
  guardNavigation(win)
  win.on('closed', () => (settingsWin = null))
  win.once('ready-to-show', () => win.show())
  await loadRenderer(win, 'settings')
}

// ---------- 画像 ----------

function registerAssetProtocol(): void {
  protocol.handle('mdasset', async (req) => {
    const u = new URL(req.url)
    const doc = u.searchParams.get('doc') ?? ''
    const target = u.searchParams.get('t') ?? ''
    if (!doc) return new Response('', { status: 404 })
    const dir = path.dirname(doc)
    let file: string | null = null
    if (u.pathname === '/rel') file = path.resolve(dir, decodeURI(target))
    else if (u.pathname === '/embed') file = findEmbed(dir, target, (p) => readdirSync(p, { withFileTypes: true }))
    if (!file || !isImagePath(file) || !existsSync(file)) return new Response('', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
}

// ---------- 設定 ----------

async function loadSettings(): Promise<void> {
  try {
    settings = { ...DEFAULT_SETTINGS, ...JSON.parse(await fs.readFile(settingsFile(), 'utf8')) }
  } catch {
    settings = { ...DEFAULT_SETTINGS }
  }
}

ipcMain.handle('settings:get', () => settings)
ipcMain.on('settings:set', async (e, patch: Partial<AppSettings>) => {
  settings = { ...settings, ...patch }
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.webContents !== e.sender && (windows.has(w.id) || w === settingsWin)) w.webContents.send('settings:changed', settings)
  }
  buildMenu()
  await fs.writeFile(settingsFile(), JSON.stringify(settings, null, 2), 'utf8')
})

// ---------- プレビュースタイル ----------

async function listUserStyles(): Promise<UserStyle[]> {
  await fs.mkdir(stylesDir(), { recursive: true })
  const names = (await fs.readdir(stylesDir())).filter((f) => f.endsWith('.css')).sort()
  return Promise.all(
    names.map(async (f) => ({ name: f.slice(0, -4), css: await fs.readFile(path.join(stylesDir(), f), 'utf8') }))
  )
}

function broadcastStylesChanged(): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (windows.has(w.id) || w === settingsWin) w.webContents.send('style:changed')
  }
}

ipcMain.handle('style:list', () => listUserStyles())

ipcMain.handle('style:import', async (e) => {
  const win = senderWindow(e)
  const r = await dialog.showOpenDialog(win, {
    title: 'プレビュースタイルをインポート',
    properties: ['openFile'],
    filters: [{ name: 'CSS', extensions: ['css'] }]
  })
  if (r.canceled || !r.filePaths[0]) return null
  const src = r.filePaths[0]
  const name = safeStyleName(path.basename(src, path.extname(src)))
  const dest = path.join(stylesDir(), `${name}.css`)
  await fs.mkdir(stylesDir(), { recursive: true })
  if (existsSync(dest)) {
    const c = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: ['上書き', 'キャンセル'],
      defaultId: 0,
      cancelId: 1,
      message: `スタイル「${name}」は既にあります。上書きしますか？`
    })
    if (c.response !== 0) return null
  }
  await fs.copyFile(src, dest)
  broadcastStylesChanged()
  return name
})

ipcMain.handle('style:export', async (e, name: string, css: string) => {
  const r = await dialog.showSaveDialog(senderWindow(e), {
    title: 'プレビュースタイルをエクスポート',
    defaultPath: `${safeStyleName(name)}.css`,
    filters: [{ name: 'CSS', extensions: ['css'] }]
  })
  if (r.canceled || !r.filePath) return false
  await fs.writeFile(r.filePath, css, 'utf8')
  return true
})

// ---------- PDF ----------

ipcMain.handle('pdf:confirm-unsaved', async (e, tabId: number) => {
  const c = await dialog.showMessageBox(senderWindow(e), {
    type: 'warning',
    buttons: ['保存して書き出す', '保存せずに書き出す', 'キャンセル'],
    defaultId: 0,
    cancelId: 2,
    message: `「${docName(senderTab(e, tabId))}」に保存していない変更があります。`,
    detail: '保存せずに書き出すと、PDFには今の内容が入りますが、元のファイルは変わりません。'
  })
  return (['save', 'skip', 'cancel'] as const)[c.response]
})

ipcMain.handle('pdf:export', async (e, tabId: number, html: string, css: string, mermaidErrors: number) => {
  const win = senderWindow(e)
  const d = senderTab(e, tabId)
  if (!d) return null
  if (mermaidErrors > 0) {
    const c = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: ['続ける', 'キャンセル'],
      defaultId: 1,
      cancelId: 1,
      message: `Mermaid図に書き方の誤りが ${mermaidErrors} 件あります。`,
      detail: 'このままPDFにすると、その図は正しく表示されません。続けますか？'
    })
    if (c.response !== 0) return null
  }
  const base = d.path ? path.basename(d.path, path.extname(d.path)) : '無題'
  const r = await dialog.showSaveDialog(win, {
    title: 'PDFをエクスポート',
    defaultPath: path.join(d.path ? path.dirname(d.path) : app.getPath('documents'), `${base}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  })
  if (r.canceled || !r.filePath) return null

  const printer = new BrowserWindow({ show: false, webPreferences: webPreferences() })
  try {
    const ready = new Promise<void>((resolve) => {
      const onReady = (ev: Electron.IpcMainEvent) => {
        if (ev.sender !== printer.webContents) return
        ipcMain.off('print:ready', onReady)
        resolve()
      }
      ipcMain.on('print:ready', onReady)
    })
    guardNavigation(printer)
    await loadRenderer(printer, 'print')
    printer.webContents.send('print:content', { html, css: stripPageSize(css) })
    await ready
    const pdf = await printer.webContents.printToPDF({
      pageSize: 'A4',
      preferCSSPageSize: true,
      printBackground: true
    })
    await fs.writeFile(r.filePath, pdf)
    return r.filePath
  } catch (err) {
    dialog.showErrorBox('PDFエクスポートに失敗しました', String(err))
    return null
  } finally {
    printer.destroy()
  }
})

// ---------- メニュー ----------

function send(cmd: MenuCommand): void {
  BrowserWindow.getFocusedWindow()?.webContents.send('menu', cmd)
}

/** 環境設定が前にあるときは、タブではなくそのウィンドウを閉じる */
function closeTabOrWindow(): void {
  const win = BrowserWindow.getFocusedWindow()
  if (win && windows.has(win.id)) send('close-tab')
  else win?.close()
}

function buildMenu(): void {
  const mac = process.platform === 'darwin'
  const prefs: MenuItemConstructorOptions = {
    label: '環境設定…',
    accelerator: 'CmdOrCtrl+,',
    click: () => void openSettings()
  }
  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              prefs,
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const }
            ]
          }
        ]
      : []),
    {
      label: 'ファイル',
      submenu: [
        { label: '新規タブ', accelerator: 'CmdOrCtrl+N', click: () => void addTab(currentWindow(), null) },
        { label: '新規ウィンドウ', accelerator: 'CmdOrCtrl+Shift+N', click: () => void createWindow(null) },
        { label: '開く…', accelerator: 'CmdOrCtrl+O', click: () => void openDialog() },
        ...(mac ? [{ role: 'recentDocuments' as const, submenu: [{ role: 'clearRecentDocuments' as const }] }] : []),
        { type: 'separator' },
        { label: '保存', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
        { label: '別名で保存…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('save-as') },
        { type: 'separator' },
        { label: 'PDFをエクスポート…', accelerator: 'CmdOrCtrl+P', click: () => send('export-pdf') },
        { type: 'separator' },
        { label: 'スタイルをエクスポート…', click: () => send('export-style') },
        { label: 'スタイルをインポート…', click: () => send('import-style') },
        { type: 'separator' },
        ...(mac ? [] : [prefs, { type: 'separator' as const }]),
        { label: 'タブを閉じる', accelerator: 'CmdOrCtrl+W', click: closeTabOrWindow },
        { role: 'close', label: 'ウィンドウを閉じる', accelerator: 'CmdOrCtrl+Shift+W' },
        ...(mac ? [] : [{ type: 'separator' as const }, { role: 'quit' as const, label: '終了' }])
      ]
    },
    { role: 'editMenu', label: '編集' },
    {
      label: '表示',
      submenu: [
        {
          label: 'プレビューを並べて表示',
          type: 'checkbox',
          checked: settings.viewMode === 'split',
          accelerator: 'CmdOrCtrl+\\',
          click: () => send('toggle-view')
        },
        { label: 'Vimモード', type: 'checkbox', checked: settings.vim, click: () => send('toggle-vim') },
        { type: 'separator' },
        { label: 'プレビューを拡大', accelerator: 'CmdOrCtrl+Alt+Plus', click: () => send('preview-zoom-in') },
        { label: 'プレビューを縮小', accelerator: 'CmdOrCtrl+Alt+-', click: () => send('preview-zoom-out') },
        { label: 'プレビューを幅に合わせる', accelerator: 'CmdOrCtrl+Alt+0', click: () => send('preview-zoom-fit') },
        { type: 'separator' },
        { role: 'zoomIn', label: 'アプリ全体を拡大' },
        { role: 'zoomOut', label: 'アプリ全体を縮小' },
        { role: 'resetZoom', label: 'アプリ全体を元の大きさに戻す' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }])
      ]
    },
    {
      role: 'window',
      label: 'ウィンドウ',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { label: '次のタブ', accelerator: 'Ctrl+Tab', click: () => send('next-tab') },
        { label: '前のタブ', accelerator: 'Ctrl+Shift+Tab', click: () => send('prev-tab') },
        ...(mac ? [{ type: 'separator' as const }, { role: 'front' as const }] : [])
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ---------- 終了 ----------

let quitApproved = false
let quitChecking = false

app.on('before-quit', (e) => {
  const dirty = BrowserWindow.getAllWindows().filter((w) => hasDirty(windows.get(w.id)))
  if (quitApproved || !dirty.length) return
  // 未保存があるうちはどのウィンドウも閉じず、先に全部確認する
  e.preventDefault()
  if (quitChecking) return
  quitChecking = true
  void (async () => {
    for (const win of dirty) {
      if (!win.isDestroyed() && !(await confirmWindow(win))) return
    }
    for (const w of windows.values()) w.closing = true
    quitApproved = true
    app.quit()
  })().finally(() => (quitChecking = false))
})

// ---------- 起動 ----------

function mdArgs(argv: string[]): string[] {
  return argv.slice(1).filter((a) => /\.(md|markdown|txt)$/i.test(a) && existsSync(a)).map((a) => path.resolve(a))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    const files = mdArgs(argv)
    const win = currentWindow()
    if (files.length) files.forEach((f) => void openPath(f))
    else if (win) bringToFront(win)
    else void createWindow(null)
  })

  app.on('open-file', (e, p) => {
    e.preventDefault()
    if (app.isReady()) void openPath(p)
    else pendingOpen.push(p)
  })

  app.whenReady().then(async () => {
    await loadSettings()
    registerAssetProtocol()
    buildMenu()
    const files = [...pendingOpen, ...(process.platform === 'win32' || !app.isPackaged ? mdArgs(process.argv) : [])]
    for (const f of files) await openPath(f)
    if (!windows.size) await createWindow(null)
    app.on('activate', () => {
      if (!windows.size) void createWindow(null)
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
