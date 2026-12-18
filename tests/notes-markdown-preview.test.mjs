import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('Notes Markdown preview renders typed Markdown and mixed rich text without converting the draft', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 90_000,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'
  try {
    await page.route(/^https:\/\/[^/]+\.clarity\.ms\//, route => route.abort())
    await page.goto(`${base}/notes/create`, { waitUntil: 'domcontentloaded' })
    const editor = page.getByRole('textbox', { name: 'Note', exact: true })
    const preview = page.getByRole('region', { name: 'Note Markdown preview', exact: true })
    const markdownButton = page.getByRole('button', { name: 'Markdown preview', exact: true })
    await markdownButton.click()
    await preview.getByText('Nothing to preview yet.', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await editor.fill('# Plain Markdown title')
    await markdownButton.click()
    await preview.getByRole('heading', { name: 'Plain Markdown title', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    assert.equal(await editor.innerText(), '# Plain Markdown title')
    await editor.fill('')
    await editor.evaluate(element => {
      element.focus()
      const data = new DataTransfer()
      data.setData('text/html', '<p># Markdown title</p><p>**Typed bold** and *typed italic*</p><p>- First<br>- Second</p><p>&gt; Typed quote</p><p>| Name | Value |<br>| --- | --- |<br>| A | B |</p><h2>Rich heading</h2><p><strong>Rich bold</strong> and **mixed bold**</p>')
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })

    await editor.getByText('Rich heading', { exact: true }).waitFor()
    const original = await editor.innerHTML()
    await markdownButton.click()
    await preview.getByRole('heading', { name: 'Markdown title', exact: true }).waitFor()
    assert.equal(await preview.locator('strong').allTextContents().then(values => values.includes('Typed bold') && values.includes('Rich bold') && values.includes('mixed bold')), true)
    assert.equal(await preview.locator('em').innerText(), 'typed italic')
    assert.equal(await preview.locator('li').count(), 2)
    assert.match(await preview.locator('blockquote').innerText(), /Typed quote/)
    assert.equal(await preview.locator('table').count(), 1)
    await preview.getByRole('heading', { name: 'Rich heading', exact: true }).waitFor()
    assert.equal(await markdownButton.getAttribute('aria-pressed'), 'true')
    assert.equal(await page.getByRole('button', { name: 'Preview', exact: true }).getAttribute('aria-pressed'), 'false')
    assert.equal(await editor.isVisible(), false)
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    await editor.waitFor()
    assert.equal(await editor.innerHTML(), original)
    assert.equal(await editor.getAttribute('contenteditable'), 'false')
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    assert.equal(await editor.getAttribute('contenteditable'), 'true')
    assert.equal(await editor.innerHTML(), original)
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Edit as Markdown', exact: true }).click()
    const source = page.locator('textarea[aria-label="Note"]')
    await source.fill('# Legacy draft\n\n**Markdown source**')
    await page.setViewportSize({ width: 375, height: 812 })
    await markdownButton.click()
    await preview.getByRole('heading', { name: 'Legacy draft', exact: true }).waitFor()
    assert.equal(await preview.locator('strong').innerText(), 'Markdown source')
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    assert.equal(await source.inputValue(), '# Legacy draft\n\n**Markdown source**')
    const htmlSource = '<table onclick="alert(1)" style="position:fixed"><tr><td colspan="2">Legacy merged cell</td></tr><tr><td><a href="javascript:alert(1)">Unsafe link</a></td><td>Safe cell</td></tr></table>\n\n<script>alert(1)</script><iframe src="https://example.test"></iframe>'
    await source.fill(htmlSource)
    await markdownButton.click()
    await preview.locator('td[colspan="2"]').waitFor()
    assert.equal(await preview.locator('td[colspan="2"]').innerText(), 'Legacy merged cell')
    assert.equal(await preview.locator('script, iframe, [onclick], [style], a[href^="javascript:"]').count(), 0)
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    assert.equal(await source.inputValue(), htmlSource)
  } finally {
    await context.close()
    await browser.close()
  }
})

for (const { name, html, rows, span, multiline } of [
  {
    name: 'Markdown table rows entered as separate paragraphs',
    html: '<p>| Name | Value |</p><p>| --- | --- |</p><p>| A | B |</p><p>| C | D |</p>',
    rows: 3,
  },
  {
    name: 'Markdown table rows without outside pipes alongside prose',
    html: '<p>Keep A | B as prose.</p><p>Name | Value</p><p>:- | -:</p><p>A | B</p><p>C | D</p>',
    rows: 3,
  },
  {
    name: 'rich-text table with paragraph cell content',
    html: '<table><tr><th><p>Name</p></th><th><p>Value</p></th></tr><tr><td><p>A</p></td><td><p>B</p></td></tr><tr><td><p><strong>C</strong></p></td><td><p>D</p><p>Second paragraph | value</p></td></tr></table>',
    rows: 3,
    multiline: true,
  },
  {
    name: 'rich-text table without a header row',
    html: '<table><tr><td><p>A</p></td><td><p>B</p></td></tr><tr><td><p>C</p></td><td><p>D</p></td></tr></table>',
    rows: 2,
  },
  {
    name: 'rich-text table with merged cells',
    html: '<table><tr><th colspan="2"><p>Merged heading</p></th></tr><tr><td><p>A</p></td><td><p>B</p></td></tr><tr><td rowspan="2"><p>C</p></td><td><p>D</p></td></tr><tr><td><p>E</p></td></tr></table>',
    rows: 4,
    span: true,
  },
]) {
  test(`Notes Markdown preview renders ${name} without changing the draft`, {
    skip: process.env.APPZ_BROWSER_TEST !== '1',
    timeout: 60_000,
  }, async () => {
    const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })
    const page = await context.newPage()
    try {
      await page.route(/^https:\/\/[^/]+\.clarity\.ms\//, route => route.abort())
      await page.goto(`${process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'}/notes/create`, { waitUntil: 'domcontentloaded' })
      const editor = page.getByRole('textbox', { name: 'Note', exact: true })
      await editor.waitFor()
      await editor.evaluate((element, source) => {
        element.focus()
        const data = new DataTransfer()
        data.setData('text/html', source)
        element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
      }, html)
      const original = await editor.innerHTML()
      await page.getByRole('button', { name: 'Markdown preview', exact: true }).click()
      const preview = page.getByRole('region', { name: 'Note Markdown preview', exact: true })
      await preview.waitFor()
      assert.equal(await preview.locator('table').count(), 1, await preview.innerHTML())
      assert.equal(await preview.locator('tr').count(), rows, await preview.innerHTML())
      assert.equal(await preview.locator('td').filter({ hasText: /^A$/ }).count(), 1)
      assert.equal(await preview.locator('td').filter({ hasText: /^B$/ }).count(), 1)
      if (span) {
        assert.equal(await preview.locator('th[colspan="2"]').innerText(), 'Merged heading')
        assert.equal(await preview.locator('td[rowspan="2"]').innerText(), 'C')
      }
      if (multiline) {
        assert.equal(await preview.locator('td').nth(2).locator('strong').innerText(), 'C')
        assert.equal(await preview.locator('td').nth(3).innerText(), 'D\nSecond paragraph | value')
      }
      await page.setViewportSize({ width: 375, height: 812 })
      assert.equal(await preview.locator('table').isVisible(), true)
      assert.equal(await preview.evaluate(element => element.getBoundingClientRect().right <= innerWidth), true)
      await page.getByRole('button', { name: 'Edit', exact: true }).click()
      assert.equal(await editor.innerHTML(), original)
    } finally {
      await context.close()
      await browser.close()
    }
  })
}
