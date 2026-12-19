// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { TabBar, moveItem, tabLabels } from '../src/renderer/src/tabs'

describe('tabLabels', () => {
  it('ファイル名だけを出し、パスがなければ無題', () => {
    expect(tabLabels(['/a/x.md', null])).toEqual([
      { name: 'x.md', folder: '' },
      { name: '無題', folder: '' }
    ])
  })
  it('同じ名前には見分けがつくフォルダを添える', () => {
    expect(tabLabels(['/a/x.md', '/b/x.md', '/b/y.md']).map((l) => l.folder)).toEqual(['a', 'b', ''])
    expect(tabLabels(['/p/docs/x.md', '/q/docs/x.md']).map((l) => l.folder)).toEqual(['p/docs', 'q/docs'])
    expect(tabLabels(['C:\\a\\x.md', 'C:\\b\\x.md']).map((l) => l.folder)).toEqual(['a', 'b'])
  })
  it('片方がもう片方の末尾と同じでも止まる', () => {
    expect(tabLabels(['/x.md', '/a/x.md']).map((l) => l.folder)).toEqual(['', 'a'])
  })
})

it('moveItem', () => {
  expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1])
  expect(moveItem([1, 2, 3], 2, 0)).toEqual([3, 1, 2])
})

it('×は閉じるだけで、切り替えはしない', () => {
  Element.prototype.scrollIntoView = () => {}
  const h = { onSelect: vi.fn(), onClose: vi.fn(), onNew: vi.fn(), onMove: vi.fn() }
  const host = document.createElement('nav')
  const bar = new TabBar(host, h)
  bar.render([{ id: 1, path: '/a.md', dirty: false }, { id: 2, path: null, dirty: true }], 1)
  const x = host.querySelectorAll<HTMLElement>('.tab-close')[1]
  x.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
  x.click()
  expect(h.onSelect).not.toHaveBeenCalled()
  expect(h.onClose).toHaveBeenCalledWith(2)
  host.querySelectorAll<HTMLElement>('.tab-name')[1].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
  expect(h.onSelect).toHaveBeenCalledWith(2)
  expect(host.querySelectorAll('.tab.dirty')).toHaveLength(1)
})
