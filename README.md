# mdedit

Mermaid対応のMarkdownプレビュー付きエディタ（Electron / macOS・Windows）。
**使い方は [MANUAL.md](MANUAL.md) を参照。**

用語は [CONTEXT.md](CONTEXT.md)、設計判断は [docs/adr](docs/adr) を参照。

## 主な機能

- エディタとプレビューを左右に並べる表示 / 入力のみの表示（`Ctrl/⌘+\`）、スクロール連動
- プレビューの拡大・縮小（ツールバー、ピンチ操作、`Ctrl/⌘`＋ホイール）と、幅に合わせる表示
- Obsidian記法（コールアウト、`==ハイライト==`、`%%コメント%%`、`#タグ`、`[[ウィキリンク]]`、`![[画像.png|300]]`、数式、脚注、タスク）
- Mermaid図のプレビューと補完（` ```mermaid ` の中で図の種類・キーワード・ひな形）
- タブ: 1つのウィンドウで複数のファイルを開ける。`Ctrl/⌘+N` で新規タブ、`Ctrl/⌘+W` で閉じる、`Ctrl+Tab` / `Ctrl+Shift+Tab` で隣へ、`Ctrl/⌘+1`〜`8` でその番号、`9` で最後のタブ、ドラッグで並べ替え。新規ウィンドウは `Ctrl/⌘+Shift+N`
- Vimモード（`:w` 保存、`:q` / `:q!` タブを閉じる、`:wq` 保存して閉じる、`:tabnew`、`gt` / `gT`）
- エディタのフォント種類・サイズ
- プレビュースタイル（CSS）: 組み込みの「紙」「ダーク」。CSS書き出し → 編集 → CSS読み込み で独自スタイルに
- PDFエクスポート（`Ctrl/⌘+P`）: プレビューと同じスタイルで、A4固定。余白は CSS の `@page { margin }`
- 改ページ: `<!-- pagebreak -->` または `<div style="break-before: page"></div>`
- 表紙: フロントマターに `cover: true` と `title` を書くと、A4の1ページを丸ごと使った表紙が付く。`subtitle` / `company` / `organization` / `author` / `date` / `version` は任意。デザインはCSSの `.cover` で変えられる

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

## インストール（コード署名なしの場合）

mdedit はコード署名をしていないため、インストール時・初回起動時に OS の警告が出る。
以下の手順で一度許可すれば、2回目以降は普通に起動できる。

### Windows

1. [Releases](https://github.com/griffin3104/mdedit/releases) から `mdedit-Setup-<バージョン>.exe` をダウンロードする。
2. ダウンロードした exe をダブルクリックする。
3. 「Windows によって PC が保護されました」（SmartScreen）と表示されたら、
   **「詳細情報」** をクリック → **「実行」** をクリックする。
   - 「実行」ボタンが出ない場合は、exe を右クリック →「プロパティ」→ 下の方の
     **「許可する」（ブロックの解除）** にチェック →「OK」してから、もう一度ダブルクリックする。
4. インストーラの指示に従ってインストールする（インストール先は変更できる）。
5. スタートメニューの **mdedit** から起動する。

> 会社の PC などで SmartScreen が管理者によって「実行不可」に設定されている場合は、上の手順では許可できない。管理者に相談すること。

### Mac

1. [Releases](https://github.com/griffin3104/mdedit/releases) から、自分の Mac に合う dmg をダウンロードする。
   - Apple シリコン（M1 以降）: `mdedit-<バージョン>-arm64.dmg`
   - Intel: `mdedit-<バージョン>.dmg`
   - どちらか分からないときは、画面左上の Apple メニュー →「この Mac について」の「チップ」を見る（「Apple M…」なら arm64）。
2. dmg を開き、**mdedit** を **アプリケーション** フォルダにドラッグする。
3. アプリケーションフォルダの mdedit をダブルクリックする。
   「“mdedit”は開いていません」「開発元を検証できません」と表示されたら **「完了」**（または「OK」）で閉じる。
4. **「システム設定」→「プライバシーとセキュリティ」** を開き、下の方にある
   「“mdedit”は Mac を保護するためにブロックされました」の横の **「このまま開く」** をクリックする。
   パスワード（または Touch ID）を求められたら入力する。
5. もう一度 mdedit を開き、確認が出たら **「このまま開く」** をクリックする。

#### 「壊れているため開けません」と表示された場合

v0.1.1 以前の版は署名がまったく付いていないため、この表示になる（ファイル自体は壊れていない）。
それ以降の版は簡易署名（ad-hoc 署名）を付けているので、通常は上の「このまま開く」の手順で開ける。
それでもこの表示が出たときは、アプリをアプリケーションフォルダに入れたあと、ターミナルで次を実行してから開き直す。

```bash
xattr -cr /Applications/mdedit.app
```

これはダウンロード時に付く「インターネットから取得した」という印（隔離属性）を外すコマンド。
