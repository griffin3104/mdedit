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
  /** プレビューの倍率（1 が A4 の実寸）。0 は幅に合わせる */
  previewZoom: number
}

export const DEFAULT_SETTINGS: AppSettings = {
  fontFamily: '',
  fontSize: 14,
  viewMode: 'split',
  styleId: 'builtin:paper',
  vim: false,
  splitRatio: 0.5,
  previewZoom: 0
}

/** ドキュメントを開く指示。tabId が既にあるタブなら、そのタブに読み込む */
export interface LoadedDocument {
  tabId: number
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
  | 'preview-zoom-in'
  | 'preview-zoom-out'
  | 'preview-zoom-fit'
  | 'close-tab'
  | 'next-tab'
  | 'prev-tab'

export interface Api {
  platform: string
  onLoadDocument(cb: (doc: LoadedDocument) => void): void
  saveDocument(tabId: number, content: string, saveAs: boolean): Promise<string | null>
  setDirty(tabId: number, dirty: boolean): void
  openWikilink(tabId: number, name: string): Promise<boolean>
  // タブ
  newTab(): void
  /** 前に出ているタブが変わったことを知らせる */
  tabActivated(tabId: number): void
  /** タブを閉じたことを知らせる。最後の1つならウィンドウも閉じる */
  tabClosed(tabId: number): void
  onActivateTab(cb: (tabId: number) => void): void
  /** 未保存のタブを閉じようとしたときの確認 */
  confirmCloseTab(tabId: number): Promise<'save' | 'skip' | 'cancel'>
  /** ウィンドウを閉じてよいかの問い合わせ。結果は closeResult で返す */
  onCloseRequest(cb: () => void): void
  closeResult(ok: boolean): void
  getSettings(): Promise<AppSettings>
  setSettings(patch: Partial<AppSettings>): void
  onSettingsChanged(cb: (s: AppSettings) => void): void
  listUserStyles(): Promise<UserStyle[]>
  importStyle(): Promise<string | null>
  exportStyle(name: string, css: string): Promise<boolean>
  onStylesChanged(cb: () => void): void
  /** 未保存のままPDFにしようとしたときの確認 */
  confirmUnsavedPdf(tabId: number): Promise<'save' | 'skip' | 'cancel'>
  exportPdf(tabId: number, html: string, css: string, mermaidErrors: number): Promise<string | null>
  onMenu(cb: (cmd: MenuCommand) => void): void
  // PDF用の隠しウィンドウ
  onPrintContent(cb: (p: { html: string; css: string }) => void): void
  printReady(): void
}

/** 画像をメインプロセス経由で読むためのURL */
export function assetUrl(docPath: string | null, kind: 'rel' | 'embed', target: string): string {
  const q = new URLSearchParams({ doc: docPath ?? '', t: target })
  return `mdasset://local/${kind}?${q.toString()}`
}
