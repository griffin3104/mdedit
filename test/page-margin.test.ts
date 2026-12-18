import { describe, expect, it } from 'vitest'
import { pageMargin } from '../src/renderer/src/pageMargin'

describe('pageMargin', () => {
  it('@page が無ければ既定の余白', () => {
    expect(pageMargin('.a{}')).toBe('10mm 10mm 10mm 10mm')
  })
  it('margin の省略形を上右下左に展開する', () => {
    expect(pageMargin('@page { margin: 20mm 18mm; }')).toBe('20mm 18mm 20mm 18mm')
    expect(pageMargin('@page{margin:1cm}')).toBe('1cm 1cm 1cm 1cm')
    expect(pageMargin('@page { margin: 1mm 2mm 3mm; }')).toBe('1mm 2mm 3mm 2mm')
  })
  it('個別指定と :first を区別し、コメントは無視する', () => {
    const css = '/* @page{margin:9mm} */ @page { size: A3; margin: 20mm; margin-left: 30mm } @page :first { margin: 0 }'
    expect(pageMargin(css)).toBe('20mm 20mm 20mm 30mm')
  })
})
