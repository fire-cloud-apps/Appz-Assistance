import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('Notification bell polls every 30 seconds and refreshes after marking read', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 90_000,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'
  try {
    await page.clock.install()
    await page.goto(`${base}/notes`, { waitUntil: 'domcontentloaded' })
    const bell = page.getByRole('button', { name: 'Notifications', exact: true })
    await bell.click()
    await page.getByText('No notifications', { exact: true }).waitFor()
    await page.clock.pauseAt(new Date(Date.now() + 1000))
    await page.evaluate(async () => {
      const request = indexedDB.open('appz-db')
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const tx = db.transaction('inAppNotifications', 'readwrite')
      tx.objectStore('inAppNotifications').put({
        id: 'poll-test', type: 'task_created', title: 'Polling test notification', message: 'Test',
        taskId: null, taskTitle: null, taskRoute: null, isRead: false,
        createdAt: new Date().toISOString(), readAt: null,
      })
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error) })
      db.close()
    })
    await page.clock.runFor(27_000)
    assert.equal(await bell.getByText('1', { exact: true }).count(), 0)
    assert.equal(await page.getByText('Polling test notification', { exact: true }).count(), 0)
    await page.clock.runFor(4_000)
    await bell.getByText('1', { exact: true }).waitFor()
    await page.getByText('Polling test notification', { exact: true }).waitFor()
    await page.getByText('Polling test notification', { exact: true }).click()
    await page.clock.runFor(500)
    await bell.getByText('1', { exact: true }).waitFor({ state: 'hidden' })
  } finally {
    await context.close()
    await browser.close()
  }
})
