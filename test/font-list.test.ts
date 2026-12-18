import { describe, expect, it } from 'vitest'
import { matchesFont, toEntry } from '../src/renderer/src/fontList'

describe('fontList', () => {
  it('分かるフォントには日本語名を付ける', () => {
    expect(toEntry('Hiragino Sans')).toEqual({ family: 'Hiragino Sans', ja: 'ヒラギノ角ゴシック' })
    expect(toEntry('Menlo')).toEqual({ family: 'Menlo' })
  })
  it('英語名・日本語名の途中一致で絞り込む', () => {
    const e = toEntry('Hiragino Kaku Gothic ProN')
    expect(matchesFont(e, 'gothic pro')).toBe(true)
    expect(matchesFont(e, '角ゴ')).toBe(true)
    expect(matchesFont(e, '明朝')).toBe(false)
    expect(matchesFont(e, '')).toBe(true)
  })
})
