import { describe, expect, it } from 'vitest'
import { renderMarkdown, stripComments } from '../src/renderer/src/markdown'

const assets = {
  image: (s: string) => `mdasset://file/DOC/${s}`,
  embed: (n: string) => `mdasset://embed/${encodeURIComponent(n)}`
}
const r = (s: string) => renderMarkdown(s, assets).html

describe('Obsidian記法', () => {
  it('コールアウト', () => {
    const h = r('> [!warning] 注意して\n> 本文')
    expect(h).toContain('class="callout callout-warning"')
    expect(h).toContain('注意して')
    expect(h).toContain('本文')
    expect(h).not.toContain('[!warning]')
  })
  it('折りたたみコールアウト', () => {
    expect(r('> [!tip]- 閉じた\n> x')).toMatch(/<details[^>]*callout-tip/)
  })
  it('ハイライト', () => expect(r('a ==強調== b')).toContain('<mark>強調</mark>'))
  it('コメントは消える（コードの中は残る）', () => {
    expect(r('見える %%見えない%% 見える')).not.toContain('見えない')
    expect(stripComments('```\n%%残る%%\n```\n%%x%%')).toContain('%%残る%%')
    expect(stripComments('a\n%%\nb\n%%\nc').split('\n').length).toBe(5)
  })
  it('タグ', () => {
    expect(r('これは #todo です')).toContain('<span class="tag">#todo</span>')
    expect(r('issue #123')).not.toContain('class="tag"')
  })
  it('ウィキリンク', () => {
    const h = r('[[別ノート|表示名]]')
    expect(h).toContain('data-wikilink="別ノート"')
    expect(h).toContain('>表示名</a>')
  })
  it('埋め込み画像とサイズ', () => {
    const h = r('![[a b.png|300]]')
    expect(h).toContain('src="mdasset://embed/a%20b.png"')
    expect(h).toContain('width="300"')
  })
  it('相対画像はリゾルバを通す', () => {
    expect(r('![x](img/a.png)')).toContain('mdasset://file/DOC/img/a.png')
    expect(r('![x](https://e.com/a.png)')).toContain('https://e.com/a.png')
  })
  it('フロントマターは出さない', () => {
    expect(r('---\ntitle: 秘密\n---\n本文')).not.toContain('秘密')
  })
  it('数式', () => expect(r('$a^2$')).toContain('katex'))
  it('脚注とタスク', () => {
    expect(r('a[^1]\n\n[^1]: 注')).toContain('footnote')
    expect(r('- [x] 済')).toContain('type="checkbox"')
  })
})

describe('改ページ', () => {
  it('短い記法', () => expect(r('a\n\n<!-- pagebreak -->\n\nb')).toContain('break-before: page'))
  it('HTML直書きのstyleは残る', () =>
    expect(r('<div style="break-before:page"></div>')).toContain('style="break-before:page"'))
})

describe('サニタイズ', () => {
  it('scriptとイベント属性を除く', () => {
    const h = r('<script>alert(1)</script><img src="x.png" onerror="alert(1)">')
    expect(h).not.toContain('<script')
    expect(h).not.toContain('onerror')
  })
})

describe('Mermaid', () => {
  it('プレースホルダにソースを持つ', () => {
    const out = renderMarkdown('```mermaid\ngraph TD\nA-->B\n```', assets)
    expect(out.html).toContain('data-mermaid-id="0"')
    expect(out.mermaid).toEqual(['graph TD\nA-->B\n'])
  })
})

describe('スクロール連動', () => {
  it('ブロックに data-line', () => expect(r('# a\n\npara')).toContain('data-line="2"'))
})

import { mermaidThemeFromCss } from '../src/renderer/src/mermaidTheme'
describe('Mermaidの配色はCSSから', () => {
  it('テーマと変数', () => {
    const c = mermaidThemeFromCss(':root{ /* --mermaid-theme: forest; */ --mermaid-theme: base; --mermaid-primary-color: #f4e8d0; }')
    expect(c.theme).toBe('base')
    expect(c.themeVariables).toEqual({ primaryColor: '#f4e8d0' })
  })
  it('指定がなければ default', () => expect(mermaidThemeFromCss('').theme).toBe('default'))
})
