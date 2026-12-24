import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection, highlightActiveLineGutter } from '@codemirror/view'
import { EditorState, Compartment, type Extension, type StateEffect } from '@codemirror/state'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { syntaxHighlighting, HighlightStyle, bracketMatching, indentOnInput } from '@codemirror/language'
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search'
import { tags as t } from '@lezer/highlight'
import { vim, Vim } from '@replit/codemirror-vim'
import { mermaidCompletion } from './mermaidComplete'

const highlight = HighlightStyle.define([
  { tag: t.heading, fontWeight: 'bold', color: 'var(--ed-heading)' },
  { tag: t.heading1, fontSize: '1.25em' },
  { tag: t.heading2, fontSize: '1.15em' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strong, fontWeight: 'bold' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: 'var(--ed-link)' },
  { tag: t.monospace, color: 'var(--ed-code)' },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator], color: 'var(--ed-muted)' },
  { tag: t.quote, color: 'var(--ed-muted)', fontStyle: 'italic' },
  { tag: t.keyword, color: 'var(--ed-keyword)' },
  { tag: [t.string, t.special(t.string)], color: 'var(--ed-string)' },
  { tag: t.comment, color: 'var(--ed-muted)', fontStyle: 'italic' },
  { tag: [t.number, t.bool], color: 'var(--ed-number)' }
])

export interface EditorOptions {
  parent: HTMLElement
  onChange: (doc: string) => void
  onScroll: () => void
  /** 入力を伴わないカーソルの移動 */
  onCaretMove: () => void
  onSave: () => void
  /** :q（force は :q!） */
  onClose: (force: boolean) => void
  /** :wq */
  onSaveAndClose: () => void
  /** :tabnew */
  onNewTab: () => void
  /** gt / gT */
  onStepTab: (step: 1 | -1) => void
}

export interface Caret {
  /** 行（0始まり。折り返した行の途中なら小数） */
  line: number
  /** その行の文字 */
  text: string
}

/** 裏に回ったタブの状態。Undoの履歴とカーソルは state が持つ */
export interface EditorSnapshot {
  state: EditorState
  scroll: StateEffect<unknown> | null
}

export class Editor {
  readonly view: EditorView
  private vimConf = new Compartment()
  private fontConf = new Compartment()
  private vimExt: Extension = []
  private fontExt: Extension = []

  constructor(private opts: EditorOptions) {
    this.view = new EditorView({
      parent: opts.parent,
      state: this.createState('')
    })
    this.view.scrollDOM.addEventListener('scroll', () => opts.onScroll())
    // :w で保存
    Vim.defineEx('write', 'w', () => opts.onSave())
    // Vim側の後始末が終わってからタブを動かす
    const later = (fn: () => void) => void setTimeout(fn, 0)
    Vim.defineEx('wq', 'wq', () => later(() => opts.onSaveAndClose()))
    Vim.defineEx('quit', 'q', (_cm: unknown, params: { argString?: string }) => {
      const force = params.argString?.trim() === '!'
      later(() => opts.onClose(force))
    })
    Vim.defineEx('tabnew', 'tabnew', () => later(() => opts.onNewTab()))
    Vim.defineAction('nextTab', () => later(() => opts.onStepTab(1)))
    Vim.defineAction('prevTab', () => later(() => opts.onStepTab(-1)))
    Vim.mapCommand('gt', 'action', 'nextTab', {}, { context: 'normal' })
    Vim.mapCommand('gT', 'action', 'prevTab', {}, { context: 'normal' })
  }

  private createState(doc: string): EditorState {
    return EditorState.create({
      doc,
      extensions: [
        this.vimConf.of(this.vimExt),
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
        // ひな形の同じ名前の穴（クラス名など）をまとめて書き換えられるようにする
        EditorState.allowMultipleSelections.of(true),
        history(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        highlightSelectionMatches(),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage, codeLanguages: languages }),
        syntaxHighlighting(highlight),
        autocompletion({ override: [mermaidCompletion], activateOnTyping: true }),
        keymap.of([indentWithTab, ...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...searchKeymap, ...completionKeymap]),
        this.fontConf.of(this.fontExt),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) this.opts.onChange(u.state.doc.toString())
          else if (u.selectionSet) this.opts.onCaretMove()
        })
      ]
    })
  }

  /** 新しいドキュメント用のまっさらな状態（履歴なし） */
  newSnapshot(doc: string): EditorSnapshot {
    return { state: this.createState(doc), scroll: null }
  }

  /** 今の状態を控える */
  snapshot(): EditorSnapshot {
    return { state: this.view.state, scroll: this.view.scrollSnapshot() }
  }

  /** 控えておいた状態に切り替える。裏にいる間に変わったVimやフォントの設定も反映する */
  restore(s: EditorSnapshot): void {
    this.view.setState(s.state)
    this.view.dispatch({ effects: [this.vimConf.reconfigure(this.vimExt), this.fontConf.reconfigure(this.fontExt)] })
    if (s.scroll) this.view.dispatch({ effects: s.scroll })
    else this.view.scrollDOM.scrollTop = 0
  }

  getDoc(): string {
    return this.view.state.doc.toString()
  }

  setVim(on: boolean): void {
    this.vimExt = on ? vim() : []
    this.view.dispatch({ effects: this.vimConf.reconfigure(this.vimExt) })
  }

  setFont(family: string, size: number): void {
    this.fontExt = EditorView.theme({
      '&': { fontSize: `${size}px` },
      // 名前に空白や数字があっても効くように引用符で囲む
      '.cm-content, .cm-gutters': {
        fontFamily: family ? `"${family.replace(/["\\]/g, '')}", var(--ed-font)` : 'var(--ed-font)'
      }
    })
    this.view.dispatch({ effects: this.fontConf.reconfigure(this.fontExt) })
  }

  /** 画面上端に見えている行（0始まり、小数あり） */
  topLine(): number {
    const v = this.view
    const top = v.scrollDOM.scrollTop
    const block = v.lineBlockAtHeight(top)
    const line = v.state.doc.lineAt(block.from).number - 1
    return line + Math.min(1, Math.max(0, (top - block.top) / Math.max(1, block.height)))
  }

  /** カーソルの位置。エディタの画面の外にあるときは null */
  caret(): Caret | null {
    const v = this.view
    const head = v.state.selection.main.head
    const box = v.scrollDOM.getBoundingClientRect()
    const at = v.coordsAtPos(head)
    if (!at || at.top < box.top - 1 || at.bottom > box.bottom + 1) return null
    const line = v.state.doc.lineAt(head)
    const block = v.lineBlockAt(head)
    const within = (at.top - v.documentTop - block.top) / Math.max(1, block.height)
    return { line: line.number - 1 + Math.min(1, Math.max(0, within)), text: line.text }
  }

  /** 指定行（0始まり、小数あり）を上端にスクロール */
  scrollToLine(line: number): void {
    const v = this.view
    const n = Math.min(v.state.doc.lines, Math.max(1, Math.floor(line) + 1))
    const block = v.lineBlockAt(v.state.doc.line(n).from)
    v.scrollDOM.scrollTop = block.top + (line - Math.floor(line)) * block.height
  }

  focus(): void {
    this.view.focus()
  }
}
