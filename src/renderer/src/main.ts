import katexCss from 'katex/dist/katex.min.css?inline'
import { Editor, type EditorSnapshot } from './editor'
import { TabBar, moveItem } from './tabs'
import { Preview } from './preview'
import { COVER_PRINT_CSS } from './cover'
import { fillStyleSelect, resolveStyle } from './styleList'
import { stepZoom, validZoom, wheelZoom } from './zoom'
import { startSettings } from './settingsWindow'
import { DEFAULT_SETTINGS, type AppSettings, type LoadedDocument, type MenuCommand, type UserStyle } from '../../shared/api'

const api = window.api

// 起動直後に届くドキュメントを取りこぼさないよう、先に受け口を用意する
let docHandler: ((doc: LoadedDocument) => void) | null = null
const queuedDocs: LoadedDocument[] = []
if (location.hash === '') {
  api.onLoadDocument((doc) => (docHandler ? docHandler(doc) : void queuedDocs.push(doc)))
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

interface Tab {
  id: number
  path: string | null
  savedContent: string
  dirty: boolean
  /** 裏にいる間の状態。前に出ているタブの最新の内容はエディタが持つ */
  snapshot: EditorSnapshot
}

async function startEditor(): Promise<void> {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const panes = $('panes')
  const btnView = $<HTMLButtonElement>('btn-view')
  const styleSelect = $<HTMLSelectElement>('style-select')
  const toastEl = $('toast')

  let settings: AppSettings = { ...DEFAULT_SETTINGS, ...(await api.getSettings()) }
  let userStyles: UserStyle[] = []
  let tabs: Tab[] = []
  let active: Tab | null = null
  /** 閉じる確認の最中。重ねて閉じようとしても無視する */
  let closing = false
  /** タブを切り替えて、プレビューが描き終わるまで。プレビュー側のスクロールを無視する */
  let switching = false
  let renderTimer: number | undefined
  let scrollSource: 'editor' | 'preview' | null = null
  let scrollTimer: number | undefined
  let caretFrame = 0

  const toast = (msg: string) => {
    toastEl.textContent = msg
    toastEl.hidden = false
    clearTimeout((toast as any).t)
    ;(toast as any).t = setTimeout(() => (toastEl.hidden = true), 2500)
  }

  const contentOf = (tab: Tab) => (tab === active ? editor.getDoc() : tab.snapshot.state.doc.toString())

  const refreshDirty = (tab: Tab, force = false): void => {
    const dirty = contentOf(tab) !== tab.savedContent
    if (dirty === tab.dirty && !force) return
    tab.dirty = dirty
    api.setDirty(tab.id, dirty)
    drawTabs()
  }

  const save = async (tab = active, saveAs = false): Promise<boolean> => {
    if (!tab) return false
    const content = contentOf(tab)
    const p = await api.saveDocument(tab.id, content, saveAs)
    if (!p) return false
    const moved = p !== tab.path
    tab.path = p
    tab.savedContent = content
    refreshDirty(tab, true)
    // 保存先が決まると画像の読み込み元も決まるので、描き直す
    if (moved && tab === active) scheduleRender(0)
    toast('保存しました')
    return true
  }

  const editor = new Editor({
    parent: $('editor-pane'),
    onChange: () => {
      if (active) refreshDirty(active)
      scheduleRender()
    },
    onScroll: () => syncScroll('editor'),
    onCaretMove: () => {
      // エディタの更新が終わって、位置を測れるようになってから
      cancelAnimationFrame(caretFrame)
      caretFrame = requestAnimationFrame(() => syncScroll('editor'))
    },
    onSave: () => void save(),
    onClose: (force) => void closeTab(active, force),
    onSaveAndClose: async () => {
      const tab = active
      if (tab && (await save(tab))) await closeTab(tab)
    },
    onNewTab: () => api.newTab(),
    onStepTab: (step) => stepTab(step)
  })

  const preview = new Preview($('preview-pane'), {
    onWikilink: async (name) => {
      if (!active?.path) return toast('ウィキリンクを開くには、先にファイルを保存してください')
      if (!(await api.openWikilink(active.id, name))) toast(`「${name}.md」が同じフォルダに見つかりません`)
    },
    onZoom: (scale, fit) => {
      $('btn-zoom-value').textContent = `${Math.round(scale * 100)}%`
      $('btn-zoom-fit').setAttribute('aria-pressed', String(fit))
    }
  })
  preview.host.addEventListener('scroll', () => syncScroll('preview'))

  // ---------- プレビューの倍率 ----------

  let zoomTimer: number | undefined

  /** at はマウスの位置。省くと、編集中の行に合わせ直す */
  function zoomPreview(zoom: number, at?: { x: number; y: number }): void {
    if (settings.viewMode !== 'split') return
    settings = { ...settings, previewZoom: zoom }
    // 倍率を変えたことによるスクロールで、エディタを動かさない
    scrollSource = 'editor'
    clearTimeout(scrollTimer)
    scrollTimer = window.setTimeout(() => (scrollSource = null), 120)
    preview.setZoom(zoom, at)
    if (!at) syncScroll('editor', true)
    // ピンチ中に何度も保存しない
    clearTimeout(zoomTimer)
    zoomTimer = window.setTimeout(() => api.setSettings({ previewZoom: zoom }), 300)
  }

  const zoomStep = (dir: 1 | -1) => zoomPreview(stepZoom(preview.scale, dir))

  // トラックパッドのピンチは ctrlKey 付きの wheel として届く
  preview.host.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !(api.platform === 'darwin' && e.metaKey)) return
      e.preventDefault()
      if (e.deltaY) zoomPreview(wheelZoom(preview.scale, e.deltaY), { x: e.clientX, y: e.clientY })
    },
    { passive: false }
  )

  // キーの位置で見る。＋ は配列によって = か ; のキーにあり、Alt を押すと文字も変わるため
  window.addEventListener(
    'keydown',
    (e) => {
      const mod = api.platform === 'darwin' ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
      if (!mod || !e.altKey) return
      if (['Equal', 'Semicolon', 'NumpadAdd'].includes(e.code)) zoomStep(1)
      else if (['Minus', 'NumpadSubtract'].includes(e.code)) zoomStep(-1)
      else if (['Digit0', 'Numpad0'].includes(e.code)) zoomPreview(0)
      else return
      e.preventDefault()
      e.stopPropagation()
    },
    true
  )

  $('btn-zoom-out').addEventListener('click', () => zoomStep(-1))
  $('btn-zoom-in').addEventListener('click', () => zoomStep(1))
  $('btn-zoom-value').addEventListener('click', () => zoomPreview(1))
  $('btn-zoom-fit').addEventListener('click', () => zoomPreview(0))

  // ---------- タブ ----------

  const tabBar = new TabBar($('tabbar'), {
    onSelect: (id) => activateId(id),
    onClose: (id) => void closeTab(tabs.find((t) => t.id === id) ?? null),
    onNew: () => api.newTab(),
    onMove: (from, to) => {
      tabs = moveItem(tabs, from, to)
      drawTabs()
    }
  })

  function drawTabs(): void {
    tabBar.render(tabs, active?.id ?? -1)
  }

  function activate(tab: Tab): void {
    if (tab !== active) {
      if (active) active.snapshot = editor.snapshot()
      show(tab)
    }
    editor.focus()
  }

  function activateId(id: number): void {
    const tab = tabs.find((t) => t.id === id)
    if (tab) activate(tab)
  }

  /** tab の控えをエディタに出す（今の内容は控えない） */
  function show(tab: Tab): void {
    active = tab
    switching = true
    preview.reset()
    editor.restore(tab.snapshot)
    api.tabActivated(tab.id)
    drawTabs()
    scheduleRender(0)
  }

  function stepTab(step: 1 | -1): void {
    if (!active || tabs.length < 2) return
    activate(tabs[(tabs.indexOf(active) + step + tabs.length) % tabs.length])
  }

  /** 未保存なら確認する。閉じてよければ true */
  async function confirmTab(tab: Tab): Promise<boolean> {
    if (!tab.dirty) return true
    activate(tab)
    const choice = await api.confirmCloseTab(tab.id)
    if (choice === 'cancel') return false
    return choice === 'skip' || (await save(tab))
  }

  async function closeTab(tab: Tab | null, force = false): Promise<void> {
    if (!tab || closing || !tabs.includes(tab)) return
    closing = true
    try {
      if (!force && !(await confirmTab(tab))) return
      const i = tabs.indexOf(tab)
      tabs = tabs.filter((t) => t !== tab)
      if (tab === active && tabs.length) {
        show(tabs[Math.min(i, tabs.length - 1)])
        editor.focus()
      }
      drawTabs()
      api.tabClosed(tab.id)
    } finally {
      closing = false
    }
  }

  // ウィンドウを閉じる前に、未保存のタブを順に確認する
  api.onCloseRequest(async () => {
    if (closing) return api.closeResult(false)
    closing = true
    let ok = true
    try {
      for (const tab of [...tabs]) {
        if (!(await confirmTab(tab))) {
          ok = false
          break
        }
      }
    } finally {
      closing = false
      api.closeResult(ok)
    }
  })
  api.onActivateTab(activateId)

  // Ctrl/⌘+1〜8 でその番号のタブ、9 で最後のタブ
  window.addEventListener(
    'keydown',
    (e) => {
      const mod = api.platform === 'darwin' ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
      if (!mod || e.altKey || e.shiftKey || !/^[1-9]$/.test(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      const tab = e.key === '9' ? tabs[tabs.length - 1] : tabs[Number(e.key) - 1]
      if (tab) activate(tab)
    },
    true
  )

  function scheduleRender(delay = 150): void {
    clearTimeout(renderTimer)
    if (settings.viewMode !== 'split') {
      switching = false
      return
    }
    renderTimer = window.setTimeout(async () => {
      const tab = active
      try {
        await preview.render(editor.getDoc(), tab?.path ?? null)
        // 描いている間に別のタブへ移っていたら、そちらの描画に任せる
        if (tab === active) syncScroll('editor', true)
      } finally {
        if (tab === active) switching = false
      }
    }, delay)
  }

  function syncScroll(from: 'editor' | 'preview', force = false): void {
    if (settings.viewMode !== 'split') return
    if (switching && !force) return
    if (!force && scrollSource && scrollSource !== from) return
    scrollSource = from
    clearTimeout(scrollTimer)
    scrollTimer = window.setTimeout(() => (scrollSource = null), 120)
    const total = editor.view.state.doc.lines
    if (from === 'editor') preview.scrollToLine(editor.topLine(), total, editor.caret())
    else editor.scrollToLine(preview.topLine(total))
  }

  // ---------- 設定の反映 ----------

  const currentStyle = () => resolveStyle(settings.styleId, userStyles)

  function applySettings(): void {
    panes.className = settings.viewMode
    panes.style.setProperty('--split', `${clampRatio(settings.splitRatio) * 100}%`)
    btnView.textContent = settings.viewMode === 'split' ? '並べて表示' : '入力のみ'
    $('zoom-group').style.visibility = settings.viewMode === 'split' ? '' : 'hidden'
    preview.setZoom(validZoom(settings.previewZoom))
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
    const tab = active
    if (!tab) return
    if (tab.dirty) {
      const choice = await api.confirmUnsavedPdf(tab.id)
      if (choice === 'cancel') return
      // 保存先の選択をやめたときは、PDFの書き出しもやめる
      if (choice === 'save' && !(await save(tab))) return
    }
    // 入力のみ表示でも、プレビューと同じ描画でPDFにする
    activate(tab)
    clearTimeout(renderTimer)
    // 途中で別の描画に追い越されたら、描き直す
    while (!(await preview.render(editor.getDoc(), tab.path, true)) && tab === active);
    switching = false
    if (tab !== active) return toast('タブが切り替わったため、PDFの書き出しをやめました')
    const p = await api.exportPdf(tab.id, preview.snapshotHtml(), currentStyle().css, preview.mermaidErrors)
    // 書きかけの図があれば、画面には直前の図を戻す
    if (preview.mermaidErrors) scheduleRender(0)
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
        return void save(active, true)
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
      case 'preview-zoom-in':
        return zoomStep(1)
      case 'preview-zoom-out':
        return zoomStep(-1)
      case 'preview-zoom-fit':
        return zoomPreview(0)
      case 'close-tab':
        return void closeTab(active)
      case 'next-tab':
        return stepTab(1)
      case 'prev-tab':
        return stepTab(-1)
    }
  })

  api.onSettingsChanged((s) => {
    settings = s
    applySettings()
  })
  api.onStylesChanged(() => void reloadStyles())
  docHandler = (doc) => {
    const existing = tabs.find((t) => t.id === doc.tabId)
    const tab: Tab = existing ?? { id: doc.tabId, path: null, savedContent: '', dirty: false, snapshot: editor.newSnapshot('') }
    if (!existing) tabs = [...tabs, tab]
    if (active && active !== tab) active.snapshot = editor.snapshot()
    tab.path = doc.path
    tab.snapshot = editor.newSnapshot(doc.content)
    // 改行コードはエディタが \n にそろえるので、比べる相手もエディタを通した内容にする
    tab.savedContent = tab.snapshot.state.doc.toString()
    tab.dirty = false
    api.setDirty(tab.id, false)
    show(tab)
    editor.focus()
  }

  await reloadStyles()
  queuedDocs.splice(0).forEach((doc) => docHandler!(doc))
}
