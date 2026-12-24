// スクロール連動の計算。行番号（0始まり、小数あり）とプレビュー内の縦位置(px)を対応づける。

export interface Anchor {
  line: number
  top: number
}

/** line の位置を、前後の目印のあいだで按分して求める。anchors は行の順 */
export function lineToTop(anchors: Anchor[], line: number, end: Anchor): number {
  let prev: Anchor = { line: 0, top: 0 }
  let next = end
  for (const a of anchors) {
    if (a.line <= line) prev = a
    else {
      next = a
      break
    }
  }
  const span = Math.max(1, next.line - prev.line)
  return prev.top + ((line - prev.line) / span) * (next.top - prev.top)
}

/** 編集中の行の下に最低限残す高さ（表示欄に対する割合） */
const BELOW = 0.25

/**
 * 上端どうしを合わせた位置 target から、編集中の行（caretTop）が見えるところまでだけずらす。
 * 表紙や図のように、数行がプレビューでは大きな高さになる所で、編集中の行が隠れるのを防ぐ。
 */
export function keepVisible(target: number, caretTop: number, height: number): number {
  return Math.min(caretTop, Math.max(target, caretTop - height * (1 - BELOW)))
}

/** 図のように、行と位置が細かく対応しないものを編集しているとき。全体（top〜bottom）が入るところまでずらす */
export function keepRangeVisible(target: number, top: number, bottom: number, height: number): number {
  return Math.min(top, Math.max(target, bottom - height))
}
