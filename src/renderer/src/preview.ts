import katexCss from 'katex/dist/katex.min.css?inline'
import { renderMarkdown } from './markdown'
import { mermaidThemeFromCss, type MermaidThemeConfig } from './mermaidTheme'
import { assetUrl } from '../../shared/api'

type Mermaid = typeof import('mermaid').default
let mermaidLib: Promise<Mermaid> | null = null
const loadMermaid = () => (mermaidLib ??= import('mermaid').then((m) => m.default))

let renderSeq = 0

/**
 * プレビュースタイルのCSSは Shadow DOM の中にだけ効かせ、アプリの見た目と分ける。
 * html / body / :root 向けの指定は、プレビュー領域（:host）に読み替える。
 */
export function scopeCss(css: string): string {
  return css.replace(/(^|[{},\s])(html|body|:root)(?=[\s,{.:[#>~+])/g, '$1:host')
}

export class Preview {
  readonly host: HTMLElement
  private root: ShadowRoot
  private styleEl: HTMLStyleElement
  private body: HTMLElement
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
    // プレビューにだけ付ける余白（PDFには付かない。PDFの余白は CSS の @page margin が決める）
    base.textContent =
      ':host{display:block;padding:40px 48px;box-sizing:border-box} .markdown-body{box-sizing:border-box}'
    this.body = document.createElement('div')
    this.body.className = 'markdown-body'
    this.root.append(base, katex, this.styleEl, this.body)
    this.root.addEventListener('click', (e) => this.onClick(e as MouseEvent))
  }

  setStyle(css: string): void {
    this.css = css
    this.styleEl.textContent = scopeCss(css)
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

  /** 本文の背景色をプレビュー領域全体に広げる */
  private syncBackground(): void {
    const bg = getComputedStyle(this.body).backgroundColor
    this.host.style.background = bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : ''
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

  private anchors(): Array<{ line: number; top: number }> {
    const base = this.host.getBoundingClientRect().top - this.host.scrollTop
    return Array.from(this.body.querySelectorAll<HTMLElement>('[data-line]'))
      .map((el) => ({ line: Number(el.dataset.line), top: el.getBoundingClientRect().top - base }))
      .sort((a, b) => a.line - b.line)
  }

  scrollToLine(line: number, totalLines: number): void {
    const list = this.anchors()
    const end = { line: totalLines, top: this.host.scrollHeight - this.host.clientHeight }
    let prev = { line: 0, top: 0 }
    let next = end
    for (const a of list) {
      if (a.line <= line) prev = a
      else {
        next = a
        break
      }
    }
    const span = Math.max(1, next.line - prev.line)
    this.host.scrollTop = prev.top + ((line - prev.line) / span) * (next.top - prev.top)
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
