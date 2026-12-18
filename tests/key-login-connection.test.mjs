import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('Key Login uses saved device settings across reload, logout, and connection changes', {
  skip: process.env.APPZ_BROWSER_TEST !== '1',
  timeout: 120_000,
}, async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'
  let workspace = 'appz-localhost'
  const loginEndpoints = []
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    await page.route(/^https:\/\/localhost:(1980|1981)\//, async route => {
      const url = new URL(route.request().url())
      if (url.pathname === '/gui/auth/login') {
        loginEndpoints.push(url.origin)
        await route.fulfill({ json: { accessToken: 'fixture-token', role: 'admin', expiresAt: new Date(Date.now() + 3_600_000).toISOString() } })
      } else if (url.pathname === '/gui/settings') {
        await route.fulfill({ json: { databaseScoped: true } })
      } else if (url.pathname === '/admin/databases') {
        await route.fulfill({ json: { value: [{ name: workspace }] } })
      } else if (url.pathname === '/gui/auth/logout') {
        await route.fulfill({ status: 204 })
      } else if (url.pathname.endsWith('/$transactions')) {
        assert.equal(route.request().postDataJSON().database, workspace)
        await route.fulfill({ json: { id: 'fixture-transaction' } })
      } else if (url.pathname.endsWith('/commit')) {
        await route.fulfill({ json: { state: 'Committed' } })
      } else if (url.pathname.endsWith('/rollback')) {
        await route.fulfill({ json: { state: 'RolledBack' } })
      } else if (url.pathname.endsWith('/$batch')) {
        const body = route.request().postDataJSON()
        if (!route.request().headers()['x-quill-transaction-id']) assert.equal(body.database, workspace)
        await route.fulfill({ json: {
          committed: !body.readOnly,
          results: body.operations.map(operation => ({
            status: operation.op === 'getTable' ? 404 : 200,
            value: operation.op === 'catalog' ? { tables: [] } : [],
          })),
        } })
      } else {
        throw new Error(`Unexpected storage request: ${url.pathname}`)
      }
    })
    const savedConnection = () => page.evaluate(async () => {
      const request = indexedDB.open('appz-persistence-device')
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const get = db.transaction('connections').objectStore('connections').get('active')
      const saved = await new Promise((resolve, reject) => {
        get.onsuccess = () => resolve(get.result)
        get.onerror = () => reject(get.error)
      })
      db.close()
      return saved
    })
    const openLogin = async (endpoint, database) => {
      await page.getByRole('button', { name: 'User profile menu' }).click()
      await page.getByRole('menuitem', { name: 'Key Login', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Key Login' })
      await dialog.getByText(`Connect to ${database} at ${endpoint}. Configure a different endpoint in Settings.`, { exact: true }).waitFor()
      return dialog
    }
    const save = async (endpoint, database) => {
      await page.getByLabel('API endpoint', { exact: true }).fill(endpoint)
      await page.getByLabel('Workspace database', { exact: true }).fill(database)
      await page.getByRole('button', { name: 'Save connection' }).click()
      await page.getByText('Connection saved. Open Key Login in the profile menu.', { exact: true }).waitFor()
      const saved = await savedConnection()
      assert.equal(saved.endpoint, endpoint)
      assert.equal(saved.database, database)
      assert.equal(saved.selected, false)
      assert.equal(saved.apiKey, undefined)
    }

    await page.goto(`${base}/settings`, { waitUntil: 'domcontentloaded' })
    await save('https://localhost:1980', workspace)
    let dialog = await openLogin('https://localhost:1980', workspace)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.reload({ waitUntil: 'domcontentloaded' })
    assert.equal(await page.getByLabel('API endpoint', { exact: true }).inputValue(), 'https://localhost:1980')
    dialog = await openLogin('https://localhost:1980', workspace)
    await dialog.getByLabel(/^API Key/).fill('fixture-key')
    await dialog.getByRole('button', { name: 'Key Login', exact: true }).click()
    await page.getByText(`Storage: QuillDB / ${workspace}`, { exact: true }).waitFor()
    assert.equal((await savedConnection()).selected, true)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByText(`Storage: QuillDB / ${workspace}`, { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Key Logout', exact: true }).click()
    await page.getByText('Storage: Guest / IndexedDB', { exact: true }).waitFor()
    const loggedOut = await savedConnection()
    assert.equal(loggedOut.endpoint, 'https://localhost:1980')
    assert.equal(loggedOut.database, workspace)
    assert.equal(loggedOut.selected, false)
    assert.equal(loggedOut.apiKey, undefined)
    await page.reload({ waitUntil: 'domcontentloaded' })
    dialog = await openLogin('https://localhost:1980', workspace)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.deepEqual(loginEndpoints, ['https://localhost:1980', 'https://localhost:1980'])

    workspace = 'appz-updated'
    await save('https://localhost:1981', workspace)
    await page.reload({ waitUntil: 'domcontentloaded' })
    dialog = await openLogin('https://localhost:1981', workspace)
    await dialog.getByLabel(/^API Key/).fill('fixture-key')
    await dialog.getByRole('button', { name: 'Key Login', exact: true }).click()
    await page.getByText(`Storage: QuillDB / ${workspace}`, { exact: true }).waitFor()
    assert.equal(loginEndpoints.at(-1), 'https://localhost:1981')
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
    await browser.close()
  }
})
