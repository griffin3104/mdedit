import { describe, expect, it } from 'vitest'
import { coverHtml, parseFrontMatter } from '../src/renderer/src/cover'
import { renderMarkdown } from '../src/renderer/src/markdown'

const render = (s: string) => renderMarkdown(s, { image: (x) => x, embed: (x) => x }).html

describe('表紙', () => {
  it('値は書かれた文字のまま読み、引用符とコメントは外す', () => {
    const fm = parseFrontMatter('title: "A: \\"B\\""\nsub title: C#入門 # メモ\nversion: 1.0\ndate: 2026-12-19\nauthor:\ntags:\n  - x')
    expect(fm).toMatchObject({ title: 'A: "B"', subtitle: 'C#入門', version: '1.0', date: '2026-12-19', author: '' })
  })
  it('cover: true と title がそろったときだけ付く', () => {
    expect(coverHtml({ title: 'T' })).toBe('')
    expect(coverHtml({ cover: 'false', title: 'T' })).toBe('')
    expect(coverHtml({ cover: 'true' })).toBe('')
    expect(coverHtml({ cover: 'true', title: 'T' })).toContain('cover-title')
  })
  it('無い項目は出さず、版は数字で始まるときだけ Version を付ける', () => {
    const html = coverHtml({ cover: 'true', title: 'T', version: '1.0' })
    expect(html).toContain('Version </span>1.0')
    expect(html).not.toContain('cover-author')
    expect(coverHtml({ cover: 'true', title: 'T', version: '第2版' })).not.toContain('Version')
    expect(coverHtml({ cover: 'true', title: 'T' })).not.toContain('cover-foot')
  })
  it('本文の前に付き、タグはただの文字になる', () => {
    const html = render('---\ncover: true\ntitle: <b>T</b>\n---\n# 本文\n')
    expect(html.startsWith('<section')).toBe(true)
    expect(html).toContain('&lt;b&gt;T&lt;/b&gt;')
    expect(html.indexOf('</section>')).toBeLessThan(html.indexOf('<h1'))
  })
})
