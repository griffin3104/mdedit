// ```mermaid ブロック内の補完（図の種類・キーワード・スニペット）
import { snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import type { EditorState } from '@codemirror/state'

/**
 * ひな形の穴は ${文字}。数字だけの ${40} は「40番目の穴」と解釈されて空になるので、
 * 数字を入れるひな形では全部の穴に ${番号:文字} と番号を付ける。
 */
export const DIAGRAMS: Array<[string, string, string]> = [
  ['flowchart', 'フローチャート', 'flowchart ${TD}\n\tA[開始] --> B{判定}\n\tB -->|Yes| C[処理]\n\tB -->|No| D[終了]${}'],
  ['sequenceDiagram', 'シーケンス図', 'sequenceDiagram\n\tparticipant A as ${利用者}\n\tparticipant B as ${システム}\n\tA->>B: ${メッセージ}\n\tB-->>A: ${応答}'],
  ['classDiagram', 'クラス図', 'classDiagram\n\tclass ${Animal} {\n\t\t+String name\n\t\t+move()\n\t}\n\t${Animal} <|-- ${Dog}'],
  ['stateDiagram-v2', '状態遷移図', 'stateDiagram-v2\n\t[*] --> ${待機}\n\t${待機} --> ${実行中}: ${開始}\n\t${実行中} --> [*]'],
  ['erDiagram', 'ER図', 'erDiagram\n\t${CUSTOMER} ||--o{ ${ORDER} : places\n\t${ORDER} {\n\t\tint id\n\t\tstring status\n\t}'],
  ['gantt', 'ガントチャート', 'gantt\n\ttitle ${計画}\n\tdateFormat YYYY-MM-DD\n\tsection ${フェーズ1}\n\t${作業A} :a1, ${2026-01-01}, ${7d}\n\t${作業B} :after a1, ${5d}'],
  ['pie', '円グラフ', 'pie title ${1:タイトル}\n\t"${2:A}" : ${3:40}\n\t"${4:B}" : ${5:60}'],
  ['journey', 'ユーザージャーニー', 'journey\n\ttitle ${1:タイトル}\n\tsection ${2:セクション}\n\t\t${3:行動}: ${4:5}: ${5:人}'],
  ['gitGraph', 'Gitグラフ', 'gitGraph\n\tcommit\n\tbranch ${develop}\n\tcommit\n\tcheckout main\n\tmerge ${develop}'],
  ['mindmap', 'マインドマップ', 'mindmap\n\troot((${中心}))\n\t\t${枝1}\n\t\t\t${葉}\n\t\t${枝2}'],
  ['timeline', 'タイムライン', 'timeline\n\ttitle ${1:タイトル}\n\t${2:1600} : ${3:関ヶ原の戦い}\n\t${4:1603} : ${5:江戸幕府}'],
  ['quadrantChart', '4象限チャート', 'quadrantChart\n\ttitle ${タイトル}\n\tx-axis ${低} --> ${高}\n\ty-axis ${低} --> ${高}\n\t${項目}: [${0.3}, ${0.6}]'],
  ['xychart-beta', 'XYチャート', 'xychart-beta\n\ttitle "${1:タイトル}"\n\tx-axis [${2:a, b, c}]\n\ty-axis "${3:値}" 0 --> ${4:100}\n\tbar [${5:10, 50, 80}]'],
  ['block-beta', 'ブロック図', 'block-beta\n\tcolumns ${1:3}\n\t${2:a} ${3:b} ${4:c}'],
  ['sankey-beta', 'サンキー図', 'sankey-beta\n\t${1:A},${2:B},${3:10}']
]

const KEYWORDS: Record<string, string[]> = {
  flowchart: ['subgraph', 'end', 'direction', 'classDef', 'class', 'style', 'linkStyle', 'click', 'TD', 'TB', 'BT', 'LR', 'RL'],
  graph: ['subgraph', 'end', 'direction', 'classDef', 'class', 'style', 'linkStyle', 'click', 'TD', 'TB', 'BT', 'LR', 'RL'],
  sequenceDiagram: ['participant', 'actor', 'autonumber', 'activate', 'deactivate', 'Note right of', 'Note left of', 'Note over', 'loop', 'alt', 'else', 'opt', 'par', 'and', 'critical', 'break', 'rect', 'end', 'box'],
  classDiagram: ['class', 'namespace', 'direction', '<<interface>>', '<<abstract>>', '<<enumeration>>', 'note for'],
  'stateDiagram-v2': ['state', 'note right of', 'note left of', 'end note', 'direction', '[*]', '<<fork>>', '<<join>>', '<<choice>>'],
  stateDiagram: ['state', 'note right of', 'note left of', 'end note', 'direction', '[*]'],
  erDiagram: ['||--||', '||--o{', '}o--o{', '|o--o|', 'PK', 'FK', 'UK'],
  gantt: ['title', 'dateFormat', 'axisFormat', 'excludes', 'todayMarker', 'section', 'done', 'active', 'crit', 'milestone', 'after'],
  pie: ['title', 'showData'],
  journey: ['title', 'section'],
  gitGraph: ['commit', 'branch', 'checkout', 'merge', 'cherry-pick', 'id:', 'tag:', 'type: HIGHLIGHT'],
  mindmap: ['root', '::icon()'],
  timeline: ['title', 'section'],
  quadrantChart: ['title', 'x-axis', 'y-axis', 'quadrant-1', 'quadrant-2', 'quadrant-3', 'quadrant-4'],
  'xychart-beta': ['title', 'x-axis', 'y-axis', 'bar', 'line', 'horizontal'],
  'block-beta': ['columns', 'space', 'block', 'end']
}

/** カーソルが ```mermaid ブロック内なら、その開始行の次の行番号とブロック内容の先頭行を返す */
export function mermaidBlockAt(state: EditorState, pos: number): { firstLine: number; header: string } | null {
  const lineNo = state.doc.lineAt(pos).number
  for (let n = lineNo - 1; n >= 1; n--) {
    const text = state.doc.line(n).text
    const m = /^ {0,3}(```|~~~)\s*(\S*)/.exec(text)
    if (!m) continue
    if (m[2] !== 'mermaid') return null
    // 開始フェンスか終了フェンスかを、それより上のフェンス数で判定
    let fences = 0
    for (let k = 1; k < n; k++) if (/^ {0,3}(```|~~~)/.test(state.doc.line(k).text)) fences++
    if (fences % 2 !== 0) return null
    let header = ''
    for (let k = n + 1; k < lineNo; k++) {
      const t = state.doc.line(k).text.trim()
      if (t && !t.startsWith('%%')) {
        header = t
        break
      }
    }
    return { firstLine: n + 1, header }
  }
  return null
}

export function mermaidCompletion(ctx: CompletionContext): CompletionResult | null {
  const block = mermaidBlockAt(ctx.state, ctx.pos)
  if (!block) return null
  const word = ctx.matchBefore(/[\w<>[\]*|{}\-:]*/)
  if (!word || (word.from === word.to && !ctx.explicit)) return null
  const line = ctx.state.doc.lineAt(ctx.pos)
  const isFirst = !block.header || line.number <= block.firstLine || block.header === line.text.trim()

  let options: Completion[]
  if (isFirst) {
    options = DIAGRAMS.flatMap(([kw, label, snip]) => [
      snippetCompletion(snip, { label: kw, detail: `${label}（ひな形）`, type: 'class', boost: 1 }),
      { label: kw, detail: label, type: 'keyword' }
    ])
    options.push({ label: 'graph', detail: 'フローチャート（旧記法）', type: 'keyword' })
  } else {
    const kind = block.header.split(/\s+/)[0]
    options = (KEYWORDS[kind] ?? []).map((k) => ({ label: k, type: 'keyword' }))
  }
  return { from: word.from, options, validFor: /^[\w<>[\]*|{}\-:]*$/ }
}
