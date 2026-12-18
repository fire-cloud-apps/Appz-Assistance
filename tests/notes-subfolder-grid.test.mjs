import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('Subfolders show responsive cards with active note counts and working actions', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 90_000,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'
  try {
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
      const folders = tx.objectStore('folders')
      folders.put({ id: 'grid-parent', parentId: null, level: 1, name: 'Grid parent', createdAt: now, updatedAt: now, isDeleted: false })
      for (let i = 1; i <= 3; i++) {
        folders.put({ id: `grid-${i}`, parentId: 'grid-parent', level: 2, name: `Subfolder ${i}`, description: `Description ${i}`, createdAt: now, updatedAt: now, isDeleted: false })
      }
      const notes = tx.objectStore('notes')
      for (const [id, folderId, isDeleted] of [['one', 'grid-2', false], ['two', 'grid-3', false], ['three', 'grid-3', false], ['deleted', 'grid-3', true]]) {
        notes.put({ id, folderId, title: id, content: '', isPinned: false, isFavorite: false, createdAt: now, updatedAt: now, isDeleted, sync: false, userId: '' })
      }
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error) })
      db.close()
    })
    await page.goto(`${base}/notes/folder/grid-parent`, { waitUntil: 'domcontentloaded' })
    const cards = [1, 2, 3].map(i => page.getByRole('button', { name: `Open Subfolder ${i}` }).locator('xpath=../..').locator('xpath=..'))
    for (let i = 0; i < cards.length; i++) {
      await cards[i].getByText(`${i} notes`, { exact: true }).waitFor()
      assert.equal(await cards[i].getByText(`Description ${i + 1}`, { exact: true }).count(), 1)
      assert.equal(await cards[i].getByRole('button', { name: `Open Subfolder ${i + 1}` }).locator('svg').count(), 1)
    }

    const positions = async () => Promise.all(cards.map(card => card.boundingBox()))
    let boxes = await positions()
    assert.equal(boxes[0].y, boxes[2].y)
    assert.ok(boxes[0].x < boxes[1].x && boxes[1].x < boxes[2].x)
    await page.setViewportSize({ width: 900, height: 900 })
    boxes = await positions()
    assert.equal(boxes[0].y, boxes[1].y)
    assert.ok(boxes[2].y > boxes[0].y)
    await page.setViewportSize({ width: 390, height: 900 })
    boxes = await positions()
    assert.ok(boxes[1].y > boxes[0].y && boxes[2].y > boxes[1].y)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('button', { name: 'Actions for Subfolder 2' }).click()
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
    await page.getByRole('dialog', { name: 'Edit Folder' }).waitFor()
    assert.match(page.url(), /grid-parent$/)
    await page.keyboard.press('Escape')
    await page.getByRole('dialog', { name: 'Edit Folder' }).waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Open Subfolder 2' }).click()
    await page.waitForURL('**/notes/folder/grid-2')
  } finally {
    await context.close()
    await browser.close()
  }
})
