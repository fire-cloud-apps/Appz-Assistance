import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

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
