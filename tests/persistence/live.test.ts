import 'fake-indexeddb/auto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { QuillClient, loginSchema } from '../../src/core/persistence/quillClient'
import { initializeSchema, registeredTables, StorageTable, registeredLocalTables } from '../../src/core/persistence/storage'
import { connectStorage, disconnectStorage, registerStorageInitializer, useStorageState } from '../../src/core/persistence/runtime'
import { hydratePreferences, preferencesDb, readSettings } from '../../src/core/persistence/preferences'
import { taskManagerDb } from '../../src/core/database/taskManagerDatabase'
import { db } from '../../src/core/database/appDatabase'
import { notesDb } from '../../src/modules/notes/data/datasources/notesDatabase'
import { stickyDb } from '../../src/modules/sticky_notes/data/stickyDatabase'
import { financeDb } from '../../src/modules/finance-goal/data/datasources/FinanceGoalDatabase'
import { createSticky, saveSticky, saveAttachment, protectSticky, unlockSticky, permanentlyDeleteSticky } from '../../src/modules/sticky_notes/data/stickyRepository'
import type { StickyNote } from '../../src/modules/sticky_notes/domain/stickyNote'
import { copyGuestData } from '../../src/core/persistence/migration'
import { localTaskManagerDb } from '../../src/core/database/taskManagerDatabase'
import { chromium, type Page } from 'playwright-core'
// @ts-expect-error The operator helper is deliberately executable plain JavaScript.
import { provisionWorkspace, readLocalTestKey } from '../../scripts/quill-workspace.mjs'

// Keep all module-owned storage registrations in this composition root.
void [taskManagerDb, db, notesDb, stickyDb, financeDb]
const enabled = process.env.APPZ_LIVE_TEST === '1'
const workspaces: Awaited<ReturnType<typeof provisionWorkspace>>[] = []
let client: QuillClient
let key: string
const database = `appz-e2e-${Date.now()}`
const connection = { endpoint: process.env.APPZ_QUILL_ENDPOINT ?? 'https://localhost:5001', database, restPath: '/api' }

beforeAll(async () => {
  if (!enabled) return
  const operator = await provisionWorkspace(connection.endpoint, await readLocalTestKey(), database)
  workspaces.push(operator)
  key = await operator.create()
  registerStorageInitializer(async active => { await initializeSchema(active); await hydratePreferences(active) })
  await connectStorage(connection, key)
  client = useStorageState.getState().client!
}, 60_000)

afterAll(async () => {
  if (!enabled) return
  await disconnectStorage()
  for (const workspace of workspaces.reverse()) await workspace.cleanup()
}, 60_000)

it.skipIf(!enabled)('round-trips every registered typed table through the real API without guest writes', async () => {
  for (const definition of registeredTables()) {
    const local = registeredLocalTables().get(definition.name)!
    const table = new StorageTable(local, definition, () => ({ client }))
    const record: Record<string, unknown> = {}
    for (const [field, type] of Object.entries(definition.fields)) {
      record[field] = type === 'boolean' ? true : type === 'integer' ? 2 : type === 'real' ? 12.5
        : type === 'json' ? { nested: ['fixture', true] } : type === 'blob' ? new Blob(['binary fixture'], { type: 'image/png' }) : 'fixture'
    }
    if ('mimeType' in record) record.mimeType = 'image/png'
    const id = `fixture-${crypto.randomUUID()}`
    record[definition.key ?? 'id'] = id
    await table.add(record)
    const actual = await table.get(id)
    if (record.blob instanceof Blob) {
      expect(await (actual as { blob: Blob }).blob.text()).toBe('binary fixture')
      delete record.blob
      delete (actual as Record<string, unknown>).blob
    }
    expect(actual).toEqual(record)
    await table.put({ ...record, [definition.key ?? 'id']: id })
    expect(await local.get(id)).toBeUndefined()
    await table.delete(id)
    expect(await table.get(id)).toBeUndefined()
  }
}, 120_000)

it.skipIf(!enabled)('preserves task transactions and rolls back a failed write', async () => {
  const now = new Date().toISOString()
  const task = { id: crypto.randomUUID(), title: 'Synthetic task', taskLevel: 0, parentTaskId: null,
    status: 'Pending' as const, priority: 'High' as const, createdAt: now, updatedAt: now,
    isDeleted: false, isArchived: false, sync: false, userId: '' }
  await taskManagerDb.transaction('rw', taskManagerDb.tasks, async tx => {
    await tx.tasks.add(task)
    expect(await tx.tasks.get(task.id)).toEqual(task)
  })
  await expect(taskManagerDb.transaction('rw', taskManagerDb.tasks, async tx => {
    await tx.tasks.put({ ...task, title: 'Must roll back' })
    throw new Error('forced rollback')
  })).rejects.toThrow('forced rollback')
  expect((await taskManagerDb.tasks.get(task.id))?.title).toBe('Synthetic task')
  await taskManagerDb.tasks.delete(task.id)
})

it.skipIf(!enabled)('pages beyond 100 records and reopens schema and remote preferences idempotently', async () => {
  const prefix = `paged-${crypto.randomUUID()}-`
  const ids = Array.from({ length: 125 }, (_, index) => `${prefix}${String(index).padStart(3, '0')}`)
  try {
    for (let offset = 0; offset < ids.length; offset += 80) {
      await client.batch(ids.slice(offset, offset + 80).map(id => ({
        op: 'insertTable', table: 'UserPreferences', value: { id, value: id, _present: ['id', 'value'] },
      })))
    }
    expect((await preferencesDb.preferences.toArray()).filter(record => record.id.startsWith(prefix)).map(record => record.id)).toEqual(ids)
    const value = JSON.stringify({ marker: 'remote preference fixture' })
    await preferencesDb.preferences.put({ id: 'user-settings', value })
    await initializeSchema(client)
    await hydratePreferences(client)
    expect(readSettings()).toBe(value)
  } finally {
    for (let offset = 0; offset < ids.length; offset += 80) {
      await client.batch(ids.slice(offset, offset + 80).map(id => ({ op: 'deleteTable', table: 'UserPreferences', key: { id } })))
    }
    await preferencesDb.preferences.delete('user-settings')
    await hydratePreferences(client)
  }
}, 60_000)

it.skipIf(!enabled)('enforces server-side workspace isolation and scoped-key administration denial', async () => {
  const other = await provisionWorkspace(connection.endpoint, await readLocalTestKey(), `${database}-other`)
  workspaces.push(other)
  const otherKey = await other.create()
  const login = loginSchema.parse(await new QuillClient(connection, '').request('/gui/auth/login', 'POST', { apiKey: otherKey }))
  const otherClient = new QuillClient({ ...connection, database: `${database}-other` }, login.accessToken)
  try {
    await expect(otherClient.request(`/admin/databases/${database}`)).rejects.toMatchObject({ status: 403 })
    await expect(client.request(`/admin/databases/${database}-other`)).rejects.toMatchObject({ status: 403 })
    await expect(client.request('/gui/api-keys')).rejects.toMatchObject({ status: 403 })
    await expect(otherClient.batch([{ op: 'queryTable', table: 'Tasks' }])).rejects.toThrow()
  } finally { await otherClient.request('/gui/auth/logout', 'POST') }
})

it.skipIf(!enabled)('preserves sticky revisions, binary content, encryption and large-payload cleanup', async () => {
  const now = new Date().toISOString()
  const note: StickyNote = { id: crypto.randomUUID(), title: 'Private synthetic sticky', text: 'Original text',
    items: null, labels: [], color: 'default', pinned: false, favorite: false, archived: false,
    deletedAt: null, reminder: null, createdAt: now, updatedAt: now, revision: 0, order: 1, icon: null }
  await createSticky(note)
  const updated = await saveSticky({ ...note, text: 'Updated text' })
  expect(updated.revision).toBe(1)
  await expect(saveSticky(note)).rejects.toThrow('changed in another tab')
  expect(await stickyDb.versions.where('noteId').equals(note.id).count()).toBe(1)
  const bytes = new Uint8Array(10 * 1024 * 1024).fill(42)
  for (let index = 0; index < 3; index++) {
    console.info(`Validating 10 MiB attachment ${index + 1}/3`)
    await saveAttachment({ id: crypto.randomUUID(), noteId: note.id, kind: 'image', name: `fixture-${index}.png`,
      mimeType: 'image/png', blob: new Blob([bytes], { type: 'image/png' }) })
  }
  console.info('Validating 30 MiB per-note quota and encrypted round-trip')
  expect(await stickyDb.attachments.where('noteId').equals(note.id).count()).toBe(3)
  await expect(saveAttachment({ id: crypto.randomUUID(), noteId: note.id, kind: 'image', name: 'over-limit.png',
    mimeType: 'image/png', blob: new Blob(['extra'], { type: 'image/png' }) })).rejects.toThrow('30 MB')
  await protectSticky(note.id, 'synthetic-test-passphrase')
  console.info('Encrypted payload committed; validating reload')
  const protectedNote = (await stickyDb.notes.get(note.id))!
  expect(protectedNote.title).toBe('Locked note')
  expect(await stickyDb.attachments.where('noteId').equals(note.id).count()).toBe(0)
  const opened = await unlockSticky(protectedNote, 'synthetic-test-passphrase')
  expect(opened.note.text).toBe('Updated text')
  expect(opened.attachments).toHaveLength(3)
  await stickyDb.notes.put({ ...protectedNote, deletedAt: now })
  await permanentlyDeleteSticky(note.id)
  expect(await stickyDb.notes.get(note.id)).toBeUndefined()
  const chunks = await client.batch([{ op: 'queryTable', table: 'AppZChunks', first: 1 }], undefined, true)
  expect(chunks[0].value).toEqual([])
}, 300_000)

it.skipIf(!enabled)('copies guest records idempotently without changing the source or overwriting remote IDs', async () => {
  const guestId = crypto.randomUUID()
  const now = new Date().toISOString()
  const task = { id: guestId, title: 'Guest fixture', taskLevel: 0, status: 'Pending' as const,
    priority: 'Low' as const, createdAt: now, updatedAt: now, isDeleted: false, isArchived: false, sync: false, userId: '' }
  await localTaskManagerDb.tasks.add(task)
  // The migration only needs browser preference access; it does not persist test credentials there.
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const originalWindow = globalThis.window
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (name: string) => name === 'appz_sync_enabled' ? 'true' : null,
  } })
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { dispatchEvent: () => true } })
  try {
    expect(await copyGuestData()).toContain('Tasks: 1 inserted')
    expect(JSON.parse(readSettings()!)).toMatchObject({ syncEnabled: true })
    await taskManagerDb.tasks.put({ ...task, title: 'Remote edit must survive' })
    expect(await copyGuestData()).toContain('Tasks: 0 inserted, 1 skipped')
    expect((await taskManagerDb.tasks.get(guestId))?.title).toBe('Remote edit must survive')
    expect(await localTaskManagerDb.tasks.get(guestId)).toEqual(task)
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow })
    await localTaskManagerDb.tasks.delete(guestId)
    await taskManagerDb.tasks.delete(guestId)
    await preferencesDb.preferences.delete('user-settings')
    await hydratePreferences(client)
  }
})

it.skipIf(!enabled || process.env.APPZ_BROWSER_TEST !== '1')('completes browser login, module saves, reload, outage handling and explicit logout', async () => {
  const browser = await chromium.launch({ executablePath: process.env.APPZ_BROWSER_EXECUTABLE, headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await context.newPage()
  const failures: string[] = []
  page.on('pageerror', error => failures.push(error.message))
  const base = process.env.APPZ_BROWSER_URL ?? 'http://localhost:19084'
  const signIn = async (target: Page) => {
    await target.goto(`${base}/settings`, { waitUntil: 'domcontentloaded' })
    await target.getByLabel('API endpoint', { exact: true }).fill(connection.endpoint)
    await target.getByLabel('Workspace database', { exact: true }).fill(database)
    await target.getByRole('button', { name: 'Save connection', exact: true }).click()
    await target.getByRole('button', { name: 'User profile menu', exact: true }).click()
    await target.getByRole('menuitem', { name: 'Key Login', exact: true }).click()
    await target.getByLabel(/^API Key/).fill(key)
    await target.getByRole('button', { name: 'Key Login', exact: true }).click()
    await target.getByText(`Storage: QuillDB / ${database}`, { exact: true }).waitFor()
  }
  try {
    await signIn(page)
    await page.evaluate(() => { history.pushState(null, '', '/tasks/create'); window.dispatchEvent(new PopStateEvent('popstate')) })
    const title = `Browser synthetic task ${Date.now()}`
    await page.getByLabel(/^Title/).fill(title)
    await page.getByRole('button', { name: 'Create Task', exact: true }).click()
    await page.getByText(title, { exact: true }).first().waitFor()
    const records = await taskManagerDb.tasks.toArray()
    const record = records.find(task => task.title === title)!
    expect(record).toBeDefined()
    await page.evaluate(() => { history.pushState(null, '', '/tasks/all'); window.dispatchEvent(new PopStateEvent('popstate')) })
    await page.getByText('List View', { exact: true }).click()
    await page.locator('main').getByText(title, { exact: true }).first().waitFor()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByText('List View', { exact: true }).click()
    await page.locator('main').getByText(title, { exact: true }).first().waitFor()
    await page.evaluate(() => { history.pushState(null, '', '/notes'); window.dispatchEvent(new PopStateEvent('popstate')) })
    await page.getByRole('button', { name: 'New Folder', exact: true }).click()
    await page.getByLabel(/^Folder Name/).fill(title)
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    expect((await notesDb.folders.toArray()).some(folder => folder.name === title)).toBe(true)
    await page.evaluate(() => { history.pushState(null, '', '/sticky-notes'); window.dispatchEvent(new PopStateEvent('popstate')) })
    await page.getByRole('button', { name: 'New note', exact: true }).click()
    await page.getByRole('dialog').getByLabel('Title', { exact: true }).fill(title)
    await page.getByRole('button', { name: 'Close sticky note', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    expect((await stickyDb.notes.toArray()).some(note => note.title === title)).toBe(true)
    await page.evaluate(() => { history.pushState(null, '', '/finance/investors'); window.dispatchEvent(new PopStateEvent('popstate')) })
    await page.getByRole('button', { name: 'Add Investor', exact: true }).click()
    await page.getByLabel(/^Investor Name/).fill(title)
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    expect((await financeDb.investors.toArray()).some(investor => investor.name === title)).toBe(true)
    for (const [route, heading] of [
      ['/notes', 'Folders'], ['/sticky-notes', 'Sticky Notes'], ['/finance/dashboard', 'Finance Goal Dashboard'],
      ['/settings/break-timer', 'Break Timer Settings'], ['/notifications', 'Notifications'],
    ]) {
      await page.evaluate(route => { history.pushState(null, '', route); window.dispatchEvent(new PopStateEvent('popstate')) }, route)
      await page.locator('main').getByText(heading, { exact: true }).first().waitFor()
    }
    await page.evaluate(() => { history.pushState(null, '', '/tasks/create'); window.dispatchEvent(new PopStateEvent('popstate')) })
    await page.getByLabel(/^Title/).fill(`${title} offline`)
    await page.route(`${connection.endpoint}/**`, route => route.abort())
    await page.getByRole('button', { name: 'Create Task', exact: true }).click()
    await page.getByText(/QuillDB did not confirm the operation/).first().waitFor()
    expect(page.url()).toContain('/tasks/create')
    await page.unroute(`${connection.endpoint}/**`)
    expect((await taskManagerDb.tasks.toArray()).some(task => task.title === `${title} offline`)).toBe(false)
    await page.locator('.mantine-Notification-root').filter({ hasText: 'QuillDB operation failed' }).getByRole('button').first().click()
    await page.locator('.mantine-Notification-root').filter({ hasText: 'Failed to Create Task' }).getByRole('button').first().click()
    await page.evaluate(() => { history.pushState(null, '', '/finance/investors'); window.dispatchEvent(new PopStateEvent('popstate')) })
    await page.getByRole('button', { name: 'Add Investor', exact: true }).click()
    await page.getByLabel(/^Investor Name/).fill(`${title} offline`)
    await page.route(`${connection.endpoint}/**`, route => route.abort())
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('dialog').getByRole('alert').getByText(/QuillDB did not confirm/).waitFor()
    expect(await page.getByLabel(/^Investor Name/).inputValue()).toBe(`${title} offline`)
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.unroute(`${connection.endpoint}/**`)
    expect((await financeDb.investors.toArray()).some(investor => investor.name === `${title} offline`)).toBe(false)
    await page.locator('.mantine-Notification-root').filter({ hasText: 'QuillDB operation failed' }).getByRole('button').first().click()
    await page.getByRole('button', { name: 'User profile menu', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Key Logout', exact: true }).click()
    await page.getByText('Guest', { exact: true }).first().waitFor()
    expect(await page.evaluate(async () => {
      const request = indexedDB.open('appz-persistence-device')
      return new Promise<boolean>((resolve, reject) => {
        request.onerror = () => reject(new Error('Cannot inspect local credential storage.'))
        request.onsuccess = () => {
          const transaction = request.result.transaction('connections')
          const lookup = transaction.objectStore('connections').get('active')
          lookup.onsuccess = () => { resolve(!lookup.result?.apiKey && lookup.result?.selected === false); request.result.close() }
          lookup.onerror = () => reject(new Error('Cannot inspect saved connection.'))
        }
      })
    })).toBe(true)
    const secondDevice = await browser.newContext({ reducedMotion: 'reduce' })
    try {
      const restored = await secondDevice.newPage()
      restored.on('pageerror', error => failures.push(error.message))
      await signIn(restored)
      await restored.evaluate(() => { history.pushState(null, '', '/tasks/all'); window.dispatchEvent(new PopStateEvent('popstate')) })
      await restored.getByText('List View', { exact: true }).click()
      await restored.locator('main').getByText(title, { exact: true }).first().waitFor()
      await restored.getByRole('button', { name: 'User profile menu', exact: true }).click()
      await restored.getByRole('menuitem', { name: 'Key Logout', exact: true }).click()
      await restored.getByText('Guest', { exact: true }).first().waitFor()
    } finally { await secondDevice.close() }
    expect(failures).toEqual([])
    await taskManagerDb.tasks.delete(record.id)
    for (const folder of (await notesDb.folders.toArray()).filter(folder => folder.name === title)) await notesDb.folders.delete(folder.id)
    for (const note of (await stickyDb.notes.toArray()).filter(note => note.title === title)) {
      await stickyDb.notes.put({ ...note, deletedAt: new Date().toISOString() })
      await permanentlyDeleteSticky(note.id)
    }
    for (const investor of (await financeDb.investors.toArray()).filter(investor => investor.name === title)) await financeDb.investors.delete(investor.id)
  } finally { await context.close(); await browser.close() }
}, 120_000)
