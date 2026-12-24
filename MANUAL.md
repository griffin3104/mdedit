# mdedit マニュアル

mdedit の簡単な使い方。インストールの方法は [README](README.md#インストールコード署名なしの場合) を参照。

- [画面の見方](#画面の見方)
- [ファイルとタブ](#ファイルとタブ)
- [Markdownの書き方](#markdownの書き方)
- [Mermaid図と補完](#mermaid図と補完)
- [表紙](#表紙)
- [改ページ](#改ページ)
- [PDFに書き出す](#pdfに書き出す)
- [見た目を変える](#見た目を変える)
- [環境設定](#環境設定)
- [Vimモード](#vimモード)
- [キー操作の一覧](#キー操作の一覧)

キーは Mac / Windows の順に書いている。

## 画面の見方

左がエディタ（入力）、右がプレビュー。どちらかをスクロールすると、もう片方もついてくる。

- **表示の切り替え**: ツールバー左端のボタンか `⌘\` / `Ctrl+\` で、「並べて表示」と「入力のみ」が切り替わる
- **プレビューの拡大・縮小**: ツールバー右側の「−」「＋」で倍率を変える。真ん中の「％」を押すと実寸（100%）、「幅に合わせる」を押すとプレビュー欄の幅に収まる。プレビューの上でのピンチ操作や、`⌘` / `Ctrl` を押しながらのホイールでも変えられる。PDFの大きさは変わらない
- **幅の変更**: 真ん中の境界線をドラッグする。ダブルクリックで半々に戻る
- **プレビューの紙**: A4の紙として描いているので、1行の文字数はPDFと同じになる。欄が狭いときは紙ごと縮小する

## ファイルとタブ

| したいこと | 操作 |
|---|---|
| 新しいタブ | `⌘N` / `Ctrl+N`、またはタブ列の「＋」 |
| 開く | `⌘O` / `Ctrl+O` |
| 保存 | `⌘S` / `Ctrl+S`（自動保存はしない） |
| 別名で保存 | `⇧⌘S` / `Ctrl+Shift+S` |
| タブを閉じる | `⌘W` / `Ctrl+W`、またはタブの「×」 |
| タブの並べ替え | タブをドラッグ |

- 保存していない変更があるタブには ● が付く。閉じるときに保存するかどうかを聞かれる
- 既に開いているファイルをもう一度開くと、そのタブに切り替わる

## Markdownの書き方

普通のMarkdownに加えて、Obsidianの書き方が使える。

| 書き方 | 意味 |
|---|---|
| `==文字==` | ハイライト |
| `%%文字%%` | コメント。プレビューにもPDFにも出ない |
| `#タグ` | タグ |
| `[[ノート名]]` | 同じフォルダの `ノート名.md` へのリンク。クリックすると新しいタブで開く |
| `[[ノート名\|表示名]]` | 表示する文字を変えたリンク |
| `![[画像.png]]` | 画像。同じフォルダとその下のフォルダから探す |
| `![[画像.png\|300]]` | 幅300pxの画像 |
| `- [ ] 用事` / `- [x] 用事` | チェックボックス |
| `$E=mc^2$` / `$$…$$` | 数式（文中 / 独立した行） |
| `本文[^1]` と `[^1]: 説明` | 脚注 |

相対パスの画像とウィキリンクは、ファイルを一度保存してから使える（保存場所を基準に探すため）。

コールアウト（囲み）は、引用の1行目に `[!種類]` を書く。種類は `note` `tip` `success` `warning` `caution` `danger` `error` `bug` `quote` など。

```markdown
> [!warning] 注意
> ここに本文を書く。

> [!tip]- クリックで開く囲み
> `-` を付けると閉じた状態、`+` を付けると開いた状態で始まる。PDFではどちらも開く。
```

## Mermaid図と補完

` ```mermaid ` と ` ``` ` で囲んだ中に書くと、プレビューに図が出る。書き方に誤りがあると、エラーの内容が出る。書き換えている途中なら、直前の図も薄く残る。

図の書き方を覚えていなくても、補完の「ひな形」から始められる。

### ひな形から図を作る

1. 次のように囲みを書いて、間の行にカーソルを置く。

   ````markdown
   ```mermaid

   ```
   ````

2. 図の種類の名前を、最初の数文字だけ入力する（例: `flow`）。候補の一覧が出る。
3. `↑` `↓` で選んで `Enter` で決める。**「（ひな形）」** と付いた候補を選ぶと、図の見本がまるごと入る。付いていない候補は、図の名前だけが入る。
4. ひな形を入れた直後は、書き換える場所が選択された状態になる。文字を打って `Tab` を押すと次の場所へ進み、`Shift+Tab` で前に戻る。`Esc` で終わる。

たとえば `flow` と打ってひな形を選ぶと、次のように入る。

```mermaid
flowchart TD
  A[開始] --> B{判定}
  B -->|Yes| C[処理]
  B -->|No| D[終了]
```

シーケンス図（`seq`）のひな形は、`客` `Tab` `店` `Tab` `注文` `Tab` `お届け` と打つだけで、次の図になる。

```mermaid
sequenceDiagram
  participant A as 客
  participant B as 店
  A->>B: 注文
  B-->>A: お届け
```

### 補完のコツ

- 候補は**英語の名前**で探す。「フローチャート」のような日本語では絞り込めないので、半角で打つ
- 何も打たずに一覧を見たいときは `Ctrl+Space`。Macで入力ソースの切り替えと重なって効かないときは、何か1文字打てば候補が出る
- 候補がいらないときは `Esc` で閉じる
- 補完が出るのは ` ```mermaid ` の囲みの中だけ

### ひな形のある図

囲みの中の1行目で使える。

| 入力する名前 | 図の種類 |
|---|---|
| `flowchart` | フローチャート |
| `sequenceDiagram` | シーケンス図 |
| `classDiagram` | クラス図 |
| `stateDiagram-v2` | 状態遷移図 |
| `erDiagram` | ER図 |
| `gantt` | ガントチャート |
| `pie` | 円グラフ |
| `journey` | ユーザージャーニー |
| `gitGraph` | Gitグラフ |
| `mindmap` | マインドマップ |
| `timeline` | タイムライン |
| `quadrantChart` | 4象限チャート |
| `xychart-beta` | XYチャート（棒・折れ線） |
| `block-beta` | ブロック図 |
| `sankey-beta` | サンキー図 |

### 2行目からの補完

2行目からは、**1行目に書いた図の種類に合った言葉**だけが候補に出る。たとえばシーケンス図の中で `par` と打つと、`participant` と `par` が出る。

| 図 | 候補に出る言葉 |
|---|---|
| `flowchart` / `graph` | `subgraph` `end` `direction` `classDef` `class` `style` `linkStyle` `click` `TD` `TB` `BT` `LR` `RL` |
| `sequenceDiagram` | `participant` `actor` `autonumber` `activate` `deactivate` `Note right of` `Note left of` `Note over` `loop` `alt` `else` `opt` `par` `and` `critical` `break` `rect` `end` `box` |
| `classDiagram` | `class` `namespace` `direction` `<<interface>>` `<<abstract>>` `<<enumeration>>` `note for` |
| `stateDiagram-v2` | `state` `note right of` `note left of` `end note` `direction` `[*]` `<<fork>>` `<<join>>` `<<choice>>` |
| `erDiagram` | `\|\|--\|\|` `\|\|--o{` `}o--o{` `\|o--o\|` `PK` `FK` `UK` |
| `gantt` | `title` `dateFormat` `axisFormat` `excludes` `todayMarker` `section` `done` `active` `crit` `milestone` `after` |
| `pie` | `title` `showData` |
| `journey` / `timeline` | `title` `section` |
| `gitGraph` | `commit` `branch` `checkout` `merge` `cherry-pick` `id:` `tag:` `type: HIGHLIGHT` |
| `mindmap` | `root` `::icon()` |
| `quadrantChart` | `title` `x-axis` `y-axis` `quadrant-1`〜`quadrant-4` |
| `xychart-beta` | `title` `x-axis` `y-axis` `bar` `line` `horizontal` |
| `block-beta` | `columns` `space` `block` `end` |

`sankey-beta` は決まった言葉がないので、2行目からの補完はない。

図の詳しい書き方は [Mermaidの公式ドキュメント](https://mermaid.js.org/) を参照。

## 表紙

ファイルの先頭に「フロントマター」（`---` で挟んだ設定欄）を書くと、A4の1ページを丸ごと使った表紙が付く。

### いちばん短い書き方

```markdown
---
cover: true
title: 業務改善のご提案
---

# はじめに

ここから本文。
```

表紙を付けるには、`cover: true` と `title` の**両方**が要る。どちらかが欠けると表紙は付かない。

### 全部の項目を使った書き方

```markdown
---
cover: true
title: 業務改善のご提案
subtitle: 受発注システムの刷新について
company: 株式会社サンプル
organization: システム開発部
author: 山田 太郎
date: 2026年4月1日
version: 1.0
---

# はじめに

ここから本文。
```

### 項目の一覧

| 項目名 | 内容 | 必須 | 表示される位置 |
|---|---|---|---|
| `cover` | 表紙を付けるかどうか。`true` で付く | ○ | （表示されない） |
| `title` | 題名 | ○ | 上側に大きく |
| `subtitle` | 副題 | | 題名の下 |
| `company` | 会社名 | | 下側の1番目 |
| `organization` | 部署名・組織名 | | 下側の2番目 |
| `author` | 作成者 | | 下側の3番目 |
| `date` | 日付 | | 下側の4番目 |
| `version` | 版 | | 下側の5番目 |

- 書かなかった項目は、詰めて表示される
- 並び順は決まっていて、書いた順番は関係ない
- この表にない項目は、書いても表紙には出ない

### 書き方の決まり

- フロントマターは**ファイルの1行目から**書く。前に空行や文字があると、表紙にならない
- `:` は半角で、後ろに**半角スペース**を入れる（○ `title: 提案書`　× `title:提案書`　× `title：提案書`）
- 値は書いたとおりに出る。日付は `2026-04-01` でも `2026年4月1日` でも `令和8年4月` でもいい
- `version` が数字で始まるときは、前に「Version」が付く（`1.0` → 「Version 1.0」）。`第2版` や `v1.0` はそのまま出る
- 1つの項目は1行で書く。途中で改行はできない
- 半角スペースの後ろの `#` から先は、メモとみなされて消える。`#` を出したいときは `"` で囲む

  ```yaml
  title: "報告書 #3"
  ```

### 表紙のデザインを変える

表紙の見た目は、プレビュースタイル（CSS）で決まる。変え方は[見た目を変える](#見た目を変える)を参照。使うクラス名は次のとおり。

| クラス名 | 場所 |
|---|---|
| `.cover` | 表紙全体（大きさはA4の1ページに固定） |
| `.cover-head` | 上側のまとまり |
| `.cover-title` / `.cover-subtitle` | 題名 / 副題 |
| `.cover-foot` | 下側のまとまり |
| `.cover-company` / `.cover-organization` / `.cover-author` / `.cover-date` / `.cover-version` | 各項目 |

たとえば、背景を紺色、文字を白にするには次のように書き足す。

```css
.markdown-body .cover { background: #1f3a5f; color: #fff; }
.markdown-body .cover-title, .markdown-body .cover-subtitle { color: #fff; }
```

## 改ページ

改ページしたい場所に、前後を空行にして次の1行を書く。

```markdown
<!-- pagebreak -->
```

プレビューでは薄い青の点線で示される（PDFには出ない）。`<div style="break-before: page"></div>` と書いても同じ。

## PDFに書き出す

ツールバーの「PDF」か、`⌘P` / `Ctrl+P`。プレビューと同じ見た目でPDFになる。

- 用紙はA4固定。余白はプレビュースタイルの `@page { margin }` で決まる
- 保存していない変更や、Mermaid図の誤りがあるときは、書き出す前に確認が出る

## 見た目を変える

プレビューとPDFの見た目は「プレビュースタイル」（1つのCSS）で決まる。最初から「紙」と「ダーク」が入っていて、ツールバーの「スタイル」で切り替える。

自分のスタイルを作るには、次のようにする。

1. 元にするスタイルを選び、環境設定の「CSS書き出し…」でファイルに保存する。
2. そのCSSを好きなエディタで書き換える。**ファイル名がスタイルの名前になる**ので、変えておくとわかりやすい。
3. 環境設定の「CSS読み込み…」で読み込む。

Mermaid図の色も、このCSSで変えられる。

```css
:root {
  --mermaid-theme: base;                    /* default / neutral / dark / forest / base */
  --mermaid-primary-color: #f4e8d0;         /* 箱の背景 */
  --mermaid-primary-text-color: #3b2f1e;    /* 箱の文字 */
  --mermaid-primary-border-color: #a0825a;  /* 箱の枠線 */
  --mermaid-line-color: #7a6240;            /* 線 */
}
```

色を細かく変えるときは、テーマを `base` にする。色は `#f4e8d0` のように直接書く（`var(--…)` は使えない）。

## 環境設定

`⌘,` / `Ctrl+,` で開く。

- **フォント・文字サイズ**: エディタの文字だけに効く。プレビューとPDFの文字は、プレビュースタイルで決まる
- **Vimモード**: Vimのキー操作に切り替える
- **プレビュースタイル**: 選択、CSSの書き出しと読み込み

## Vimモード

環境設定か、メニューの「表示」→「Vimモード」で切り替える。基本的なキー操作のほか、次のコマンドが使える。

| コマンド | 動き |
|---|---|
| `:w` | 保存 |
| `:q` / `:q!` | タブを閉じる / 保存せずに閉じる |
| `:wq` | 保存してタブを閉じる |
| `:tabnew` | 新しいタブ |
| `gt` / `gT` | 次のタブ / 前のタブ |

## キー操作の一覧

| 操作 | Mac | Windows |
|---|---|---|
| 新しいタブ | `⌘N` | `Ctrl+N` |
| 新しいウィンドウ | `⇧⌘N` | `Ctrl+Shift+N` |
| 開く | `⌘O` | `Ctrl+O` |
| 保存 | `⌘S` | `Ctrl+S` |
| 別名で保存 | `⇧⌘S` | `Ctrl+Shift+S` |
| タブを閉じる | `⌘W` | `Ctrl+W` |
| ウィンドウを閉じる | `⇧⌘W` | `Ctrl+Shift+W` |
| 次のタブ / 前のタブ | `⌃Tab` / `⌃⇧Tab` | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| 番号のタブ（9は最後のタブ） | `⌘1`〜`⌘9` | `Ctrl+1`〜`Ctrl+9` |
| 並べて表示 / 入力のみ | `⌘\` | `Ctrl+\` |
| プレビューを拡大 / 縮小 | `⌥⌘＋` / `⌥⌘−` | `Ctrl+Alt+＋` / `Ctrl+Alt+−` |
| プレビューを幅に合わせる | `⌥⌘0` | `Ctrl+Alt+0` |
| PDFに書き出す | `⌘P` | `Ctrl+P` |
| 環境設定 | `⌘,` | `Ctrl+,` |
| 補完の候補を出す（Mermaidの中） | `⌃Space` | `Ctrl+Space` |
| 検索 | `⌘F` | `Ctrl+F` |
