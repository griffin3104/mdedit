import { describe, expect, it } from 'vitest'
import { EditorState } from '@codemirror/state'
import { CompletionContext } from '@codemirror/autocomplete'
import { DIAGRAMS, mermaidCompletion, mermaidBlockAt } from '../src/renderer/src/mermaidComplete'

function at(doc: string) {
  const pos = doc.indexOf('|')
  const state = EditorState.create({ doc: doc.replace('|', '') })
  return { state, pos }
}

describe('Mermaid補完', () => {
  it('ブロックの外では出ない', () => {
    const { state, pos } = at('# 見出し\nflo|')
    expect(mermaidCompletion(new CompletionContext(state, pos, true))).toBeNull()
  })
  it('1行目は図の種類', () => {
    const { state, pos } = at('```mermaid\nseq|\n```')
    const r = mermaidCompletion(new CompletionContext(state, pos, false))!
    expect(r.options.map((o) => o.label)).toContain('sequenceDiagram')
  })
  it('2行目以降は図に応じたキーワード', () => {
    const { state, pos } = at('```mermaid\nsequenceDiagram\n  par|\n```')
    const r = mermaidCompletion(new CompletionContext(state, pos, false))!
    expect(r.options.map((o) => o.label)).toContain('participant')
    expect(r.options.map((o) => o.label)).not.toContain('subgraph')
  })
  it('閉じたブロックの後は対象外', () => {
    const { state, pos } = at('```mermaid\ngraph TD\n```\nsub|')
    expect(mermaidBlockAt(state, pos)).toBeNull()
  })
  it('ひな形に、挿入すると空になる穴（数字だけの ${40}）がない', () => {
    for (const [kw, , snippet] of DIAGRAMS) expect(snippet, kw).not.toMatch(/\$\{\d+\}/)
  })
})
