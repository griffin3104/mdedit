import { DEFAULT_SETTINGS, type AppSettings, type MenuCommand, type UserStyle } from '../../shared/api'
import { fillStyleSelect, resolveStyle } from './styleList'
import { createMonoChecker, matchesFont, toEntry, type FontEntry } from './fontList'

const SAMPLE = 'あいう 永 Abc 012 {}'

/** 「環境設定」ウィンドウ */
export async function startSettings(): Promise<void> {
  const api = window.api
  document.title = '環境設定'
  document.body.classList.add('settings')
  document.getElementById('app')!.innerHTML = `
    <form id="settings-form" onsubmit="return false">
      <fieldset>
        <legend>エディタ</legend>
        <div class="row top">
          <label for="font-filter">フォント</label>
          <div class="font-picker">
            <div class="font-tools">
              <input id="font-filter" type="search" placeholder="名前で絞り込み（例: ヒラギノ, mono）" spellcheck="false" />
              <label><input type="checkbox" id="chk-mono" checked /> 等幅のみ</label>
            </div>
            <div id="font-list" role="listbox" tabindex="0" aria-label="フォント"></div>
            <div id="font-current" class="hint"></div>
          </div>
        </div>
        <div class="row">
          <label for="font-size">文字サイズ</label>
          <span><input id="font-size" type="number" min="8" max="48" step="1" /> px</span>
        </div>
        <div class="row">
          <label for="chk-vim">Vimモード</label>
          <span><input type="checkbox" id="chk-vim" /> <label for="chk-vim" class="hint">Vimのキー操作で入力する</label></span>
        </div>
      </fieldset>
      <fieldset>
        <legend>プレビュースタイル（プレビューとPDF）</legend>
        <div class="row">
          <label for="style-select">スタイル</label>
          <select id="style-select"></select>
        </div>
        <div class="row">
          <span></span>
          <span class="buttons">
            <button id="btn-style-export" type="button" title="選択中のスタイルのCSSを書き出す">CSS書き出し…</button>
            <button id="btn-style-import" type="button" title="CSSを読み込んでスタイルに追加">CSS読み込み…</button>
          </span>
        </div>
        <p class="hint">書き出したCSSを書き換えて読み込むと、自分のスタイルとして使えます。</p>
      </fieldset>
      <p id="status" class="hint" aria-live="polite"></p>
    </form>`

  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const fontFilter = $<HTMLInputElement>('font-filter')
  const chkMono = $<HTMLInputElement>('chk-mono')
  const fontList = $('font-list')
  const fontCurrent = $('font-current')
  const fontSize = $<HTMLInputElement>('font-size')
  const chkVim = $<HTMLInputElement>('chk-vim')
  const styleSelect = $<HTMLSelectElement>('style-select')
  const status = $('status')

  let settings: AppSettings = { ...DEFAULT_SETTINGS, ...(await api.getSettings()) }
  let userStyles: UserStyle[] = await api.listUserStyles()

  const say = (msg: string) => (status.textContent = msg)

  function show(): void {
    markSelected()
    if (document.activeElement !== fontSize) fontSize.value = String(settings.fontSize)
    chkVim.checked = settings.vim
    fillStyleSelect(styleSelect, userStyles, settings.styleId)
  }

  function update(patch: Partial<AppSettings>): void {
    settings = { ...settings, ...patch }
    api.setSettings(patch)
    show()
  }

  async function exportStyle(): Promise<void> {
    const s = resolveStyle(settings.styleId, userStyles)
    if (await api.exportStyle(s.name, s.css)) say(`スタイル「${s.name}」を書き出しました`)
  }

  async function importStyle(): Promise<void> {
    const name = await api.importStyle()
    if (!name) return
    userStyles = await api.listUserStyles()
    update({ styleId: `user:${name}` })
    say(`スタイル「${name}」を読み込みました`)
  }

  // ---------- フォント一覧 ----------

  let fonts: FontEntry[] = []
  let fontsLoading = true
  const isMono = createMonoChecker()

  function row(entry: FontEntry | null): HTMLElement {
    const el = document.createElement('div')
    el.className = 'font-row'
    el.setAttribute('role', 'option')
    el.dataset.family = entry?.family ?? ''
    const name = document.createElement('span')
    name.className = 'font-name'
    name.textContent = entry ? (entry.ja ? `${entry.ja}（${entry.family}）` : entry.family) : '既定（アプリ標準の等幅フォント）'
    const sample = document.createElement('span')
    sample.className = 'font-sample'
    sample.textContent = SAMPLE
    if (entry) sample.style.fontFamily = `"${entry.family.replace(/"/g, '')}", monospace`
    else sample.style.fontFamily = 'var(--ed-font)'
    el.append(name, sample)
    return el
  }

  function renderFonts(): void {
    const q = fontFilter.value.trim()
    const list = fonts.filter((f) => matchesFont(f, q) && (!chkMono.checked || isMono(f.family)))
    const rows: HTMLElement[] = []
    if (!q) rows.push(row(null))
    // 一覧に無いフォントが設定されていても、選択中として見えるようにする
    const cur = settings.fontFamily
    if (cur && !q && !list.some((f) => f.family === cur)) rows.push(row(toEntry(cur)))
    rows.push(...list.map(row))
    if (fontsLoading || !list.length) {
      const empty = document.createElement('div')
      empty.className = 'font-empty hint'
      empty.textContent = fontsLoading ? 'フォント一覧を読み込み中…' : '該当するフォントがありません'
      rows.push(empty)
    }
    fontList.replaceChildren(...rows)
    markSelected()
  }

  function markSelected(scroll = false): void {
    const cur = settings.fontFamily
    let sel: HTMLElement | null = null
    for (const el of fontList.querySelectorAll<HTMLElement>('.font-row')) {
      const on = el.dataset.family === cur
      el.classList.toggle('selected', on)
      el.setAttribute('aria-selected', String(on))
      if (on) sel = el
    }
    const e = toEntry(cur)
    fontCurrent.textContent = `選択中: ${cur ? (e.ja ? `${e.ja}（${cur}）` : cur) : '既定'}`
    if (scroll) sel?.scrollIntoView({ block: 'nearest' })
  }

  function choose(family: string): void {
    if (family === settings.fontFamily) return
    update({ fontFamily: family })
  }

  fontList.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.font-row')
    if (el) choose(el.dataset.family ?? '')
  })
  fontList.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const rows = Array.from(fontList.querySelectorAll<HTMLElement>('.font-row'))
    const i = rows.findIndex((r) => r.classList.contains('selected'))
    const next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]
    if (next) {
      choose(next.dataset.family ?? '')
      markSelected(true)
    }
  })
  fontFilter.addEventListener('input', renderFonts)
  fontFilter.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      fontList.focus()
    }
  })
  chkMono.addEventListener('change', renderFonts)

  fontSize.addEventListener('change', () => {
    const n = Math.round(Number(fontSize.value))
    if (n >= 8 && n <= 48) update({ fontSize: n })
    else fontSize.value = String(settings.fontSize)
  })
  chkVim.addEventListener('change', () => update({ vim: chkVim.checked }))
  styleSelect.addEventListener('change', () => update({ styleId: styleSelect.value }))
  $('btn-style-export').addEventListener('click', () => void exportStyle())
  $('btn-style-import').addEventListener('click', () => void importStyle())

  api.onSettingsChanged((s) => {
    settings = s
    show()
  })
  api.onStylesChanged(async () => {
    userStyles = await api.listUserStyles()
    show()
  })
  api.onMenu((cmd: MenuCommand) => {
    if (cmd === 'export-style') void exportStyle()
    else if (cmd === 'import-style') void importStyle()
  })

  show()
  renderFonts()

  // OSのフォント一覧（取れなければ代表的なものだけ）
  let families = ['SF Mono', 'Menlo', 'Monaco', 'Consolas', 'Cascadia Code', 'BIZ UDGothic', 'Osaka-Mono', 'Source Han Code JP', 'HackGen', 'Ricty']
  try {
    if (window.queryLocalFonts) {
      const list = await window.queryLocalFonts()
      families = Array.from(new Set(list.map((f) => f.family)))
    }
  } catch {
    /* 権限がなければ既定の候補 */
  }
  fonts = families
    .filter((f) => !f.startsWith('.'))
    .map(toEntry)
    .sort((a, b) => (a.ja ? 0 : 1) - (b.ja ? 0 : 1) || (a.ja ?? a.family).localeCompare(b.ja ?? b.family, 'ja'))
  fontsLoading = false
  renderFonts()
  markSelected(true)
}
