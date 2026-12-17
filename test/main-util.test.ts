import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { findEmbed, stripPageSize, safeStyleName } from '../src/main/util'

const rd = (p: string) => readdirSync(p, { withFileTypes: true })

describe('A4固定', () => {
  it('@page の size だけ消して margin は残す', () => {
    const out = stripPageSize('@page { size: letter; margin: 10mm } .size { size: 1 }')
    expect(out).not.toMatch(/size:\s*letter/)
    expect(out).toContain('margin: 10mm')
    expect(out).toContain('.size { size: 1 }')
  })
})

describe('埋め込み画像の検索', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mdedit-'))
  mkdirSync(path.join(dir, 'attachments', 'deep'), { recursive: true })
  writeFileSync(path.join(dir, 'top.png'), '')
  writeFileSync(path.join(dir, 'attachments', 'a.png'), '')
  writeFileSync(path.join(dir, 'attachments', 'deep', 'top.png'), '')
  it('同じフォルダが優先', () => expect(findEmbed(dir, 'top.png', rd)).toBe(path.join(dir, 'top.png')))
  it('サブフォルダも探す', () => expect(findEmbed(dir, 'a.png', rd)).toBe(path.join(dir, 'attachments', 'a.png')))
  it('パス付き指定', () =>
    expect(findEmbed(dir, 'attachments/deep/top.png', rd)).toBe(path.join(dir, 'attachments', 'deep', 'top.png')))
  it('なければ null', () => expect(findEmbed(dir, 'none.png', rd)).toBeNull())
})

it('スタイル名の無害化', () => expect(safeStyleName('a/b:c')).toBe('a_b_c'))
