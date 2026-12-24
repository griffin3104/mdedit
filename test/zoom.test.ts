import { describe, expect, it } from 'vitest'
import { stepZoom, validZoom, wheelZoom } from '../src/renderer/src/zoom'

describe('プレビューの倍率', () => {
  it('段の途中からは、その向きの次の段へ動く', () => {
    expect(stepZoom(1, 1)).toBe(1.1)
    expect(stepZoom(1, -1)).toBe(0.9)
    expect(stepZoom(0.7, 1)).toBe(0.75)
    expect(stepZoom(0.7, -1)).toBe(0.67)
  })
  it('上限と下限で止まる', () => {
    expect(stepZoom(3, 1)).toBe(3)
    expect(stepZoom(0.25, -1)).toBe(0.25)
    expect(wheelZoom(3, -100)).toBe(3)
    expect(wheelZoom(0.25, 100)).toBe(0.25)
  })
  it('ホイールは上で拡大、下で縮小', () => {
    expect(wheelZoom(1, -120)).toBeCloseTo(1.105, 2)
    expect(wheelZoom(1, 120)).toBeCloseTo(0.905, 2)
  })
  it('おかしな値は幅に合わせる', () => {
    expect([validZoom(1.5), validZoom(0), validZoom(99), validZoom('x'), validZoom(undefined)]).toEqual([1.5, 0, 0, 0, 0])
  })
})
