// プレビュースタイルのCSSから Mermaid の配色設定を読み取る（CONTEXT.md「Mermaid図」）
export interface MermaidThemeConfig {
  theme: string
  themeVariables: Record<string, string>
}

const THEMES = new Set(['default', 'neutral', 'dark', 'forest', 'base', 'null'])

export function mermaidThemeFromCss(css: string): MermaidThemeConfig {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const result: MermaidThemeConfig = { theme: 'default', themeVariables: {} }
  const re = /--mermaid-([\w-]+)\s*:\s*([^;}]+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(noComments))) {
    const key = m[1]
    const value = m[2].trim().replace(/^["']|["']$/g, '')
    if (key === 'theme') {
      if (THEMES.has(value)) result.theme = value
    } else {
      result.themeVariables[key.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase())] = value
    }
  }
  return result
}
