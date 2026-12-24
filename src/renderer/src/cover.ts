// 表紙。フロントマターに cover: true と title があるときだけ、本文の前に1ページ付ける。

export type FrontMatter = Record<string, string>

/**
 * フロントマターの「名前: 値」の行だけを、書かれた文字のまま読む。
 * YAMLとして解釈しないのは、version: 1.0 が 1 に、date が日時に化けるのを防ぐため。
 */
export function parseFrontMatter(src: string): FrontMatter {
  const out: FrontMatter = {}
  for (const line of src.split(/\r?\n/)) {
    const m = /^([A-Za-z][\w \-]*?)\s*:(?:\s+(.*))?$/.exec(line)
    if (!m) continue
    const raw = (m[2] ?? '').trim()
    const quoted = /^"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$/.exec(raw) ?? /^'((?:[^']|'')*)'\s*(?:#.*)?$/.exec(raw)
    const value = quoted
      ? raw[0] === '"'
        ? quoted[1].replace(/\\(["\\])/g, '$1')
        : quoted[1].replace(/''/g, "'")
      : raw.replace(/(^|\s)#.*$/, '').trim()
    // sub title / sub-title / sub_title も subtitle とみなす
    out[m[1].toLowerCase().replace(/[\s_-]/g, '')] = value
  }
  return out
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/** 表紙のHTML。表紙を付けないときは空文字。endLine はフロントマターの次の行（スクロール連動用） */
export function coverHtml(fm: FrontMatter, endLine = 0): string {
  if (!/^(true|yes|on)$/i.test(fm.cover ?? '') || !fm.title) return ''
  const item = (key: string) => {
    if (!fm[key]) return ''
    const label = key === 'version' && /^\d/.test(fm[key]) ? '<span class="cover-label">Version </span>' : ''
    return `<div class="cover-${key}">${label}${escapeHtml(fm[key])}</div>`
  }
  const group = (name: string, keys: string[]) => {
    const inner = keys.map(item).join('')
    return inner && `<div class="cover-${name}">${inner}</div>`
  }
  return (
    `<section class="cover" data-end-line="${endLine}">` +
    group('head', ['title', 'subtitle']) +
    group('foot', ['company', 'organization', 'author', 'date', 'version']) +
    '</section>\n'
  )
}

/**
 * 表紙がちょうどA4の1ページになるための土台（プレビューとPDFで共通）。
 * 大きさは固定。並べ方と文字は、表紙の指定がない古いユーザースタイル向けの既定値。
 */
const COVER_BASE = `
.cover {
  display: flex; flex-direction: column; justify-content: space-between;
  padding: 80mm 25mm 35mm; text-align: center;
}
.cover-title { font-size: 26pt; font-weight: bold; line-height: 1.4; }
.cover-subtitle { font-size: 14pt; margin-top: 6mm; }
.cover-foot { font-size: 12pt; line-height: 1.9; }
.markdown-body .cover {
  box-sizing: border-box !important; width: 210mm !important; height: 297mm !important;
  max-width: none !important; overflow: hidden !important;
}
`

/**
 * PDF用。表紙のページだけ余白を0にする。
 * !important が無いと、後から読み込むプレビュースタイルの @page { margin } に負けて白い縁が残る。
 */
export const COVER_PRINT_CSS = `${COVER_BASE}
@page cover { margin: 0 !important; }
.markdown-body .cover { page: cover; margin: 0 !important; break-after: page; }
`

/** プレビュー用。紙の余白（--pm-*）を打ち消して全面に広げ、下に紙と紙の隙間を描く */
export const COVER_PREVIEW_CSS = `${COVER_BASE}
.page:has(.cover:not(:last-child)) { min-height: calc(594mm + 24px); }
.markdown-body .cover {
  margin: calc(-1 * var(--pm-top)) 0 calc(24px + var(--pm-top)) calc(-1 * var(--pm-left)) !important;
  box-shadow: 0 24px 0 var(--paper-desk, #d4d4d8) !important;
}
.markdown-body .cover:last-child { margin-bottom: calc(-1 * var(--pm-bottom)) !important; box-shadow: none !important; }
`
