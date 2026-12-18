import paperCss from './styles/paper.css?raw'
import darkCss from './styles/dark.css?raw'
import type { UserStyle } from '../../shared/api'

export interface StyleEntry {
  id: string
  name: string
  css: string
}

export const BUILTIN: StyleEntry[] = [
  { id: 'builtin:paper', name: '紙', css: paperCss },
  { id: 'builtin:dark', name: 'ダーク', css: darkCss }
]

/** 設定のスタイルIDから、実際に使うスタイルを決める（見つからなければ「紙」） */
export function resolveStyle(id: string, userStyles: UserStyle[]): StyleEntry {
  if (id.startsWith('user:')) {
    const u = userStyles.find((s) => `user:${s.name}` === id)
    if (u) return { id, name: u.name, css: u.css }
  }
  return BUILTIN.find((b) => b.id === id) ?? BUILTIN[0]
}

/** スタイル選択の <select> を組み立てる */
export function fillStyleSelect(select: HTMLSelectElement, userStyles: UserStyle[], currentId: string): void {
  select.replaceChildren()
  const g1 = document.createElement('optgroup')
  g1.label = '組み込み'
  for (const b of BUILTIN) g1.append(new Option(b.name, b.id))
  select.append(g1)
  if (userStyles.length) {
    const g2 = document.createElement('optgroup')
    g2.label = 'ユーザー'
    for (const u of userStyles) g2.append(new Option(u.name, `user:${u.name}`))
    select.append(g2)
  }
  select.value = resolveStyle(currentId, userStyles).id
}
