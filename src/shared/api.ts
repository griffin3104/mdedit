// メインプロセスとレンダラの間の取り決め
export type ViewMode = 'split' | 'editor'

export interface AppSettings {
  fontFamily: string
  fontSize: number
  viewMode: ViewMode
  /** 'builtin:paper' | 'builtin:dark' | 'user:<名前>' */
  styleId: string
  vim: boolean
  /** 並べて表示のときのエディタの幅（全体に対する割合 0〜1） */
  splitRatio: number
}

export const DEFAULT_SETTINGS: AppSettings = {
  fontFamily: '',
  fontSize: 14,
  viewMode: 'split',
  styleId: 'builtin:paper',
  vim: false,
  splitRatio: 0.5
}

export interface LoadedDocument {
  path: string | null
  content: string
}

export interface UserStyle {
  name: string
  css: string
}

export type MenuCommand =
  | 'save'
  | 'save-as'
  | 'export-pdf'
  | 'export-style'
  | 'import-style'
  | 'toggle-view'
  | 'toggle-vim'

export interface Api {
  platform: string
  onLoadDocument(cb: (doc: LoadedDocument) => void): void
  saveDocument(content: string, saveAs: boolean): Promise<string | null>
  setDirty(dirty: boolean): void
  openWikilink(name: string): Promise<boolean>
  getSettings(): Promise<AppSettings>
  setSettings(patch: Partial<AppSettings>): void
  onSettingsChanged(cb: (s: AppSettings) => void): void
  listUserStyles(): Promise<UserStyle[]>
  importStyle(): Promise<string | null>
  exportStyle(name: string, css: string): Promise<boolean>
  onStylesChanged(cb: () => void): void
  /** 未保存のままPDFにしようとしたときの確認 */
  confirmUnsavedPdf(): Promise<'save' | 'skip' | 'cancel'>
  exportPdf(html: string, css: string, mermaidErrors: number): Promise<string | null>
  onMenu(cb: (cmd: MenuCommand) => void): void
  onSaveAndClose(cb: () => void): void
  closeConfirmed(): void
  // PDF用の隠しウィンドウ
  onPrintContent(cb: (p: { html: string; css: string }) => void): void
  printReady(): void
}

/** 画像をメインプロセス経由で読むためのURL */
export function assetUrl(docPath: string | null, kind: 'rel' | 'embed', target: string): string {
  const q = new URLSearchParams({ doc: docPath ?? '', t: target })
  return `mdasset://local/${kind}?${q.toString()}`
}
