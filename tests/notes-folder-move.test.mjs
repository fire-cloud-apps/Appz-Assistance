import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('Notes folders move with their contents between nested destinations and the top level', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 120_000,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    await page.route(/^https:\/\/[^/]+\.clarity\.ms\//, route => route.abort())
    await page.route('https://api.iconify.design/**', route => route.abort())
    await page.goto(`${base}/notes`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'New Folder', exact: true }).waitFor()
    await page.evaluate(async () => {
      const request = indexedDB.open('notes-db')
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const tx = db.transaction(['folders', 'notes'], 'readwrite')
      const now = new Date().toISOString()
      for (const [id, name, parentId, level] of [
        ['projects', 'Projects', null, 1], ['archive', 'Archive', null, 1],
        ['year', '2026', 'archive', 2], ['research', 'Research', 'projects', 2],
        ['drafts', 'Drafts', 'research', 3],
      ]) {
        tx.objectStore('folders').put({ id, name, parentId, level, createdAt: now, updatedAt: now, isDeleted: false })
      }
      for (const folderId of ['research', 'drafts']) {
        tx.objectStore('notes').put({
          id: `note-${folderId}`, folderId, title: `Note in ${folderId}`, content: 'Preserved content',
          contentHtml: '<p>Preserved content</p>', tags: ['keep'], isPinned: true, isFavorite: true,
          createdAt: now, updatedAt: now, isDeleted: false, sync: false, userId: '',
        })
      }
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error) })
      db.close()
    })
    const records = () => page.evaluate(async () => {
      const request = indexedDB.open('notes-db')
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const tx = db.transaction(['folders', 'notes'])
      const read = table => new Promise((resolve, reject) => {
        const request = tx.objectStore(table).getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const [folders, notes] = await Promise.all([read('folders'), read('notes')])
      db.close()
      return { folders, notes }
    })
    const initial = await records()
    await page.goto(`${base}/notes/folder/projects`, { waitUntil: 'domcontentloaded' })
    const navigation = page.getByRole('group', { name: 'Note folders', exact: true })
    await page.getByRole('button', { name: 'Expand Projects', exact: true }).click()
    await navigation.getByRole('button', { name: 'Research', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Actions for Research', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Move', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Move Folder', exact: true })
    const destination = dialog.getByLabel('Destination', { exact: true })
    const options = await destination.locator('option').allTextContents()
    assert.ok(options.includes('Archive / 2026'))
    assert.ok(!options.some(option => option.includes('Research') || option.includes('Drafts')))
    await destination.selectOption('projects')
    assert.equal(await dialog.getByRole('button', { name: 'Move', exact: true }).isDisabled(), true)
    await destination.selectOption('year')
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(await records(), initial)

    await page.getByRole('button', { name: 'Actions for Research', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Move', exact: true }).click()
    await destination.selectOption('year')
    await dialog.getByRole('button', { name: 'Move', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Open Research', exact: true }).waitFor({ state: 'hidden' })
    await navigation.getByRole('button', { name: 'Research', exact: true }).waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Expand Archive', exact: true }).click()
    await page.getByRole('button', { name: 'Expand 2026', exact: true }).click()
    await navigation.getByRole('button', { name: 'Research', exact: true }).waitFor()
    let saved = await records()
    assert.deepEqual(saved.notes, initial.notes)
    assert.equal(saved.folders.find(folder => folder.id === 'research').parentId, 'year')
    assert.equal(saved.folders.find(folder => folder.id === 'drafts').level, 4)
    await page.goto(`${base}/notes/folder/year`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Open Research', exact: true }).click()
    await page.waitForURL('**/notes/folder/research')
    await page.getByRole('link', { name: 'Archive', exact: true }).waitFor()
    await page.getByRole('link', { name: '2026', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Open Note in research', exact: true }).waitFor()
    await page.getByRole('button', { name: 'New Subfolder', exact: true }).click()
    await page.getByRole('dialog', { name: 'Create Folder', exact: true }).getByLabel('Folder Name').fill('New nested folder')
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Open New nested folder', exact: true }).waitFor()
    saved = await records()
    assert.equal(saved.folders.find(folder => folder.name === 'New nested folder').level, 4)

    await page.setViewportSize({ width: 375, height: 812 })
    await page.getByRole('button', { name: 'Move Folder', exact: true }).click()
    await destination.selectOption('')
    await dialog.getByRole('button', { name: 'Move', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    saved = await records()
    assert.equal(saved.folders.find(folder => folder.id === 'research').parentId, null)
    assert.equal(saved.folders.find(folder => folder.id === 'drafts').level, 2)
    assert.deepEqual(saved.notes, initial.notes)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Open Drafts', exact: true }).click()
    await page.waitForURL('**/notes/folder/drafts')
    await page.getByRole('link', { name: 'Research', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Open Note in drafts', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.waitForURL('**/notes/folder/research')
    await page.goto(`${base}/notes`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Actions for Research', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Move', exact: true }).click()
    await destination.selectOption('projects')
    await dialog.getByRole('button', { name: 'Move', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Open Research', exact: true }).waitFor({ state: 'hidden' })
    assert.equal((await records()).folders.find(folder => folder.id === 'research').parentId, 'projects')
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
    await browser.close()
  }
})
