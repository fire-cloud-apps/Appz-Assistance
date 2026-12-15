import { useEffect, useState } from 'react'
import { Alert, Box, Text, useComputedColorScheme } from '@mantine/core'
import DOMPurify from 'dompurify'

let renderQueue: Promise<void> = Promise.resolve()
const unsupportedFeatures = /(?:\bimg\s*:|%%\{|^\s*---\s*$|^\s*(?:style|classDef|linkStyle)\b)/im

async function renderDiagram(source: string, theme: 'light' | 'dark'): Promise<string> {
  const task = renderQueue.then(async () => {
    const { default: mermaid } = await import('mermaid')
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: theme === 'dark' ? 'dark' : 'default',
      htmlLabels: false,
      maxTextSize: 20000,
      suppressErrorRendering: true,
      secure: ['securityLevel', 'theme', 'themeCSS', 'themeVariables', 'htmlLabels', 'maxTextSize', 'suppressErrorRendering'],
    })
    const id = `appz-mermaid-${crypto.randomUUID().replace(/-/g, '')}`
    const { svg } = await mermaid.render(id, source)
    return DOMPurify.sanitize(svg, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: ['foreignObject', 'a', 'image', 'script'],
    })
  })
  renderQueue = task.then(() => undefined, () => undefined)
  return task
}

export function MermaidDiagram({ source }: { source: string }) {
  const theme = useComputedColorScheme('light')
  const [result, setResult] = useState<{ key: string; svg?: string; error?: string }>()
  const key = `${theme}\0${source}`

  useEffect(() => {
    if (!source.trim() || source.length > 20000 || unsupportedFeatures.test(source)) return
    let active = true
    const timer = window.setTimeout(() => {
      void renderDiagram(source, theme).then(
        svg => { if (active) setResult({ key, svg }) },
        () => { if (active) setResult({ key, error: 'Could not render this Mermaid diagram. Check its syntax and try again.' }) },
      )
    }, 350)
    return () => { active = false; window.clearTimeout(timer) }
  }, [source, theme, key])

  if (!source.trim()) return <Text size="sm" c="dimmed">Enter Mermaid syntax to preview the diagram.</Text>
  if (source.length > 20000) return <Alert color="red">Mermaid diagrams are limited to 20,000 characters.</Alert>
  if (unsupportedFeatures.test(source)) return <Alert color="red">Mermaid image nodes, custom styles, and configuration directives are not supported in previews.</Alert>
  if (result?.key !== key) return <Text size="sm" c="dimmed" role="status">Rendering diagram...</Text>
  if (result.error || !result.svg) return <Alert color="red" role="alert">{result.error}</Alert>

  const document = new DOMParser().parseFromString(result.svg, 'image/svg+xml')
  const viewBox = document.documentElement.getAttribute('viewBox')?.trim().split(/[ ,]+/).map(Number)
  const ratio = viewBox?.length === 4 && viewBox[2] > 0 && viewBox[3] > 0 ? `${viewBox[2]} / ${viewBox[3]}` : '16 / 9'
  const srcDoc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>html,body{margin:0;width:100%;height:100%;overflow:auto}svg{display:block;width:100%;height:100%}</style></head><body>${result.svg}</body></html>`

  return <Box style={{ overflowX: 'auto' }}>
    <iframe title="Mermaid diagram" sandbox="" srcDoc={srcDoc}
      style={{ display: 'block', width: '100%', minHeight: 160, aspectRatio: ratio, border: 0 }} />
  </Box>
}
