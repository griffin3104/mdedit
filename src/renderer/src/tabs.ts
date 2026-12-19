// タブ列の表示と操作。どのタブを閉じてよいかなどの判断は main.ts が持つ

export interface TabInfo {
  id: number
  path: string | null
  dirty: boolean
}

const parts = (p: string) => p.split(/[\\/]/).filter(Boolean)

/** タブに出す名前。同じファイル名が並ぶときは、見分けがつくところまで親フォルダを添える */
export function tabLabels(paths: Array<string | null>): Array<{ name: string; folder: string }> {
  return paths.map((p, i) => {
    if (!p) return { name: '無題', folder: '' }
    const own = parts(p)
    const name = own[own.length - 1]
    const rivals = paths
      .filter((q, j): q is string => j !== i && !!q)
      .map(parts)
      .filter((q) => q[q.length - 1] === name)
    if (!rivals.length) return { name, folder: '' }
    let depth = 2
    const tail = (a: string[]) => a.slice(-depth).join('/')
    while (depth < own.length && rivals.some((q) => tail(q) === tail(own))) depth++
    return { name, folder: own.slice(-depth, -1).join('/') }
  })
}

/** from 番目を to 番目へ動かした新しい配列 */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const out = [...list]
  out.splice(to, 0, ...out.splice(from, 1))
  return out
}

export interface TabBarHandlers {
  onSelect: (id: number) => void
  onClose: (id: number) => void
  onNew: () => void
  onMove: (from: number, to: number) => void
}

export class TabBar {
  private strip: HTMLElement
  private shownActive = -1

  constructor(
    host: HTMLElement,
    private handlers: TabBarHandlers
  ) {
    this.strip = document.createElement('div')
    this.strip.className = 'tab-strip'
    this.strip.setAttribute('role', 'tablist')
    const add = document.createElement('button')
    add.className = 'tab-add'
    add.textContent = '＋'
    add.title = '新規タブ（Ctrl/⌘+N）'
    add.setAttribute('aria-label', '新規タブ')
    add.addEventListener('click', () => handlers.onNew())
    host.append(this.strip, add)

    this.strip.addEventListener('pointerdown', (e) => this.onPointerDown(e))
    this.strip.addEventListener('click', (e) => {
      const el = e.target as HTMLElement
      const id = this.idOf(el)
      if (id !== null && el.closest('.tab-close')) handlers.onClose(id)
    })
    this.strip.addEventListener('auxclick', (e) => {
      const id = this.idOf(e.target as HTMLElement)
      if (e.button === 1 && id !== null) handlers.onClose(id)
    })
    // 縦ホイールでも横に送れるようにする
    this.strip.addEventListener(
      'wheel',
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) this.strip.scrollLeft += e.deltaY
      },
      { passive: true }
    )
  }

  render(tabs: TabInfo[], activeId: number): void {
    const labels = tabLabels(tabs.map((t) => t.path))
    this.strip.replaceChildren(
      ...tabs.map((t, i) => {
        const el = document.createElement('div')
        el.className = 'tab'
        el.dataset.id = String(t.id)
        el.title = t.path ?? '無題（まだ保存していません）'
        el.setAttribute('role', 'tab')
        el.setAttribute('aria-selected', String(t.id === activeId))
        el.classList.toggle('active', t.id === activeId)
        el.classList.toggle('dirty', t.dirty)
        const name = document.createElement('span')
        name.className = 'tab-name'
        name.textContent = labels[i].name
        el.append(name)
        if (labels[i].folder) {
          const folder = document.createElement('span')
          folder.className = 'tab-folder'
          folder.textContent = labels[i].folder
          el.append(folder)
        }
        const close = document.createElement('button')
        close.className = 'tab-close'
        close.tabIndex = -1
        close.title = 'タブを閉じる（Ctrl/⌘+W）'
        close.setAttribute('aria-label', t.dirty ? 'タブを閉じる（未保存の変更あり）' : 'タブを閉じる')
        el.append(close)
        return el
      })
    )
    if (this.shownActive !== activeId) {
      this.shownActive = activeId
      this.strip.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }

  private idOf(el: HTMLElement): number | null {
    const tab = el.closest<HTMLElement>('.tab')
    return tab ? Number(tab.dataset.id) : null
  }

  private onPointerDown(e: PointerEvent): void {
    const el = e.target as HTMLElement
    const id = this.idOf(el)
    if (id === null) return
    e.preventDefault() // エディタのフォーカスを奪わない
    if (e.button !== 0 || el.closest('.tab-close')) return
    this.handlers.onSelect(id)

    const startX = e.clientX
    let dragging = false
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.abs(ev.clientX - startX) < 6) return
      dragging = true
      const els = Array.from(this.strip.children) as HTMLElement[]
      const from = els.findIndex((x) => Number(x.dataset.id) === id)
      if (from < 0) return
      els[from].classList.add('dragging')
      // 隣のタブの真ん中を越えたら入れ替える
      let to = from
      const mid = (x: HTMLElement) => x.getBoundingClientRect().left + x.offsetWidth / 2
      while (to > 0 && ev.clientX < mid(els[to - 1])) to--
      while (to < els.length - 1 && ev.clientX > mid(els[to + 1])) to++
      if (to !== from) {
        this.handlers.onMove(from, to)
        this.strip.children[to]?.classList.add('dragging')
      }
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      this.strip.querySelectorAll('.dragging').forEach((x) => x.classList.remove('dragging'))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
}
