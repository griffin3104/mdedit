import katexCss from 'katex/dist/katex.min.css?inline'
import { Editor } from './editor'
import { Preview } from './preview'
import { COVER_PRINT_CSS } from './cover'
import { fillStyleSelect, resolveStyle } from './styleList'
import { startSettings } from './settingsWindow'
import { DEFAULT_SETTINGS, type AppSettings, type LoadedDocument, type MenuCommand, type UserStyle } from '../../shared/api'

const api = window.api

// 起動直後に届くドキュメントを取りこぼさないよう、先に受け口を用意する
let docHandler: ((doc: LoadedDocument) => void) | null = null
let queuedDoc: LoadedDocument | null = null
if (location.hash === '') {
  api.onLoadDocument((doc) => (docHandler ? docHandler(doc) : (queuedDoc = doc)))
}

if (location.hash === '#print') startPrintMode()
else if (location.hash === '#settings') void startSettings()
else void startEditor()

// ---------- PDF用の隠しウィンドウ ----------

function startPrintMode(): void {
  document.body.classList.add('print')
  api.onPrintContent(async ({ html, css }) => {
    const k = document.createElement('style')
    k.textContent = katexCss + COVER_PRINT_CSS
    const s = document.createElement('style')
    s.textContent = css
    const body = document.createElement('div')
    body.className = 'markdown-body'
    body.innerHTML = html
    body.querySelectorAll('details').forEach((d) => d.setAttribute('open', ''))
    document.head.append(k, s)
    document.body.append(body)
    await Promise.all(
      Array.from(body.querySelectorAll('img')).map((img) =>
        img.complete
          ? null
          : new Promise((r) => {
              img.addEventListener('load', r)
              img.addEventListener('error', r)
            })
      )
    )
    await document.fonts.ready
    requestAnimationFrame(() => api.printReady())
  })
}

// ---------- エディタ ----------

async function startEditor(): Promise<void> {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const panes = $('panes')
  const btnView = $<HTMLButtonElement>('btn-view')
  const styleSelect = $<HTMLSelectElement>('style-select')
  const toastEl = $('toast')

  let settings: AppSettings = { ...DEFAULT_SETTINGS, ...(await api.getSettings()) }
  let userStyles: UserStyle[] = []
  let docPath: string | null = null
  let savedContent = ''
  let renderTimer: number | undefined
  let scrollSource: 'editor' | 'preview' | null = null
  let scrollTimer: number | undefined

  const toast = (msg: string) => {
    toastEl.textContent = msg
    toastEl.hidden = false
    clearTimeout((toast as any).t)
    ;(toast as any).t = setTimeout(() => (toastEl.hidden = true), 2500)
  }

  const save = async (saveAs = false): Promise<boolean> => {
    const content = editor.getDoc()
    const p = await api.saveDocument(content, saveAs)
    if (!p) return false
    docPath = p
    savedContent = content
    api.setDirty(false)
    toast('保存しました')
    return true
  }

  const editor = new Editor({
    parent: $('editor-pane'),
    onChange: (doc) => {
      api.setDirty(doc !== savedContent)
      scheduleRender()
    },
    onScroll: () => syncScroll('editor'),
    onSave: () => void save()
  })

  const preview = new Preview($('preview-pane'), {
    onWikilink: async (name) => {
      if (!docPath) return toast('ウィキリンクを開くには、先にファイルを保存してください')
      if (!(await api.openWikilink(name))) toast(`「${name}.md」が同じフォルダに見つかりません`)
    }
  })
  preview.host.addEventListener('scroll', () => syncScroll('preview'))

  function scheduleRender(delay = 150): void {
    if (settings.viewMode !== 'split') return
    clearTimeout(renderTimer)
    renderTimer = window.setTimeout(async () => {
      await preview.render(editor.getDoc(), docPath)
      syncScroll('editor', true)
    }, delay)
  }

  function syncScroll(from: 'editor' | 'preview', force = false): void {
    if (settings.viewMode !== 'split') return
    if (!force && scrollSource && scrollSource !== from) return
    scrollSource = from
    clearTimeout(scrollTimer)
    scrollTimer = window.setTimeout(() => (scrollSource = null), 120)
    const total = editor.view.state.doc.lines
    if (from === 'editor') preview.scrollToLine(editor.topLine(), total)
    else editor.scrollToLine(preview.topLine(total))
  }

  // ---------- 設定の反映 ----------

  const currentStyle = () => resolveStyle(settings.styleId, userStyles)

  function applySettings(): void {
    panes.className = settings.viewMode
    panes.style.setProperty('--split', `${clampRatio(settings.splitRatio) * 100}%`)
    btnView.textContent = settings.viewMode === 'split' ? '並べて表示' : '入力のみ'
    editor.setVim(settings.vim)
    editor.setFont(settings.fontFamily, settings.fontSize)
    fillStyleSelect(styleSelect, userStyles, settings.styleId)
    const style = currentStyle()
    if (style.css !== preview.styleCss) preview.setStyle(style.css)
    scheduleRender(0)
  }

  function update(patch: Partial<AppSettings>): void {
    settings = { ...settings, ...patch }
    api.setSettings(patch)
    applySettings()
  }

  async function reloadStyles(): Promise<void> {
    userStyles = await api.listUserStyles()
    applySettings()
  }

  // ---------- 境界線のドラッグで幅を変える ----------

  function clampRatio(r: number): number {
    const w = panes.clientWidth || 1
    const min = Math.min(0.45, 200 / w) // 片側は最低200px
    return Math.min(1 - min, Math.max(min, Number.isFinite(r) ? r : 0.5))
  }

  const divider = $('divider')
  divider.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    divider.setPointerCapture(e.pointerId)
    divider.classList.add('dragging')
    document.body.classList.add('resizing')
    const left = panes.getBoundingClientRect().left
    let ratio = settings.splitRatio
    const move = (ev: PointerEvent) => {
      ratio = clampRatio((ev.clientX - left) / panes.clientWidth)
      panes.style.setProperty('--split', `${ratio * 100}%`)
    }
    const up = () => {
      divider.removeEventListener('pointermove', move)
      divider.classList.remove('dragging')
      document.body.classList.remove('resizing')
      update({ splitRatio: ratio })
    }
    divider.addEventListener('pointermove', move)
    divider.addEventListener('pointerup', up, { once: true })
    divider.addEventListener('pointercancel', up, { once: true })
  })
  // ダブルクリックで半々に戻す
  divider.addEventListener('dblclick', () => update({ splitRatio: 0.5 }))
  window.addEventListener('resize', () => panes.style.setProperty('--split', `${clampRatio(settings.splitRatio) * 100}%`))

  // ---------- 操作 ----------

  const toggleView = () => update({ viewMode: settings.viewMode === 'split' ? 'editor' : 'split' })
  const toggleVim = () => update({ vim: !settings.vim })

  async function exportPdf(): Promise<void> {
    if (editor.getDoc() !== savedContent) {
      const choice = await api.confirmUnsavedPdf()
      if (choice === 'cancel') return
      // 保存先の選択をやめたときは、PDFの書き出しもやめる
      if (choice === 'save' && !(await save())) return
    }
    // 入力のみ表示でも、プレビューと同じ描画でPDFにする
    await preview.render(editor.getDoc(), docPath)
    const p = await api.exportPdf(preview.snapshotHtml(), currentStyle().css, preview.mermaidErrors)
    if (p) toast(`PDFを書き出しました: ${p}`)
  }

  async function exportStyle(): Promise<void> {
    const s = currentStyle()
    if (await api.exportStyle(s.name, s.css)) toast(`スタイル「${s.name}」を書き出しました`)
  }

  async function importStyle(): Promise<void> {
    const name = await api.importStyle()
    if (!name) return
    userStyles = await api.listUserStyles()
    update({ styleId: `user:${name}` })
    toast(`スタイル「${name}」を読み込みました`)
  }

  btnView.addEventListener('click', toggleView)
  styleSelect.addEventListener('change', () => update({ styleId: styleSelect.value }))
  $('btn-pdf').addEventListener('click', () => void exportPdf())

  api.onMenu((cmd: MenuCommand) => {
    switch (cmd) {
      case 'save':
        return void save()
      case 'save-as':
        return void save(true)
      case 'export-pdf':
        return void exportPdf()
      case 'export-style':
        return void exportStyle()
      case 'import-style':
        return void importStyle()
      case 'toggle-view':
        return toggleView()
      case 'toggle-vim':
        return toggleVim()
    }
  })

  api.onSaveAndClose(async () => {
    if (await save()) api.closeConfirmed()
  })
  api.onSettingsChanged((s) => {
    settings = s
    applySettings()
  })
  api.onStylesChanged(() => void reloadStyles())
  docHandler = (doc) => {
    docPath = doc.path
    savedContent = doc.content
    editor.setDoc(doc.content)
    api.setDirty(false)
    scheduleRender(0)
    editor.focus()
  }

  await reloadStyles()
  if (queuedDoc) docHandler(queuedDoc)
}
