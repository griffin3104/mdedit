import katexCss from 'katex/dist/katex.min.css?inline'
import { renderMarkdown } from './markdown'
import { mermaidThemeFromCss, type MermaidThemeConfig } from './mermaidTheme'
import { assetUrl } from '../../shared/api'
import { pageMargins } from './pageMargin'
import { COVER_PREVIEW_CSS, parseFrontMatter } from './cover'
import { keepVisible, lineToTop, type Anchor } from './scrollMap'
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
.sheet { padding: ${GUTTER}px; }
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
  mermaidErrors = 0

  constructor(
    host: HTMLElement,
    private handlers: { onWikilink: (name: string) => void }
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

  async render(src: string, docPath: string | null): Promise<void> {
    const seq = ++renderSeq
    const out = renderMarkdown(src, {
      image: (s) => assetUrl(docPath, 'rel', s),
      embed: (n) => assetUrl(docPath, 'embed', n)
    })
    this.body.innerHTML = out.html
    const nodes = Array.from(this.body.querySelectorAll<HTMLElement>('.mermaid[data-mermaid-id]'))
    let errors = 0
    if (nodes.length) {
      const mermaid = await loadMermaid()
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: this.theme.theme as never,
        themeVariables: this.theme.themeVariables
      })
      for (const node of nodes) {
        const code = out.mermaid[Number(node.dataset.mermaidId)] ?? ''
        const key = code
        let svg = this.svgCache.get(key)
        if (!svg) {
          try {
            svg = (await mermaid.render(`mmd-${seq}-${node.dataset.mermaidId}`, code)).svg
            this.svgCache.set(key, svg)
          } catch (err) {
            errors++
            if (seq !== renderSeq) return
            const pre = document.createElement('pre')
            pre.className = 'mermaid-error'
            pre.textContent = `Mermaidの書き方に誤りがあります:\n${err instanceof Error ? err.message : String(err)}`
            node.replaceChildren(pre)
            continue
          }
        }
        if (seq !== renderSeq) return
        node.innerHTML = svg
      }
      // キャッシュが膨らみすぎないように
      if (this.svgCache.size > 200) this.svgCache.clear()
    }
    this.mermaidErrors = errors
    this.syncBackground()
  }

  /** 本文（なければ html/body）の背景色を紙全体に広げる */
  private syncBackground(): void {
    const opaque = (el: HTMLElement) => {
      const bg = getComputedStyle(el).backgroundColor
      return bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' ? bg : ''
    }
    this.page.style.background = opaque(this.body) || opaque(this.doc) || ''
  }

  /** プレビュー欄が紙より狭いときは紙ごと縮小する（折り返し位置は変わらない） */
  private fitPage(): void {
    const avail = this.host.clientWidth - GUTTER * 2
    if (avail <= 0) return
    const z = Math.min(1, avail / A4_WIDTH_PX)
    this.page.style.zoom = z < 1 ? String(z) : ''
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
      .map((el) => ({ line: Number(el.dataset.line), top: el.getBoundingClientRect().top - base }))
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
    if (caret) top = keepVisible(top, this.caretTop(list, caret, totalLines), height)
    this.host.scrollTop = top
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
