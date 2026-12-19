import path from 'node:path'
import { realpathSync, type Dirent } from 'node:fs'

const IMAGE_EXT = /\.(png|jpe?g|gif|svg|webp|bmp|avif)$/i
export const isImagePath = (p: string): boolean => IMAGE_EXT.test(p)

/** 用紙はA4固定なので、@page の size 指定だけを取り除く（余白は残す） */
export function stripPageSize(css: string): string {
  return css.replace(/@page\b[^{]*\{[^}]*\}/g, (block) => block.replace(/(^|[;{\s])size\s*:[^;}]*;?/g, '$1'))
}

/** 同じファイルかどうかを比べるための値（大文字小文字の違いやシンボリックリンクを吸収する） */
export function fileKey(p: string): string {
  let real = path.resolve(p)
  try {
    real = realpathSync.native(real)
  } catch {
    /* まだ存在しないファイル */
  }
  return real.normalize('NFC')
}

/** ファイル名に使えない文字を除いたスタイル名 */
export function safeStyleName(name: string): string {
  return name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'style'
}

/**
 * ![[name]] の画像を探す。ドキュメントと同じフォルダ → サブフォルダ（幅優先・深さ3まで）
 */
export function findEmbed(dir: string, name: string, readdir: (p: string) => Dirent[], maxDepth = 3): string | null {
  const wanted = path.normalize(name)
  const queue: Array<[string, number]> = [[dir, 0]]
  while (queue.length) {
    const [cur, depth] = queue.shift()!
    let entries: Dirent[]
    try {
      entries = readdir(cur)
    } catch {
      continue
    }
    // パス付き指定（sub/a.png）にも対応
    const direct = path.join(cur, wanted)
    if (entries.some((e) => e.isFile() && e.name === path.basename(wanted)) && path.dirname(direct) === cur) return direct
    if (wanted.includes(path.sep) && depth === 0) {
      const sub = path.join(dir, wanted)
      if (sub.startsWith(dir + path.sep)) {
        try {
          if (readdir(path.dirname(sub)).some((e) => e.isFile() && e.name === path.basename(sub))) return sub
        } catch {
          /* なし */
        }
      }
    }
    if (depth < maxDepth) {
      for (const e of entries) {
        if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules') queue.push([path.join(cur, e.name), depth + 1])
      }
    }
  }
  return null
}
