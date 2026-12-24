// Markdown → 安全なHTML。Obsidianの記法に合わせる（CONTEXT.md「記法」）。
import MarkdownIt from 'markdown-it'
import type { StateInline, Token } from 'markdown-it'
import footnote from 'markdown-it-footnote'
import taskLists from 'markdown-it-task-lists'
import frontMatter from 'markdown-it-front-matter'
import katex from '@vscode/markdown-it-katex'
import hljs from 'highlight.js/lib/common'
import DOMPurify from 'dompurify'
import { coverHtml, parseFrontMatter } from './cover'

export interface AssetResolver {
  /** 相対パスの画像 → 表示用URL */
  image(src: string): string
  /** ![[name]] の埋め込み画像 → 表示用URL */
  embed(name: string): string
}

const PAGEBREAK_RE = /^\s*<!--\s*pagebreak\s*-->\s*$/i
const PAGEBREAK_HTML = '<div class="page-break" style="break-before: page"></div>'
const IMAGE_EXT = /\.(png|jpe?g|gif|svg|webp|bmp|avif)$/i

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/** コードフェンスの外にある %% コメント %% を取り除く（行数は保つ） */
export function stripComments(src: string): string {
  const parts = src.split(/(^ {0,3}(?:```|~~~)[^\n]*\n[\s\S]*?(?:^ {0,3}(?:```|~~~)[ \t]*$|(?![\s\S])))/m)
  return parts
    .map((p, i) => (i % 2 === 1 ? p : p.replace(/%%[\s\S]*?%%/g, (m) => m.replace(/[^\n]/g, ''))))
    .join('')
}

function highlightRule(state: StateInline, silent: boolean): boolean {
  const start = state.pos
  if (state.src.charCodeAt(start) !== 0x3d || state.src.charCodeAt(start + 1) !== 0x3d) return false
  const end = state.src.indexOf('==', start + 2)
  if (end < 0 || end === start + 2) return false
  if (!silent) {
    state.push('mark_open', 'mark', 1)
    const oldMax = state.posMax
    state.pos = start + 2
    state.posMax = end
    state.md.inline.tokenize(state)
    state.posMax = oldMax
    state.push('mark_close', 'mark', -1)
  }
  state.pos = end + 2
  return true
}

function wikiRule(state: StateInline, silent: boolean): boolean {
  const src = state.src
  let pos = state.pos
  const embed = src.charCodeAt(pos) === 0x21 /* ! */
  if (embed) pos++
  if (!src.startsWith('[[', pos)) return false
  const end = src.indexOf(']]', pos + 2)
  if (end < 0) return false
  const inner = src.slice(pos + 2, end)
  if (!inner || inner.includes('\n')) return false
  if (!silent) {
    const [target, alias] = splitPipe(inner)
    const t = state.push(embed ? 'wiki_embed' : 'wikilink', '', 0)
    t.meta = { target, alias }
  }
  state.pos = end + 2
  return true
}

function splitPipe(s: string): [string, string | undefined] {
  const i = s.indexOf('|')
  return i < 0 ? [s.trim(), undefined] : [s.slice(0, i).trim(), s.slice(i + 1).trim()]
}

const TAG_RE = /^#([\p{L}\p{N}_\-/]+)/u
function tagRule(state: StateInline, silent: boolean): boolean {
  const pos = state.pos
  if (state.src.charCodeAt(pos) !== 0x23) return false
  if (pos > 0 && !/\s/.test(state.src[pos - 1])) return false
  const m = TAG_RE.exec(state.src.slice(pos))
  if (!m || /^[\d/]+$/.test(m[1])) return false
  if (!silent) state.push('tag', '', 0).content = m[1]
  state.pos += m[0].length
  return true
}

/** > [!type]± タイトル を コールアウトに変える */
function calloutRule(state: { tokens: Token[] }): void {
  const tokens = state.tokens
  const stack: Token[] = []
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.type === 'blockquote_open') {
      stack.push(t)
      const inline = tokens[i + 2]
      if (tokens[i + 1]?.type !== 'paragraph_open' || inline?.type !== 'inline') continue
      const m = /^\[!([\w-]+)\]([+-]?)[ \t]*([^\n]*)\n?/.exec(inline.content)
      if (!m) continue
      const type = m[1].toLowerCase()
      t.meta = { callout: type, fold: m[2], title: m[3] || type.charAt(0).toUpperCase() + type.slice(1) }
      inline.content = inline.content.slice(m[0].length)
      inline.children = []
      if (!inline.content.trim()) {
        tokens[i + 1].hidden = true
        tokens[i + 3].hidden = true
      }
    } else if (t.type === 'blockquote_close') {
      const open = stack.pop()
      if (open?.meta?.callout) t.meta = { ...open.meta }
    }
  }
}

export function createMarkdown(assets: AssetResolver, onFrontMatter: (src: string) => void = () => {}) {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    breaks: false,
    highlight(code, lang) {
      if (lang && hljs.getLanguage(lang)) {
        try {
          return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
        } catch {
          /* fallthrough */
        }
      }
      return ''
    }
  })
    .use(footnote)
    .use(taskLists, { enabled: false })
    .use(frontMatter, onFrontMatter)
    .use(katex)

  md.inline.ruler.before('emphasis', 'highlight', highlightRule)
  md.inline.ruler.before('link', 'wikilink', wikiRule)
  md.inline.ruler.push('tag', tagRule)
  md.core.ruler.after('block', 'callout', calloutRule)

  // ソース行を data-line として付ける（スクロール連動用）
  md.core.ruler.push('source_line', (state) => {
    for (const t of state.tokens) {
      if (t.map && t.nesting === 1 && t.level === 0) t.attrSet('data-line', String(t.map[0]))
    }
  })

  const r = md.renderer.rules
  r.mark_open = () => '<mark>'
  r.mark_close = () => '</mark>'
  r.tag = (tokens, idx) => `<span class="tag">#${escapeHtml(tokens[idx].content)}</span>`
  r.wikilink = (tokens, idx) => {
    const { target, alias } = tokens[idx].meta as { target: string; alias?: string }
    return `<a class="wikilink" href="#" data-wikilink="${escapeHtml(target)}">${escapeHtml(alias ?? target)}</a>`
  }
  r.wiki_embed = (tokens, idx) => {
    const { target, alias } = tokens[idx].meta as { target: string; alias?: string }
    if (!IMAGE_EXT.test(target)) {
      return `<span class="embed-unsupported">![[${escapeHtml(target)}]]</span>`
    }
    let size = ''
    if (alias && /^\d+(x\d+)?$/.test(alias)) {
      const [w, h] = alias.split('x')
      size = ` width="${w}"` + (h ? ` height="${h}"` : '')
    }
    const alt = alias && !size ? alias : target
    return `<img src="${escapeHtml(assets.embed(target))}" alt="${escapeHtml(alt)}"${size}>`
  }

  const defaultImage = r.image!
  r.image = (tokens, idx, opts, env, self) => {
    const t = tokens[idx]
    const src = String(t.attrGet('src') ?? '')
    if (src && !/^[a-z][a-z0-9+.-]*:/i.test(src) && !src.startsWith('//')) t.attrSet('src', assets.image(src))
    return defaultImage(tokens, idx, opts, env, self)
  }

  const defaultFence = r.fence!
  r.fence = (tokens, idx, opts, env, self) => {
    const t = tokens[idx]
    if (t.info.trim().split(/\s+/)[0] === 'mermaid') {
      const line = t.map ? ` data-line="${t.map[0]}" data-end-line="${t.map[1]}"` : ''
      const list: string[] = ((env as { mermaid?: string[] }).mermaid ??= [])
      list.push(t.content)
      return `<div class="mermaid"${line} data-mermaid-id="${list.length - 1}"></div>\n`
    }
    return defaultFence(tokens, idx, opts, env, self)
  }

  const defaultHtmlBlock = r.html_block!
  r.html_block = (tokens, idx, opts, env, self) =>
    PAGEBREAK_RE.test(tokens[idx].content) ? PAGEBREAK_HTML + '\n' : defaultHtmlBlock(tokens, idx, opts, env, self)
  const defaultHtmlInline = r.html_inline!
  r.html_inline = (tokens, idx, opts, env, self) =>
    PAGEBREAK_RE.test(tokens[idx].content) ? PAGEBREAK_HTML : defaultHtmlInline(tokens, idx, opts, env, self)

  const defaultBqOpen = r.blockquote_open ?? ((tk, i, o, _e, s) => s.renderToken(tk, i, o))
  const defaultBqClose = r.blockquote_close ?? ((tk, i, o, _e, s) => s.renderToken(tk, i, o))
  r.blockquote_open = (tokens, idx, opts, env, self) => {
    const m = tokens[idx].meta as { callout?: string; fold: string; title: string } | null
    if (!m?.callout) return defaultBqOpen(tokens, idx, opts, env, self)
    const line = tokens[idx].attrGet('data-line')
    const lineAttr = line ? ` data-line="${line}"` : ''
    const cls = `callout callout-${escapeHtml(m.callout)}`
    const title = md.renderInline(m.title)
    if (m.fold) {
      return `<details class="${cls}" data-callout="${escapeHtml(m.callout)}"${lineAttr}${m.fold === '+' ? ' open' : ''}><summary class="callout-title">${title}</summary><div class="callout-content">\n`
    }
    return `<div class="${cls}" data-callout="${escapeHtml(m.callout)}"${lineAttr}><div class="callout-title">${title}</div><div class="callout-content">\n`
  }
  r.blockquote_close = (tokens, idx, opts, env, self) => {
    const m = tokens[idx].meta as { fold?: string; callout?: string } | null
    if (!m?.callout) return defaultBqClose(tokens, idx, opts, env, self)
    return m.fold ? '</div></details>\n' : '</div></div>\n'
  }

  return md
}

let purifier: ReturnType<typeof DOMPurify> | null = null
function getPurifier(): ReturnType<typeof DOMPurify> {
  if (!purifier) {
    purifier = DOMPurify(window)
  }
  return purifier
}

export interface Rendered {
  html: string
  /** Mermaidブロックのソース。HTML中の data-mermaid-id が添字 */
  mermaid: string[]
}

/** Markdownを描画し、スクリプトやイベント属性を除いたHTMLを返す */
export function renderMarkdown(src: string, assets: AssetResolver): Rendered {
  const env: { mermaid?: string[] } = {}
  let cover = ''
  const body = createMarkdown(assets, (fm) => (cover = coverHtml(parseFrontMatter(fm), fm.split('\n').length + 2))).render(stripComments(src), env)
  const raw = cover + body
  const html = getPurifier().sanitize(raw, {
    ADD_ATTR: ['data-line', 'data-end-line', 'data-wikilink', 'data-mermaid-id', 'data-callout', 'open', 'target'],
    ADD_TAGS: ['details', 'summary'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|mdasset|data):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'base', 'meta', 'link']
  })
  return { html, mermaid: env.mermaid ?? [] }
}
