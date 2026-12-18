import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('Notes rich text tables, colors, sticky toolbar, persistence and legacy Markdown', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 120_000,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.stack ?? error.message))
  const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        write: async items => {
          if (window.copyFailure) throw new Error('Clipboard permission denied')
          window.copiedNote = {
            text: await (await items[0].getType('text/plain')).text(),
            html: await (await items[0].getType('text/html')).text(),
          }
        },
        writeText: async text => { window.copiedNote = { text } },
      } })
    })
    await page.route('https://api.iconify.design/**', route => route.abort())
    await page.route(/^https:\/\/[^/]+\.clarity\.ms\//, route => route.abort())
    await page.goto(`${base}/notes`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'New Folder', exact: true }).click()
    await page.getByLabel(/^Folder Name/).fill('Rich text test folder')
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.getByText('Rich text test folder', { exact: true }).first().click()
    await page.waitForURL('**/notes/folder/*')
    const folderId = page.url().split('/').pop()
    await page.getByRole('button', { name: 'New Note', exact: true }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Title').fill('Rich text test')
    const editor = dialog.getByRole('textbox', { name: 'Content', exact: true })
    await page.setViewportSize({ width: 375, height: 720 })
    const modalToolbar = dialog.locator('.mantine-RichTextEditor-toolbar')
    assert.deepEqual(await modalToolbar.locator('button:visible').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label'))),
      ['Bold', 'Italic', 'Underline', 'Strikethrough', 'Blockquote', 'Bullet list', 'Ordered list'])
    await page.setViewportSize({ width: 1280, height: 720 })
    assert.equal(await dialog.getByRole('button', { name: 'Insert table', exact: true }).locator('svg').count(), 1)
    await editor.fill('Color sample')
    await editor.evaluate(element => {
      element.focus()
      const range = document.createRange()
      range.selectNodeContents(element)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))
    })
    assert.equal(await page.evaluate(() => getSelection()?.toString()), 'Color sample')
    await dialog.getByRole('button', { name: /#e03131/i }).click()
    assert.match(await editor.innerHTML(), /color:\s*(?:rgb\(224, 49, 49\)|#e03131)/i)
    await editor.press('Control+End')
    await editor.press('Enter')
    await dialog.getByRole('button', { name: 'Insert table', exact: true }).click()
    assert.equal(await editor.locator('table tr').count(), 3)
    await editor.locator('th').first().click()
    await dialog.getByRole('button', { name: 'Add column after', exact: true }).click()
    assert.equal(await editor.locator('tr').first().locator('th,td').count(), 4)
    await dialog.getByRole('button', { name: 'Add row after', exact: true }).click()
    assert.equal(await editor.locator('table tr').count(), 4)
    await dialog.getByRole('button', { name: 'Toggle header row', exact: true }).click()
    assert.equal(await editor.locator('tr').first().locator('th').count(), 0)
    await dialog.getByRole('button', { name: 'Toggle header row', exact: true }).click()
    assert.equal(await editor.locator('tr').first().locator('th').count(), 4)
    await dialog.getByRole('button', { name: 'Add column before', exact: true }).click()
    assert.equal(await editor.locator('tr').first().locator('th,td').count(), 5)
    await dialog.getByRole('button', { name: 'Delete column', exact: true }).click()
    assert.equal(await editor.locator('tr').first().locator('th,td').count(), 4)
    await editor.locator('th').first().fill('Table header')
    await dialog.getByRole('button', { name: 'Copy note content' }).click()
    await page.waitForFunction(() => window.copiedNote?.html)
    const copied = await page.evaluate(() => window.copiedNote)
    assert.match(copied.text, /Color sample/)
    assert.match(copied.text, /Table header/)
    assert.match(copied.html, /<table/)
    assert.match(copied.html, /color:/)
    await dialog.getByRole('button', { name: 'Create', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Open Rich text test' }).click()
    const fullEditor = page.getByRole('textbox', { name: 'Note', exact: true })
    await fullEditor.waitFor()
    assert.equal(await fullEditor.locator('table tr').count(), 4)
    assert.match(await fullEditor.innerHTML(), /Table header/)
    assert.match(await fullEditor.innerHTML(), /color:\s*(?:rgb\(224, 49, 49\)|#e03131)/i)

    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    assert.equal(await fullEditor.getAttribute('contenteditable'), 'false')
    await page.evaluate(() => { window.copiedNote = undefined })
    await page.getByRole('button', { name: 'Copy note content' }).click()
    await page.waitForFunction(() => window.copiedNote?.text?.includes('Table header'))
    await page.evaluate(() => {
      window.savedClipboardItem = window.ClipboardItem
      Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: undefined })
      window.copiedNote = undefined
    })
    await page.getByRole('button', { name: 'Copy note content' }).click()
    await page.waitForFunction(() => window.copiedNote?.text?.includes('Table header'))
    assert.equal(await page.evaluate(() => window.copiedNote.html), undefined)
    await page.evaluate(() => Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: window.savedClipboardItem }))
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.setViewportSize({ width: 375, height: 720 })
    await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth)
    const mobileToolbar = page.locator('.mantine-RichTextEditor-toolbar')
    const mobileLabels = await mobileToolbar.locator('button:visible').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')))
    assert.deepEqual(mobileLabels, ['Bold', 'Italic', 'Underline', 'Strikethrough', 'Blockquote', 'Bullet list', 'Ordered list'])
    await mobileToolbar.getByRole('button', { name: 'Bold', exact: true }).click()
    assert.equal(await mobileToolbar.getByRole('button', { name: 'Bold', exact: true }).getAttribute('data-active'), 'true')
    await page.setViewportSize({ width: 1280, height: 720 })
    assert.equal(await mobileToolbar.getByRole('button', { name: 'Insert table', exact: true }).isVisible(), true)
    await fullEditor.press('Control+End')
    for (let i = 0; i < 30; i++) await fullEditor.press('Enter')
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2))
    const toolbar = page.locator('.mantine-RichTextEditor-toolbar')
    const position = await toolbar.evaluate(element => ({ top: element.getBoundingClientRect().top, position: getComputedStyle(element).position }))
    assert.equal(position.position, 'sticky')
    assert.ok(position.top >= 72 && position.top <= 78, `Toolbar top was ${position.top}`)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await fullEditor.waitFor()
    assert.equal(await fullEditor.locator('table tr').count(), 4)
    assert.match(await fullEditor.innerHTML(), /Table header/)
    assert.match(await fullEditor.innerHTML(), /color:\s*(?:rgb\(224, 49, 49\)|#e03131)/i)

    await page.goto(`${base}/notes/create?folderId=${folderId}`, { waitUntil: 'domcontentloaded' })
    await page.getByPlaceholder('Note title').fill('Full page rich note')
    const newEditor = page.getByRole('textbox', { name: 'Note', exact: true })
    await newEditor.fill('Page editor content')
    await page.getByRole('button', { name: 'Insert table', exact: true }).click()
    await page.getByRole('button', { name: 'Save note', exact: true }).click()
    await page.waitForURL('**/notes/editor/*')
    await page.getByRole('textbox', { name: 'Note', exact: true }).locator('table').waitFor()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('textbox', { name: 'Note', exact: true }).locator('table').waitFor()

    await page.evaluate(async () => {
      const request = indexedDB.open('notes-db')
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const tx = db.transaction(['notes', 'folders'], 'readwrite')
      const folderRequest = tx.objectStore('folders').getAll()
      folderRequest.onsuccess = () => tx.objectStore('notes').put({
        id: 'legacy-markdown-test', folderId: folderRequest.result[0].id, title: 'Legacy Markdown',
        content: '# Legacy heading\n\n**Bold content**\n\n```mermaid\ngraph TD\n  legacy --> converted\n```', tags: [], isPinned: false, isFavorite: false,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), isDeleted: false, sync: false, userId: '',
      })
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error) })
      db.close()
    })
    await page.goto(`${base}/notes/editor/legacy-markdown-test`, { waitUntil: 'domcontentloaded' })
    const markdown = page.getByRole('textbox', { name: 'Note', exact: true })
    await markdown.waitFor()
    assert.equal(await markdown.inputValue(), '# Legacy heading\n\n**Bold content**\n\n```mermaid\ngraph TD\n  legacy --> converted\n```')
    await markdown.fill('# Unsaved Markdown draft')
    await page.evaluate(() => { window.copiedNote = undefined })
    await page.getByRole('button', { name: 'Copy note content' }).click()
    await page.waitForFunction(() => window.copiedNote?.text === '# Unsaved Markdown draft')
    await markdown.fill('# Legacy heading\n\n**Bold content**\n\n```mermaid\ngraph TD\n  legacy --> converted\n```')
    await page.evaluate(() => { window.copyFailure = true })
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Edit as rich text' }).click()
    await page.getByRole('textbox', { name: 'Note', exact: true }).locator('h1').getByText('Legacy heading').waitFor()
    assert.equal(await page.getByRole('textbox', { name: 'Note', exact: true }).locator('strong').innerText(), 'Bold content')
    await page.getByRole('textbox', { name: 'Note', exact: true }).locator('iframe[title="Mermaid diagram"]').waitFor({ timeout: 30000 })
    await page.getByRole('button', { name: 'Copy note content' }).click()
    await page.getByText('Clipboard permission denied', { exact: true }).waitFor()
    await page.evaluate(() => { window.copyFailure = false })
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
    await browser.close()
  }
})
