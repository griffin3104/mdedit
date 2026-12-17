# mdedit

Mermaid対応のMarkdownプレビュー付きエディタ（Electron / macOS・Windows）。
用語は [CONTEXT.md](CONTEXT.md)、設計判断は [docs/adr](docs/adr) を参照。

## 主な機能

- エディタとプレビューを左右に並べる表示 / 入力のみの表示（`Ctrl/⌘+\`）、スクロール連動
- Obsidian記法（コールアウト、`==ハイライト==`、`%%コメント%%`、`#タグ`、`[[ウィキリンク]]`、`![[画像.png|300]]`、数式、脚注、タスク）
- Mermaid図のプレビューと補完（` ```mermaid ` の中で図の種類・キーワード・ひな形）
- Vimモード（`:w` で保存）
- エディタのフォント種類・サイズ
- プレビュースタイル（CSS）: 組み込みの「紙」「ダーク」。CSS書き出し → 編集 → CSS読み込み で独自スタイルに
- PDFエクスポート（`Ctrl/⌘+P`）: プレビューと同じスタイルで、A4固定。余白は CSS の `@page { margin }`
- 改ページ: `<!-- pagebreak -->` または `<div style="break-before: page"></div>`

## 開発

```bash
npm install
npm run dev        # 開発起動
npm test           # テスト
npm run typecheck
npm run dist:mac   # ローカルでインストーラ作成（release/ に出力）
```

## リリース

`v` で始まるタグを push すると、GitHub Actions が mac（dmg）と Windows（nsis）のインストーラを作って Release に載せる。

```bash
npm version patch && git push --follow-tags
```

署名していないので、初回起動時に警告が出る。
- mac: アプリを右クリック →「開く」（または「システム設定 → プライバシーとセキュリティ」で許可）
- Windows: SmartScreen の「詳細情報」→「実行」
