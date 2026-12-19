import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell } from 'electron'
import type { MenuItemConstructorOptions } from 'electron'
import { promises as fs, existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { DEFAULT_SETTINGS, type AppSettings, type MenuCommand, type UserStyle } from '../shared/api'
import { stripPageSize, findEmbed, isImagePath, safeStyleName } from './util'

protocol.registerSchemesAsPrivileged([
  { scheme: 'mdasset', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

interface DocState {
  path: string | null
  dirty: boolean
  closing: boolean
}
const docs = new Map<number, DocState>()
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

function updateTitle(win: BrowserWindow): void {
  const d = docs.get(win.id)
  if (!d) return
  const name = d.path ? path.basename(d.path) : '無題'
  win.setTitle(`${d.dirty && process.platform !== 'darwin' ? '● ' : ''}${name} — mdedit`)
  if (d.path) win.setRepresentedFilename(d.path)
  win.setDocumentEdited(d.dirty)
}

async function createWindow(filePath: string | null): Promise<BrowserWindow> {
  let content = ''
  if (filePath) content = await fs.readFile(filePath, 'utf8')
  const focused = BrowserWindow.getFocusedWindow()
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 600,
    minHeight: 400,
    show: false,
    webPreferences: webPreferences()
  })
  if (focused) {
    const [x, y] = focused.getPosition()
    win.setPosition(x + 24, y + 24)
  }
  docs.set(win.id, { path: filePath, dirty: false, closing: false })
  updateTitle(win)
  guardNavigation(win)

  win.on('close', (e) => {
    const d = docs.get(win.id)
    if (!d || d.closing || !d.dirty) return
    e.preventDefault()
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['保存', '保存しない', 'キャンセル'],
      defaultId: 0,
      cancelId: 2,
      message: `「${d.path ? path.basename(d.path) : '無題'}」の変更を保存しますか？`,
      detail: '保存しないと変更は失われます。'
    })
    if (choice === 0) win.webContents.send('doc:save-and-close')
    else if (choice === 1) {
      d.closing = true
      win.close()
    }
  })
  win.on('closed', () => docs.delete(win.id))
  win.once('ready-to-show', () => win.show())
  win.webContents.once('did-finish-load', () => win.webContents.send('doc:load', { path: filePath, content }))
  await loadRenderer(win)
  if (filePath) app.addRecentDocument(filePath)
  return win
}

function guardNavigation(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) e.preventDefault()
  })
}

/** 空で未変更のウィンドウがあればそこに、なければ新しいウィンドウで開く */
async function openPath(filePath: string): Promise<void> {
  for (const w of BrowserWindow.getAllWindows()) {
    if (docs.get(w.id)?.path === filePath) {
      w.focus()
      return
    }
  }
  const focused = BrowserWindow.getFocusedWindow()
  const d = focused && docs.get(focused.id)
  if (focused && d && !d.path && !d.dirty) {
    const content = await fs.readFile(filePath, 'utf8')
    d.path = filePath
    updateTitle(focused)
    focused.webContents.send('doc:load', { path: filePath, content })
    app.addRecentDocument(filePath)
    return
  }
  await createWindow(filePath)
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

ipcMain.handle('doc:save', async (e, content: string, saveAs: boolean) => {
  const win = senderWindow(e)
  const d = docs.get(win.id)!
  let target = d.path
  if (!target || saveAs) {
    const r = await dialog.showSaveDialog(win, {
      defaultPath: d.path ?? '無題.md',
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    })
    if (r.canceled || !r.filePath) return null
    target = r.filePath
  }
  await fs.writeFile(target, content, 'utf8')
  d.path = target
  d.dirty = false
  updateTitle(win)
  app.addRecentDocument(target)
  return target
})

ipcMain.on('doc:dirty', (e, dirty: boolean) => {
  const win = senderWindow(e)
  const d = docs.get(win.id)
  if (d && d.dirty !== dirty) {
    d.dirty = dirty
    updateTitle(win)
  }
})

ipcMain.on('doc:close-confirmed', (e) => {
  const win = senderWindow(e)
  const d = docs.get(win.id)
  if (d) d.closing = true
  win.close()
})

ipcMain.handle('doc:wikilink', async (e, name: string) => {
  const d = docs.get(senderWindow(e).id)
  if (!d?.path) return false
  const base = path.basename(name.split('#')[0])
  const file = path.join(path.dirname(d.path), base.endsWith('.md') ? base : `${base}.md`)
  if (!existsSync(file)) return false
  await openPath(file)
  return true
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
    if (w.webContents !== e.sender && (docs.has(w.id) || w === settingsWin)) w.webContents.send('settings:changed', settings)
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
    if (docs.has(w.id) || w === settingsWin) w.webContents.send('style:changed')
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

ipcMain.handle('pdf:confirm-unsaved', async (e) => {
  const win = senderWindow(e)
  const d = docs.get(win.id)
  const c = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['保存して書き出す', '保存せずに書き出す', 'キャンセル'],
    defaultId: 0,
    cancelId: 2,
    message: `「${d?.path ? path.basename(d.path) : '無題'}」に保存していない変更があります。`,
    detail: '保存せずに書き出すと、PDFには今の内容が入りますが、元のファイルは変わりません。'
  })
  return (['save', 'skip', 'cancel'] as const)[c.response]
})

ipcMain.handle('pdf:export', async (e, html: string, css: string, mermaidErrors: number) => {
  const win = senderWindow(e)
  const d = docs.get(win.id)!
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
        { label: '新規ウィンドウ', accelerator: 'CmdOrCtrl+N', click: () => void createWindow(null) },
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
        mac ? { role: 'close', label: 'ウィンドウを閉じる' } : { role: 'quit', label: '終了' }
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
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }])
      ]
    },
    { role: 'windowMenu', label: 'ウィンドウ' }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ---------- 起動 ----------

function mdArgs(argv: string[]): string[] {
  return argv.slice(1).filter((a) => /\.(md|markdown|txt)$/i.test(a) && existsSync(a)).map((a) => path.resolve(a))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    const files = mdArgs(argv)
    if (files.length) files.forEach((f) => void openPath(f))
    else BrowserWindow.getAllWindows()[0]?.focus()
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
    if (files.length) for (const f of files) await createWindow(f)
    else await createWindow(null)
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) void createWindow(null)
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
