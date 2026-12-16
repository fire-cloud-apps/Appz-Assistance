import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('Task and Sticky Notes editor icon buttons preserve drafts and default modes', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 120_000,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await context.newPage()
  const base = process.env.APPZ_BROWSER_URL ?? 'http://127.0.0.1:19084'
  try {
    await page.goto(`${base}/tasks/create`, { waitUntil: 'domcontentloaded' })
    const description = page.getByRole('textbox', { name: 'Description' })
    await description.fill('**Task draft**')
    const taskModes = page.getByRole('group', { name: 'Description mode' })
    const edit = taskModes.getByRole('button', { name: 'Edit', exact: true })
    const preview = taskModes.getByRole('button', { name: 'Preview', exact: true })
    assert.equal(await edit.getAttribute('aria-pressed'), 'true')
    assert.equal(await preview.locator('svg').count(), 1)
    await preview.focus()
    await page.keyboard.press('Enter')
    assert.equal(await preview.getAttribute('aria-pressed'), 'true')
    await page.getByRole('region', { name: 'Description preview' }).getByText('Task draft').waitFor()
    await edit.click()
    assert.equal(await description.inputValue(), '**Task draft**')
    await preview.hover()
    await page.getByRole('tooltip', { name: 'Preview' }).waitFor()

    await page.goto(`${base}/sticky-notes`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'New note', exact: true }).click()
    const sticky = page.getByRole('dialog')
    const stickyModes = sticky.getByRole('group', { name: 'Note mode' })
    const stickyPreview = stickyModes.getByRole('button', { name: 'Preview', exact: true })
    assert.equal(await stickyPreview.getAttribute('aria-pressed'), 'true')
    await stickyModes.getByRole('button', { name: 'Edit', exact: true }).click()
    await sticky.getByRole('textbox', { name: 'Note', exact: true }).fill('# Sticky draft')
    await stickyPreview.click()
    await sticky.getByRole('region', { name: 'Note preview' }).getByRole('heading', { name: 'Sticky draft' }).waitFor()
    await stickyModes.getByRole('button', { name: 'Edit', exact: true }).click()
    assert.equal(await sticky.getByRole('textbox', { name: 'Note', exact: true }).inputValue(), '# Sticky draft')
  } finally {
    await context.close()
    await browser.close()
  }
})
