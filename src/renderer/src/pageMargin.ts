/** @page に margin が無いときの余白（Electron の printToPDF の既定と同じ約1cm） */
export const DEFAULT_PAGE_MARGIN = '10mm'

/**
 * CSSの @page（:first などの擬似クラス付きは除く）から余白を読み取り、
 * [上, 右, 下, 左] の順で返す。
 */
export function pageMargins(css: string): string[] {
  const sides = [DEFAULT_PAGE_MARGIN, DEFAULT_PAGE_MARGIN, DEFAULT_PAGE_MARGIN, DEFAULT_PAGE_MARGIN]
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const blocks = noComments.matchAll(/@page\s*([^{]*)\{([^}]*)\}/g)
  for (const [, selector, body] of blocks) {
    if (selector.trim() !== '') continue
    for (const decl of body.split(';')) {
      const m = decl.match(/^\s*(margin(?:-(top|right|bottom|left))?)\s*:\s*(.+?)\s*(!important)?\s*$/i)
      if (!m) continue
      const value = m[3]
      const side = m[2]?.toLowerCase()
      if (side) {
        sides[['top', 'right', 'bottom', 'left'].indexOf(side)] = value
      } else {
        const v = value.split(/\s+/)
        const [t, r = t, b = t, l = r] = v
        sides.splice(0, 4, t, r, b, l)
      }
    }
  }
  return sides
}

/** CSS の padding に使える「上 右 下 左」の文字列 */
export const pageMargin = (css: string): string => pageMargins(css).join(' ')
