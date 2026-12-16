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
    if (specifier === 'dayjs/plugin/relativeTime') {
      return nextResolve(`${specifier}.js`, context)
    }
    if (specifier.startsWith('@iconify-icons/tabler/')) {
      return nextResolve(`${specifier}.js`, context)
    }
    if (specifier.endsWith('/MarkdownPreview') || specifier.endsWith('/EditorModeButtons')) {
      return nextResolve(`${specifier}.tsx`, context)
    }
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
const { MarkdownEditor } = await import('../src/core/components/MarkdownEditor.tsx')
const { NoteListItem } = await import('../src/modules/notes/presentation/components/NoteListItem.tsx')
const render = (component, value) => renderToStaticMarkup(
  createElement(MantineProvider, {}, createElement(component, { value })),
)

test('Note cards expose separate open and action buttons without nesting interactive controls', () => {
  const html = renderToStaticMarkup(createElement(MantineProvider, {}, createElement(NoteListItem, {
    note: {
      id: 'note', title: 'Synthetic note', content: '**Preview**', tags: ['layout'],
      isPinned: true, isFavorite: true, updatedAt: new Date().toISOString(),
    },
  })))
  assert.match(html, /aria-label="Open Synthetic note"/)
  assert.match(html, /aria-label="Actions for Synthetic note"/)
  assert.doesNotMatch(html, /<button\b(?:(?!<\/button>)[\s\S])*<button\b/)
})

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

test('Markdown inputs expose icon mode buttons and preserve the initial mode', () => {
  const html = renderToStaticMarkup(createElement(MantineProvider, {}, createElement(MarkdownEditor, {
    label: 'Note', value: '# Preview first', onChange: () => {}, defaultMode: 'preview',
  })))
  assert.match(html, /<h1>Preview first<\/h1>/)
  assert.match(html, /aria-label="Note mode"/)
  assert.match(html, /aria-label="Edit" aria-pressed="false"/)
  assert.match(html, /aria-label="Preview" aria-pressed="true"/)
  assert.doesNotMatch(html, /<textarea|type="radio"|checked=""/)
  const existing = renderToStaticMarkup(createElement(MantineProvider, {}, createElement(MarkdownEditor, {
    label: 'Description', value: 'Editable', onChange: () => {},
  })))
  assert.match(existing, /<textarea/)
  assert.match(existing, /aria-label="Edit" aria-pressed="true"/)
  assert.match(existing, /aria-label="Preview" aria-pressed="false"/)
})
