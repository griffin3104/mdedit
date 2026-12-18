import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection, highlightActiveLineGutter } from '@codemirror/view'
import { EditorState, Compartment } from '@codemirror/state'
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
  onSave: () => void
}

export class Editor {
  readonly view: EditorView
  private vimConf = new Compartment()
  private fontConf = new Compartment()

  constructor(private opts: EditorOptions) {
    this.view = new EditorView({
      parent: opts.parent,
      state: this.createState('')
    })
    this.view.scrollDOM.addEventListener('scroll', () => opts.onScroll())
    // :w で保存
    Vim.defineEx('write', 'w', () => opts.onSave())
    Vim.defineEx('wq', 'wq', () => {
      opts.onSave()
      window.close()
    })
  }

  private createState(doc: string): EditorState {
    return EditorState.create({
      doc,
      extensions: [
        this.vimConf.of([]),
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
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
        this.fontConf.of([]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) this.opts.onChange(u.state.doc.toString())
        })
      ]
    })
  }

  setDoc(doc: string): void {
    const vimOn = this.vimConf.get(this.view.state)
    const fontOn = this.fontConf.get(this.view.state)
    this.view.setState(this.createState(doc))
    this.view.dispatch({ effects: [this.vimConf.reconfigure(vimOn ?? []), this.fontConf.reconfigure(fontOn ?? [])] })
  }

  getDoc(): string {
    return this.view.state.doc.toString()
  }

  setVim(on: boolean): void {
    this.view.dispatch({ effects: this.vimConf.reconfigure(on ? vim() : []) })
  }

  setFont(family: string, size: number): void {
    const theme = EditorView.theme({
      '&': { fontSize: `${size}px` },
      // 名前に空白や数字があっても効くように引用符で囲む
      '.cm-content, .cm-gutters': {
        fontFamily: family ? `"${family.replace(/["\\]/g, '')}", var(--ed-font)` : 'var(--ed-font)'
      }
    })
    this.view.dispatch({ effects: this.fontConf.reconfigure(theme) })
  }

  /** 画面上端に見えている行（0始まり、小数あり） */
  topLine(): number {
    const v = this.view
    const top = v.scrollDOM.scrollTop
    const block = v.lineBlockAtHeight(top)
    const line = v.state.doc.lineAt(block.from).number - 1
    return line + Math.min(1, Math.max(0, (top - block.top) / Math.max(1, block.height)))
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
