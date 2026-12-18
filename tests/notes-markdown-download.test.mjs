import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'

test('Notes download the current draft as Markdown in both editors', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 120_000,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce', acceptDownloads: true })
  const page = await context.newPage()
  const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'
  const readDownload = async button => {
    const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    return { name: download.suggestedFilename(), text: Buffer.concat(chunks).toString('utf8') }
  }
  try {
    await page.goto(`${base}/notes`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'New Folder', exact: true }).click()
    await page.getByLabel(/^Folder Name/).fill('Markdown export test')
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.getByText('Markdown export test', { exact: true }).first().click()
    await page.waitForURL('**/notes/folder/*')
    const folderId = page.url().split('/').pop()
    await page.getByRole('button', { name: 'New Note', exact: true }).first().click()
    const dialog = page.getByRole('dialog')
    const editor = dialog.getByRole('textbox', { name: 'Content', exact: true })
    const downloadButton = dialog.getByRole('button', { name: 'Download as Markdown' })
    assert.equal(await downloadButton.isDisabled(), true)
    await dialog.getByLabel('Title').fill('Draft: report')
    await editor.click()
    await editor.evaluate(element => {
      const data = new DataTransfer()
      data.setData('text/plain', 'Report')
      data.setData('text/html', '<h2>Report</h2><p><strong>Unsaved</strong> draft</p><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked></label><div><p>Completed task</p></div></li></ul><table><thead><tr><th>Header</th><th>Value</th></tr></thead><tbody><tr><td>A | B</td><td>C</td></tr></tbody></table><table><tbody><tr><td colspan="2">Merged cell</td></tr></tbody></table><pre><code class="language-mermaid">```mermaid\ngraph TD\n  A --&gt; B\n```</code></pre>')
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })

    await (async () => {
      const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
      const context = await browser.newContext({ reducedMotion: 'reduce', acceptDownloads: true })
      const page = await context.newPage()
      try {
        await page.route(/^https:\/\/[^/]+\.clarity\.ms\//, route => route.abort())
        await page.addInitScript(() => {
          const create = URL.createObjectURL
          URL.createObjectURL = blob => { window.exportBlobType = blob.type; return create.call(URL, blob) }
        })()
        await page.goto(`${process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'}/notes/create`, { waitUntil: 'domcontentloaded' })
        const editor = page.getByRole('textbox', { name: 'Note', exact: true })
        await editor.waitFor()
        await editor.evaluate(element => {
          element.focus()
          const data = new DataTransfer()
          data.setData('text/html', String.raw`<p>## Typed heading</p><p>### Third level</p><p>#### Fourth level</p><p>**Bold** and *italic* with \*literal\* and café.</p><p>1. First</p><p>2. Second</p><p>- Bullet</p><p>* * *</p><p>` + '```bash' + String.raw`</p><p>echo '\d+\w'</p><p></p><p>printf '\s'</p><p>` + '```' + String.raw`</p><p>| Name | Query |</p><p>| --- | --- |</p><p>| Search | ES\|QL |</p><h2>Rich heading</h2><p><strong>Rich bold</strong></p><table><tr><th><p>Code</p></th><th><p>Text</p></th></tr><tr><td><p><code>ES|QL</code></p></td><td><p>A | B</p></td></tr></table><pre><code class="language-bash">printf '\d+\w'</code></pre>`)
          element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
        })
        await editor.getByText('Rich heading', { exact: true }).waitFor()
        const original = await editor.innerHTML()
        const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download as Markdown' }).click()])
        const chunks = []
        for await (const chunk of await download.createReadStream()) chunks.push(chunk)
        const bytes = Buffer.concat(chunks)
        const text = bytes.toString('utf8')
        assert.equal(await page.evaluate(() => window.exportBlobType), 'text/markdown;charset=utf-8')
        assert.notDeepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf])
        assert.ok(text.startsWith('## Typed heading\n'), text)
        assert.match(text, /\\\*literal\\\* and café/)
        assert.doesNotMatch(text, /\\\\\|/)
        const tree = unified().use(remarkParse).use(remarkGfm).parse(text)
        assert.deepEqual(tree.children.filter(node => node.type === 'heading').map(node => node.depth), [2, 3, 4, 2])
        const paragraph = tree.children.find(node => node.type === 'paragraph' && node.children.some(child => child.type === 'strong'))
        assert.ok(paragraph.children.some(node => node.type === 'strong' && node.children[0].value === 'Bold'))
        assert.ok(paragraph.children.some(node => node.type === 'emphasis' && node.children[0].value === 'italic'))
        assert.ok(tree.children.some(node => node.type === 'thematicBreak'))
        assert.ok(tree.children.some(node => node.type === 'list' && node.ordered && node.children.length === 2))
        assert.ok(tree.children.some(node => node.type === 'list' && !node.ordered))
        const codes = tree.children.filter(node => node.type === 'code')
        assert.equal(codes[0]?.lang, 'bash')
        assert.equal(codes[0]?.value, String.raw`echo '\d+\w'` + '\n\n' + String.raw`printf '\s'`)
        assert.equal(codes[1]?.value, String.raw`printf '\d+\w'`)
        const tables = tree.children.filter(node => node.type === 'table')
        assert.equal(tables.length, 2, text)
        assert.equal(tables[0].children[1].children[1].children[0].value, 'ES|QL')
        assert.equal(tables[1].children[1].children[0].children[0].value, 'ES|QL')
        assert.equal(tables[1].children[1].children[1].children[0].value, 'A | B')
        assert.equal(await editor.innerHTML(), original)
        await editor.fill('')
        await editor.evaluate(element => {
          element.focus()
          const data = new DataTransfer()
          data.setData('text/html', String.raw`<p>` + '```bash' + String.raw`<br>echo '\d+\w'<br>` + '```' + '</p>')
          element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
        })
        const [inlineDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download as Markdown' }).click()])
        const inlineChunks = []
        for await (const chunk of await inlineDownload.createReadStream()) inlineChunks.push(chunk)
        const inlineCode = unified().use(remarkParse).use(remarkGfm).parse(Buffer.concat(inlineChunks).toString('utf8')).children[0]
        assert.equal(inlineCode.type, 'code')
        assert.equal(inlineCode.lang, 'bash')
        assert.equal(inlineCode.value, String.raw`echo '\d+\w'`)
        await editor.fill('/ `+]')
        const [literalDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download as Markdown' }).click()])
        const literalChunks = []
        for await (const chunk of await literalDownload.createReadStream()) literalChunks.push(chunk)
        assert.equal(Buffer.concat(literalChunks).toString('utf8'), '/ `+]')
      } finally {
        await context.close()
        await browser.close()
      }
    })
    await editor.locator('table').first().waitFor()
    assert.equal(await dialog.getByRole('button', { name: 'Bold', exact: true }).getAttribute('title'), 'Bold')
    for (const name of ['Copy note content', 'Download as Markdown', 'Edit as Markdown']) {
      await dialog.getByRole('button', { name, exact: true }).hover()
      await page.getByRole('tooltip', { name }).waitFor()
    }
    const modalFile = await readDownload(downloadButton)
    assert.equal(modalFile.name, 'Draft_ report.md')
    assert.match(modalFile.text, /## Report/)
    assert.match(modalFile.text, /\*\*Unsaved\*\* draft/)
    assert.match(modalFile.text, /- \[x\] Completed task/)
    assert.match(modalFile.text, /\|\s*Header\s*\|\s*Value\s*\|/)
    assert.match(modalFile.text, /\|\s*---\s*\|\s*---\s*\|/)
    assert.match(modalFile.text, /A \\\| B/)
    assert.match(modalFile.text, /<table[^>]*>[\s\S]*colspan="2"[\s\S]*Merged cell[\s\S]*<\/table>/)
    assert.match(modalFile.text, /```mermaid\ngraph TD\n  A --> B\n```/)
    assert.equal((modalFile.text.match(/```mermaid/g) ?? []).length, 1)
    await dialog.getByRole('button', { name: 'Preview', exact: true }).click()
    assert.deepEqual(await readDownload(downloadButton), modalFile)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await dialog.waitFor({ state: 'hidden' })

    await page.goto(`${base}/notes/create?folderId=${folderId}`, { waitUntil: 'domcontentloaded' })
    const fullEditor = page.getByRole('textbox', { name: 'Note', exact: true })
    await fullEditor.fill('Unsaved page draft')
    const untitledFile = await readDownload(page.getByRole('button', { name: 'Download as Markdown' }))
    assert.deepEqual(untitledFile, { name: 'note.md', text: 'Unsaved page draft' })
    assert.equal(await fullEditor.innerText(), 'Unsaved page draft')
    await page.evaluate(() => {
      window.originalCreateObjectURL = URL.createObjectURL
      URL.createObjectURL = () => { throw new Error('Download unavailable') }
    })
    await page.getByRole('button', { name: 'Download as Markdown' }).click()
    await page.getByText('Download unavailable').waitFor()
    await page.evaluate(() => { URL.createObjectURL = window.originalCreateObjectURL })

    await page.evaluate(async folderId => {
      const request = indexedDB.open('notes-db')
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const tx = db.transaction('notes', 'readwrite')
      tx.objectStore('notes').put({
        id: 'markdown-export-legacy', folderId, title: 'Legacy source',
        content: '# Original\n\n- [x] item', tags: [], isPinned: false, isFavorite: false,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), isDeleted: false, sync: false, userId: '',
      })
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error) })
      db.close()
    }, folderId)
    await page.goto(`${base}/notes/editor/markdown-export-legacy`, { waitUntil: 'domcontentloaded' })
    const markdown = page.getByRole('textbox', { name: 'Note', exact: true })
    await markdown.fill('# Unsaved source\n\n- [x] item')
    assert.deepEqual(await readDownload(page.getByRole('button', { name: 'Download as Markdown' })), {
      name: 'Legacy source.md', text: '# Unsaved source\n\n- [x] item',
    })
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    assert.deepEqual(await readDownload(page.getByRole('button', { name: 'Download as Markdown' })), {
      name: 'Legacy source.md', text: '# Unsaved source\n\n- [x] item',
    })
    await page.getByRole('button', { name: 'Edit as rich text' }).hover()
    await page.getByRole('tooltip', { name: 'Edit as rich text' }).waitFor()
  } finally {
    await context.close()
    await browser.close()
  }
})
