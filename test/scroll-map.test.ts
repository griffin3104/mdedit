import { describe, expect, it } from 'vitest'
import { previousSvg } from '../src/renderer/src/mermaidHistory'
import { keepRangeVisible, keepVisible, lineToTop } from '../src/renderer/src/scrollMap'
import { renderMarkdown } from '../src/renderer/src/markdown'

describe('スクロール連動', () => {
  it('目印のあいだは按分する', () => {
    const list = [{ line: 10, top: 1000 }, { line: 20, top: 1200 }]
    const end = { line: 30, top: 1500 }
    expect(lineToTop(list, 0, end)).toBe(0)
    expect(lineToTop(list, 5, end)).toBe(500)
    expect(lineToTop(list, 10, end)).toBe(1000)
    expect(lineToTop(list, 15, end)).toBe(1100)
    expect(lineToTop(list, 30, end)).toBe(1500)
  })
  it('編集中の行が見えているときは動かさない', () => {
    expect(keepVisible(100, 100, 800)).toBe(100)
    expect(keepVisible(100, 600, 800)).toBe(100)
  })
  it('編集中の行が外れるときは、見えるところまで動かす', () => {
    expect(keepVisible(0, 1200, 800)).toBe(600)
    expect(keepVisible(500, 300, 800)).toBe(300)
  })
  it('表紙にフロントマターの次の行番号が付く', () => {
    const html = renderMarkdown('---\ncover: true\ntitle: T\n---\n# 本文\n', { image: (x) => x, embed: (x) => x }).html
    expect(html).toContain('data-end-line="4"')
    expect(html).toContain('data-line="4"')
  })
  it('図を編集中は、図の全体が入るところまで動かす', () => {
    expect(keepRangeVisible(0, 300, 700, 800)).toBe(0)
    expect(keepRangeVisible(0, 600, 1000, 800)).toBe(200)
    expect(keepRangeVisible(700, 600, 1000, 800)).toBe(600)
  })
})

describe('書きかけの図の代わりに出す直前の図', () => {
  const before = ['a', 'b', 'c'].map((code) => ({ code, svg: code.toUpperCase() }))
  it('書き換えた図には、その図の直前のものを出す', () => {
    expect(previousSvg(before, ['a', 'b!', 'c'], 1)).toBe('B')
  })
  it('図が増減しても、別の図は出さない', () => {
    expect(previousSvg(before, ['a', 'new', 'b', 'c'], 1)).toBe('')
    expect(previousSvg(before, ['a', 'c!'], 1)).toBe('B')
    expect(previousSvg(before, ['b', 'c'], 1)).toBe('C')
    expect(previousSvg([], ['x'], 0)).toBe('')
  })
})
