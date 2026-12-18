/** よく使う日本語フォントの表示名（OSからは英語のファミリー名しか取れないため） */
const JA_NAMES: Record<string, string> = {
  'Hiragino Sans': 'ヒラギノ角ゴシック',
  'Hiragino Kaku Gothic Pro': 'ヒラギノ角ゴ Pro',
  'Hiragino Kaku Gothic ProN': 'ヒラギノ角ゴ ProN',
  'Hiragino Kaku Gothic Std': 'ヒラギノ角ゴ Std',
  'Hiragino Kaku Gothic StdN': 'ヒラギノ角ゴ StdN',
  'Hiragino Maru Gothic Pro': 'ヒラギノ丸ゴ Pro',
  'Hiragino Maru Gothic ProN': 'ヒラギノ丸ゴ ProN',
  'Hiragino Mincho Pro': 'ヒラギノ明朝 Pro',
  'Hiragino Mincho ProN': 'ヒラギノ明朝 ProN',
  'Hiragino Sans GB': 'ヒラギノ角ゴ 簡体中文',
  'Yu Gothic': '游ゴシック',
  YuGothic: '游ゴシック',
  'Yu Gothic UI': '游ゴシック UI',
  'Yu Mincho': '游明朝',
  YuMincho: '游明朝',
  'YuKyokasho': '游教科書体',
  'YuKyokasho Yoko': '游教科書体 横用',
  Osaka: 'Osaka',
  'Osaka-Mono': 'Osaka 等幅',
  Klee: 'クレー',
  'Toppan Bunkyu Gothic': '凸版文久ゴシック',
  'Toppan Bunkyu Midashi Gothic': '凸版文久見出しゴシック',
  'Toppan Bunkyu Mincho': '凸版文久明朝',
  'Toppan Bunkyu Midashi Mincho': '凸版文久見出し明朝',
  'Tsukushi A Round Gothic': '筑紫A丸ゴシック',
  'Tsukushi B Round Gothic': '筑紫B丸ゴシック',
  'BIZ UDGothic': 'BIZ UDゴシック',
  'BIZ UDPGothic': 'BIZ UDPゴシック',
  'BIZ UDMincho': 'BIZ UD明朝',
  'BIZ UDPMincho': 'BIZ UDP明朝',
  'UD Digi Kyokasho N': 'UDデジタル教科書体 N',
  'UD Digi Kyokasho NK': 'UDデジタル教科書体 NK',
  'UD Digi Kyokasho NP': 'UDデジタル教科書体 NP',
  'MS Gothic': 'ＭＳ ゴシック',
  'MS PGothic': 'ＭＳ Ｐゴシック',
  'MS UI Gothic': 'MS UI Gothic',
  'MS Mincho': 'ＭＳ 明朝',
  'MS PMincho': 'ＭＳ Ｐ明朝',
  Meiryo: 'メイリオ',
  'Meiryo UI': 'メイリオ UI',
  'Source Han Code JP': '源ノ角ゴシック Code JP',
  'Source Han Sans': '源ノ角ゴシック',
  'Source Han Sans JP': '源ノ角ゴシック JP',
  'Source Han Serif': '源ノ明朝',
  'Source Han Serif JP': '源ノ明朝 JP',
  'Noto Sans JP': 'Noto Sans 日本語',
  'Noto Serif JP': 'Noto Serif 日本語',
  'Noto Sans CJK JP': 'Noto Sans CJK 日本語',
  'Noto Sans Mono CJK JP': 'Noto Sans Mono CJK 日本語',
  HackGen: '白源',
  HackGen35: '白源35',
  'HackGen Console': '白源 Console',
  'HackGen35 Console': '白源35 Console',
  'HackGen Console NF': '白源 Console NF',
  PlemolJP: 'プレモル JP',
  UDEVGothic: 'UDEV ゴシック',
  'UDEV Gothic': 'UDEV ゴシック',
  Ricty: 'Ricty',
  'Ricty Diminished': 'Ricty Diminished',
  'M PLUS 1 Code': 'M PLUS 1 Code'
}

export interface FontEntry {
  family: string
  /** 日本語の表示名（分かるものだけ） */
  ja?: string
}

export function toEntry(family: string): FontEntry {
  const ja = JA_NAMES[family]
  return ja && ja !== family ? { family, ja } : { family }
}

/** 名前（英語・日本語）の途中一致で絞り込む。大文字小文字・空白は区別しない */
export function matchesFont(entry: FontEntry, query: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[\s\-_]/g, '')
  const q = norm(query)
  if (!q) return true
  return norm(entry.family).includes(q) || (entry.ja ? norm(entry.ja).includes(q) : false)
}

/** 等幅かどうかを、幅の違う文字の描画幅で判定する */
export function createMonoChecker(): (family: string) => boolean {
  const ctx = document.createElement('canvas').getContext('2d')
  const cache = new Map<string, boolean>()
  return (family) => {
    if (!ctx) return true
    let v = cache.get(family)
    if (v === undefined) {
      ctx.font = `20px "${family.replace(/"/g, '')}", serif`
      const w = (s: string) => ctx.measureText(s).width
      const a = w('iiiiiiiiii')
      v = Math.abs(a - w('MMMMMMMMMM')) < 0.5 && Math.abs(a - w('..........')) < 0.5
      cache.set(family, v)
    }
    return v
  }
}
