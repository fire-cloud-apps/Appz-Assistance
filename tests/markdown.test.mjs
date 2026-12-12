import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MantineProvider } from '@mantine/core'
import ts from 'typescript'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith('.module.css')) {
      return { url: 'data:text/javascript,export default {}', shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.tsx')) {
      return {
        format: 'module',
        source: ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
        }).outputText,
        shortCircuit: true,
      }
    }
    return nextLoad(url, context)
  },
})

const { MarkdownPreview, MarkdownText } = await import('../src/core/components/MarkdownPreview.tsx')
const render = (component, value) => renderToStaticMarkup(
  createElement(MantineProvider, {}, createElement(component, { value })),
)

test('Markdown previews render headings, emphasis, GFM tables, tasks, and fenced code', () => {
  const html = render(MarkdownPreview, '# Heading\n\n**Bold**\n\n- [x] Done\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```js\nconst n = 1\n```')
  assert.match(html, /<h1>Heading<\/h1>/)
  assert.match(html, /<strong>Bold<\/strong>/)
  assert.match(html, /<table>/)
  assert.match(html, /<input[^>]*type="checkbox"[^>]*checked=""/)
  assert.match(html, /<code class="language-js">const n = 1/)
})

test('Markdown previews do not execute HTML, enable unsafe URLs, or load remote images', () => {
  const html = render(MarkdownPreview, '<script>alert(1)</script>\n\n[bad](javascript:alert%281%29)\n\n![Diagram](https://example.com/image.png)')
  assert.doesNotMatch(html, /<script|<img|href="javascript:/i)
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /href="https:\/\/example.com\/image.png"/)
  assert.match(html, /noopener noreferrer/)
})

test('Compact Markdown excerpts retain text without block or interactive elements', () => {
  const text = renderToStaticMarkup(createElement(MarkdownText, {
    value: '# Title\n\n**Bold** and [link](https://example.com)\n\n- [x] Done\n\n![Diagram](https://example.com/image.png)',
  }))
  assert.doesNotMatch(text, /<\/?(?:h1|p|a|img|input|ul|li|strong)\b/)
  assert.equal(text.replace(/\s+/g, ' ').trim(), 'Title Bold and link Done Diagram')
})
