/** 直前に描いた図。svg は最後に正しく描けたもの */
export interface DrawnDiagram {
  code: string
  svg: string
}

/**
 * 書きかけで描けない図の代わりに出す、直前の図を探す。
 * 図が増減しても別の図を出さないよう、前後の変わっていない図を除いた残りどうしを順に対応させる。
 */
export function previousSvg(before: DrawnDiagram[], codes: string[], index: number): string {
  const max = Math.min(before.length, codes.length)
  let head = 0
  while (head < max && before[head].code === codes[head]) head++
  let tail = 0
  while (tail < max - head && before[before.length - 1 - tail].code === codes[codes.length - 1 - tail]) tail++
  if (index < head) return before[index].svg
  if (index >= codes.length - tail) return before[index - codes.length + before.length].svg
  return index < before.length - tail ? before[index].svg : ''
}
