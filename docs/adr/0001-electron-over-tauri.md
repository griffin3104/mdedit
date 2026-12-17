# Electron を採用し Tauri は採用しない

プレビューとPDFが同じCSSで同じ見た目になることが中心要件で、対象は macOS と Windows。Tauri は各OSのWebView（WKWebView / WebView2）に依存するため、PDF出力の再現性とCSSの挙動がOS間で揃わない。Electron は Chromium を同梱し `printToPDF` でプレビューと同一エンジンでPDF化できるため、アプリサイズの大きさを受け入れて Electron を選んだ。
