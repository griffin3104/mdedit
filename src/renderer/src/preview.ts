import katexCss from 'katex/dist/katex.min.css?inline'
import { renderMarkdown } from './markdown'
import { mermaidThemeFromCss, type MermaidThemeConfig } from './mermaidTheme'
import { assetUrl } from '../../shared/api'
import { pageMargins } from './pageMargin'
import { COVER_PREVIEW_CSS, parseFrontMatter } from './cover'
import { previousSvg, type DrawnDiagram } from './mermaidHistory'
import { keepRangeVisible, keepVisible, lineToTop, type Anchor } from './scrollMap'
import type { Caret } from './editor'

type Mermaid = typeof import('mermaid').default
let mermaidLib: Promise<Mermaid> | null = null
const loadMermaid = () => (mermaidLib ??= import('mermaid').then((m) => m.default))

let renderSeq = 0

/**
 * プレビュースタイルのCSSは Shadow DOM の中にだけ効かせ、アプリの見た目と分ける。
 * html / body / :root 向けの指定は、紙の内側（.doc）に読み替える。
 */
export function scopeCss(css: string): string {
  return css.replace(/(^|[{},\s])(html|body|:root)(?=[\s,{.:[#>~+])/g, '$1.doc')
}

/** A4の幅（CSSの mm は画面でも印刷でも同じ長さ。96dpiで約793.7px） */
const A4_WIDTH_PX = (210 / 25.4) * 96
/** 紙のまわりの余白(px) */
const GUTTER = 24

/**
 * プレビューは PDF と同じ A4 の紙として描く。
 * .page（幅210mm・@page の余白を padding に） > .doc（CSSの html/body） > .markdown-body
 * プレビュー欄が狭いときは紙ごと縮小し、1行の文字数は変えない。
 */
const BASE_CSS = `
:host { display: block; }
.sheet { box-sizing: border-box; width: max-content; min-width: 100%; padding: ${GUTTER}px; }
.page {
  box-sizing: border-box; width: 210mm; min-height: 297mm; margin: 0 auto;
  background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.25);
}
.doc { box-sizing: border-box; }
.markdown-body { box-sizing: border-box; }
/* 改ページの位置の目印（プレビューだけ。PDFには出ない） */
.markdown-body .page-break,
.markdown-body div[style*="break-before"]:empty {
  height: 0; margin: 1.5em 0; border: 0; border-top: 2px dashed rgba(74, 123, 208, .45);
}
/* 書きかけの図。直前の図を薄く残し、高さを変えずにエラーを重ねる */
.mermaid-stale > svg { opacity: .4; }
.mermaid-note { position: sticky; top: 8px; height: 0; z-index: 1; }
.mermaid-note > .mermaid-error { margin: 0 !important; max-height: 12em; overflow: auto; text-align: left; }
`

export class Preview {
  readonly host: HTMLElement
  private root: ShadowRoot
  private styleEl: HTMLStyleElement
  private body: HTMLElement
  private page: HTMLElement
  private doc: HTMLElement
  private css = ''
  private theme: MermaidThemeConfig = { theme: 'default', themeVariables: {} }
  private svgCache = new Map<string, string>()
  private drawn: DrawnDiagram[] = []
  mermaidErrors = 0
  /** 指定の倍率。0 は幅に合わせる */
  private zoom = 0

  constructor(
    host: HTMLElement,
    private handlers: { onWikilink: (name: string) => void; onZoom: (scale: number, fit: boolean) => void }
  ) {
    this.host = host
    this.root = host.attachShadow({ mode: 'open' })
    const katex = document.createElement('style')
    katex.textContent = katexCss
    this.styleEl = document.createElement('style')
    const base = document.createElement('style')
    base.textContent = BASE_CSS + COVER_PREVIEW_CSS
    const sheet = document.createElement('div')
    sheet.className = 'sheet'
    this.page = document.createElement('div')
    this.page.className = 'page'
    this.doc = document.createElement('div')
    this.doc.className = 'doc'
    this.body = document.createElement('div')
    this.body.className = 'markdown-body'
    this.doc.append(this.body)
    this.page.append(this.doc)
    sheet.append(this.page)
    this.root.append(base, katex, this.styleEl, sheet)
    new ResizeObserver(() => this.fitPage()).observe(host)
    this.root.addEventListener('click', (e) => this.onClick(e as MouseEvent))
  }

  setStyle(css: string): void {
    this.css = css
    this.styleEl.textContent = scopeCss(css)
    const margins = pageMargins(css)
    this.page.style.padding = margins.join(' ')
    ;['top', 'right', 'bottom', 'left'].forEach((side, i) => this.page.style.setProperty(`--pm-${side}`, margins[i]))
    const next = mermaidThemeFromCss(css)
    if (JSON.stringify(next) !== JSON.stringify(this.theme)) {
      this.theme = next
      this.svgCache.clear()
    }
  }

  get styleCss(): string {
    return this.css
  }

  /** 別の文書に切り替える前に呼ぶ。前の文書の図を引き継がない */
  reset(): void {
    renderSeq++
    this.drawn = []
  }

  /**
   * 描き終えてから一度に差し替える（途中で高さが縮むと、スクロール位置がずれるため）。
   * 書きかけで描けない図は、直前の図を残してエラーを重ねる。strict のときは残さない（PDF用）。
   * 途中で次の描画に追い越されたら、何も変えずに false を返す。
   */
  async render(src: string, docPath: string | null, strict = false): Promise<boolean> {
    const seq = ++renderSeq
    const out = renderMarkdown(src, {
      image: (s) => assetUrl(docPath, 'rel', s),
      embed: (n) => assetUrl(docPath, 'embed', n)
    })
    const next = document.createElement('div')
    next.innerHTML = out.html
    const nodes = Array.from(next.querySelectorAll<HTMLElement>('.mermaid[data-mermaid-id]'))
    const drawn: DrawnDiagram[] = out.mermaid.map((code) => ({ code, svg: '' }))
    let errors = 0
    if (nodes.length) {
      const mermaid = await loadMermaid()
      if (seq !== renderSeq) return false
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        suppressErrorRendering: true,
        theme: this.theme.theme as never,
        themeVariables: this.theme.themeVariables
      })
      for (const node of nodes) {
        const id = Number(node.dataset.mermaidId)
        const code = out.mermaid[id] ?? ''
        let svg = this.svgCache.get(code)
        if (!svg) {
          try {
            svg = (await mermaid.render(`mmd-${seq}-${id}`, code)).svg
            if (seq !== renderSeq) return false
            this.svgCache.set(code, svg)
          } catch (err) {
            if (seq !== renderSeq) return false
            errors++
            const last = previousSvg(this.drawn, out.mermaid, id)
            if (drawn[id]) drawn[id].svg = last
            this.showError(node, err, strict ? '' : last)
            continue
          }
        }
        if (drawn[id]) drawn[id].svg = svg
        node.innerHTML = svg
      }
      // キャッシュが膨らみすぎないように
      if (this.svgCache.size > 200) this.svgCache.clear()
    }
    this.drawn = drawn
    this.body.replaceChildren(...next.childNodes)
    this.mermaidErrors = errors
    this.syncBackground()
    return true
  }

  private showError(node: HTMLElement, err: unknown, lastSvg: string): void {
    const pre = document.createElement('pre')
    pre.className = 'mermaid-error'
    pre.textContent = `Mermaidの書き方に誤りがあります:\n${err instanceof Error ? err.message : String(err)}`
    if (!lastSvg) return node.replaceChildren(pre)
    node.classList.add('mermaid-stale')
    node.innerHTML = lastSvg
    const note = document.createElement('div')
    note.className = 'mermaid-note'
    note.append(pre)
    node.prepend(note)
  }

  /** 本文（なければ html/body）の背景色を紙全体に広げる */
  private syncBackground(): void {
    const opaque = (el: HTMLElement) => {
      const bg = getComputedStyle(el).backgroundColor
      return bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' ? bg : ''
    }
    this.page.style.background = opaque(this.body) || opaque(this.doc) || ''
  }

  /** 紙ごと拡大・縮小する（折り返し位置は変わらない）。「幅に合わせる」は、欄が紙より狭いときだけ縮める */
  private fitPage(): void {
    const avail = this.host.clientWidth - GUTTER * 2
    if (avail <= 0) return
    const z = this.zoom || Math.min(1, avail / A4_WIDTH_PX)
    this.page.style.zoom = z === 1 ? '' : String(z)
    this.handlers.onZoom(z, !this.zoom)
  }

  /** 今の実際の倍率 */
  get scale(): number {
    return Number(this.page.style.zoom) || 1
  }

  /** 倍率を変える。at（画面上の位置）にあるものは、その場に留める。省くと欄の左端が基準（中央だと行の頭が隠れる） */
  setZoom(zoom: number, at?: { x: number; y: number }): void {
    if (zoom === this.zoom) return
    const box = this.host.getBoundingClientRect()
    const x = at?.x ?? box.left
    const y = at?.y ?? box.top + this.host.clientHeight / 2
    const before = this.page.getBoundingClientRect()
    const old = this.scale
    this.zoom = zoom
    this.fitPage()
    const after = this.page.getBoundingClientRect()
    const ratio = this.scale / old
    this.host.scrollLeft += after.left + (x - before.left) * ratio - x
    this.host.scrollTop += after.top + (y - before.top) * ratio - y
  }

  /** PDF用に描画済みのHTML */
  snapshotHtml(): string {
    return this.body.innerHTML
  }

  private onClick(e: MouseEvent): void {
    const a = (e.target as HTMLElement).closest('a')
    if (!a) return
    e.preventDefault()
    const wl = a.getAttribute('data-wikilink')
    if (wl) return this.handlers.onWikilink(wl)
    const href = a.getAttribute('href') ?? ''
    if (href.startsWith('#')) {
      const id = decodeURIComponent(href.slice(1))
      this.root.getElementById(id)?.scrollIntoView({ block: 'start' })
    } else if (/^(https?:|mailto:)/.test(href)) {
      window.open(href)
    }
  }

  // ---------- スクロール連動 ----------

  private anchors(): Anchor[] {
    const base = this.contentBase()
    // 先頭の行は紙の上端に対応させる（最初の段落に合わせると、紙の上の余白が隠れる）
    let start = 0
    const head: Anchor[] = []
    // 表紙があるときは、フロントマターの次の行を本文の紙の上端に対応させる
    const cover = this.body.querySelector<HTMLElement>('.cover')
    const first = cover?.nextElementSibling
    if (cover && first) {
      start = Number(cover.dataset.endLine)
      head.push({ line: start, top: cover.getBoundingClientRect().bottom - base })
    }
    const list = Array.from(this.body.querySelectorAll<HTMLElement>('[data-line]'))
      .flatMap((el) => {
        const r = el.getBoundingClientRect()
        const at = { line: Number(el.dataset.line), top: r.top - base }
        // 図は終わりの位置も目印にする
        return el.dataset.endLine ? [at, { line: Number(el.dataset.endLine), top: r.bottom - base }] : [at]
      })
      .filter((a) => a.line > start)
      .sort((a, b) => a.line - b.line)
    return [...head, ...list]
  }

  /** スクロール位置0のときの、プレビューの中身の上端 */
  private contentBase(): number {
    return this.host.getBoundingClientRect().top - this.host.scrollTop
  }

  /** 上端の行を合わせる。caret（エディタの画面内にあるカーソル）を渡すと、その行が見えるようにずらす */
  scrollToLine(line: number, totalLines: number, caret: Caret | null = null): void {
    const list = this.anchors()
    const height = this.host.clientHeight
    let top = lineToTop(list, line, { line: totalLines, top: this.host.scrollHeight - height })
    if (caret) {
      const diagram = this.diagramAt(caret.line)
      const r = diagram?.getBoundingClientRect()
      const base = this.contentBase()
      top =
        r && r.height > 0 && r.height <= height
          ? keepRangeVisible(top, r.top - base, r.bottom - base, height)
          : keepVisible(top, (diagram && this.labelTop(diagram, caret.text)) ?? this.caretTop(list, caret, totalLines), height)
    }
    this.host.scrollTop = top
  }

  /** その行を含むMermaidの図 */
  private diagramAt(line: number): HTMLElement | null {
    const all = Array.from(this.body.querySelectorAll<HTMLElement>('.mermaid[data-end-line]'))
    return all.find((el) => Number(el.dataset.line) <= line && line < Number(el.dataset.endLine)) ?? null
  }

  /** 図の中で、その行に書いてある文字が出ている位置。見つからなければ null */
  private labelTop(diagram: HTMLElement, text: string): number | null {
    let best: Element | null = null
    let length = 1
    for (const el of diagram.querySelectorAll('svg *:not(style)')) {
      const label = el.childElementCount ? '' : (el.textContent ?? '').trim()
      if (label.length > length && text.includes(label)) {
        best = el
        length = label.length
      }
    }
    return best && best.getBoundingClientRect().top - this.contentBase()
  }

  private caretTop(list: Anchor[], caret: Caret, totalLines: number): number {
    const base = this.contentBase()
    // フロントマターの中なら、表紙に出ているその項目の位置
    const cover = this.body.querySelector<HTMLElement>('.cover')
    if (cover && caret.line < Number(cover.dataset.endLine)) {
      const key = Object.keys(parseFrontMatter(caret.text))[0]
      const item = key && cover.querySelector(`.cover-${CSS.escape(key)}`)
      if (item) return item.getBoundingClientRect().top - base
    }
    return lineToTop(list, caret.line, { line: totalLines, top: this.body.getBoundingClientRect().bottom - base })
  }

  topLine(totalLines: number): number {
    const list = this.anchors()
    const y = this.host.scrollTop
    let prev = { line: 0, top: 0 }
    let next = { line: totalLines, top: this.host.scrollHeight }
    for (const a of list) {
      if (a.top <= y) prev = a
      else {
        next = a
        break
      }
    }
    const span = Math.max(1, next.top - prev.top)
    return prev.line + ((y - prev.top) / span) * (next.line - prev.line)
  }
}
