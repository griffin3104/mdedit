// プレビューの倍率。1 が A4 の実寸、0 は「幅に合わせる」

const STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]
const MIN = STEPS[0]
const MAX = STEPS[STEPS.length - 1]

/** ボタンとキーで1段階動かす。今の倍率が段の途中なら、その向きで次の段へ */
export function stepZoom(current: number, dir: 1 | -1): number {
  const next = dir > 0 ? STEPS.find((s) => s > current + 0.005) : STEPS.filter((s) => s < current - 0.005).pop()
  return next ?? (dir > 0 ? MAX : MIN)
}

/** ピンチ操作やホイールの量から倍率を決める。マウスの1目盛りは大きいので、1回分を抑える */
export function wheelZoom(current: number, deltaY: number): number {
  const d = Math.min(10, Math.max(-10, deltaY))
  return Math.min(MAX, Math.max(MIN, current * Math.exp(-d * 0.01)))
}

/** 設定ファイルの値を確かめる。おかしな値は「幅に合わせる」にする */
export function validZoom(z: unknown): number {
  return typeof z === 'number' && z >= MIN && z <= MAX ? z : 0
}
