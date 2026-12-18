import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('Notes icons persist in both editors, folder navigation, and note lists', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 90_000,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19087'
  try {
    await page.route('https://api.iconify.design/**', async route => {
      const url = new URL(route.request().url())
      if (url.pathname === '/search') {
        await route.fulfill({ json: { icons: ['lucide:book'] } })
      } else if (url.pathname === '/lucide/book.svg') {
        await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>' })
      } else {
        await route.abort()
      }
    })
    const selectIcon = async () => {
      await page.getByRole('button', { name: 'Choose note icon' }).click()
      const picker = page.getByRole('dialog', { name: 'Search Iconify icons' })
      await picker.getByLabel('Search icon sets').fill('book')
      await picker.getByRole('button', { name: 'Select lucide:book' }).click()
      await picker.waitFor({ state: 'hidden' })
    }
    const savedIcon = async title => page.waitForFunction(async title => {
      const request = indexedDB.open('notes-db')
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const transaction = db.transaction('notes')
      const all = transaction.objectStore('notes').getAll()
      const notes = await new Promise((resolve, reject) => {
        all.onsuccess = () => resolve(all.result)
        all.onerror = () => reject(all.error)
      })
      db.close()
      return notes.find(note => note.title === title)?.icon?.name === 'lucide:book'
    }, title)

    await page.goto(`${base}/notes`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'New Folder', exact: true }).click()
    await page.getByLabel(/^Folder Name/).fill('Icon test folder')
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.getByText('Icon test folder', { exact: true }).first().click()
    await page.waitForURL('**/notes/folder/*')
    const folderId = page.url().split('/').pop()
    await page.getByRole('button', { name: 'New Note', exact: true }).first().click()
    await page.getByRole('dialog', { name: 'Create Note' }).getByLabel('Title').fill('Icon note')
    await selectIcon()
    const createDialog = page.getByRole('dialog', { name: 'Create Note' })
    assert.equal(await createDialog.getByRole('button', { name: 'Choose note icon' }).locator('span[style*="mask"]').count(), 1)
    assert.equal((await createDialog.getByRole('button', { name: 'Choose note icon' }).locator('span[style*="mask"]').boundingBox()).width, 26)
    await createDialog.getByRole('button', { name: 'Create', exact: true }).click()
    await createDialog.waitFor({ state: 'hidden' })
    await savedIcon('Icon note')
    const listedIcon = page.getByRole('button', { name: 'Open Icon note', exact: true }).locator('span[style*="mask"]')
    await listedIcon.waitFor()
    assert.equal((await listedIcon.boundingBox()).width, 18)
    assert.equal(await listedIcon.evaluate(element => getComputedStyle(element).backgroundColor !== 'rgba(0, 0, 0, 0)'), true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await listedIcon.waitFor()
    await page.getByRole('button', { name: 'Expand Icon test folder' }).click()
    const navNote = page.getByRole('group', { name: 'Note folders' }).getByRole('button', { name: 'Icon note' })
    await navNote.locator('span[style*="mask"]').waitFor()
    assert.equal((await navNote.locator('span[style*="mask"]').boundingBox()).width, 18)
    await navNote.click()
    await page.getByRole('button', { name: 'Choose note icon' }).locator('span[style*="mask"]').waitFor()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Choose note icon' }).locator('span[style*="mask"]').waitFor()
    await page.getByRole('button', { name: 'Expand Icon test folder' }).click()
    await navNote.locator('span[style*="mask"]').waitFor()
    await page.getByRole('button', { name: 'Choose note icon' }).click()
    await page.getByRole('dialog', { name: 'Search Iconify icons' }).getByRole('button', { name: 'Remove note icon' }).click()
    await page.waitForFunction(async () => {
      const request = indexedDB.open('notes-db')
      const db = await new Promise(resolve => { request.onsuccess = () => resolve(request.result) })
      const all = db.transaction('notes').objectStore('notes').getAll()
      const notes = await new Promise(resolve => { all.onsuccess = () => resolve(all.result) })
      db.close()
      return notes.find(note => note.title === 'Icon note')?.icon === null
    })
    await page.waitForFunction(() => {
      const nav = document.querySelector('[aria-label="Note folders"]')
      const button = [...(nav?.querySelectorAll('button') ?? [])].find(item => item.textContent?.trim() === 'Icon note')
      return button && !button.querySelector('span[style*="mask"]')
    })
    await page.reload({ waitUntil: 'domcontentloaded' })
    assert.equal(await page.getByRole('button', { name: 'Choose note icon' }).locator('span[style*="mask"]').count(), 0)
    await page.goto(`${base}/notes/folder/${folderId}`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Open Icon note', exact: true }).waitFor()
    assert.equal(await listedIcon.count(), 0)

    await page.goto(`${base}/notes/create?folderId=${folderId}`, { waitUntil: 'domcontentloaded' })
    await page.getByPlaceholder('Note title').fill('Full page icon note')
    await selectIcon()
    await page.getByRole('button', { name: 'Save note' }).click()
    await page.waitForURL('**/notes/editor/*')
    await savedIcon('Full page icon note')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Choose note icon' }).locator('span[style*="mask"]').waitFor()
    await page.goto(`${base}/notes`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Open Full page icon note', exact: true }).locator('span[style*="mask"]').waitFor()

    await page.goto(`${base}/sticky-notes`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'New note', exact: true }).click()
    const sticky = page.getByRole('dialog', { name: 'Edit sticky note' })
    await sticky.getByRole('button', { name: 'solar:pin-linear' }).click()
    const picker = page.getByRole('dialog', { name: 'Search Iconify icons' })
    await picker.getByLabel('Search icon sets').fill('book')
    await picker.getByRole('button', { name: 'Select lucide:book' }).click()
    await picker.waitFor({ state: 'hidden' })
    await sticky.getByRole('button', { name: 'lucide:book' }).waitFor()
    await sticky.getByText('Saved locally').waitFor()
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
    await browser.close()
  }
})
