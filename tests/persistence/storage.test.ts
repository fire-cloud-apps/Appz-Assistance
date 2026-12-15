import 'fake-indexeddb/auto'
import Dexie, { type Table } from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QuillClient, validateConnection } from '../../src/core/persistence/quillClient'
import { createStorageDatabase } from '../../src/core/persistence/storage'
import { useStorageState } from '../../src/core/persistence/runtime'

interface Item { id: string; enabled: boolean; amount: number; optional?: string; nullable?: string | null }
class TestDatabase extends Dexie {
  items!: Table<Item, string>
  constructor() { super(`appz-unit-${crypto.randomUUID()}`); this.version(1).stores({ items: 'id' }) }
}
const connection = { endpoint: 'https://localhost:5001', database: 'appz-unit', restPath: '/api' }
afterEach(() => {
  vi.unstubAllGlobals()
  useStorageState.setState({ status: 'guest', client: null })
})

describe('storage boundaries', () => {
  it('rejects insecure remote endpoints, embedded credentials and shared database names', () => {
    expect(() => validateConnection({ ...connection, endpoint: 'http://example.test' })).toThrow()
    expect(() => validateConnection({ ...connection, endpoint: 'https://user:secret@example.test' })).toThrow()
    expect(() => validateConnection({ ...connection, database: 'AppZ' })).toThrow()
    expect(validateConnection({ ...connection, endpoint: 'http://localhost:5000/' }).endpoint).toBe('http://localhost:5000')
  })

  it('keeps guest CRUD local and refuses a disconnected remote write', async () => {
    const local = new TestDatabase()
    const database = createStorageDatabase<{ items: Item }>(local, {
      items: { name: `Items${crypto.randomUUID().replaceAll('-', '')}`, fields: { id: 'text', enabled: 'boolean', amount: 'real', optional: 'text', nullable: 'text' } },
    })
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    useStorageState.setState({ status: 'guest' })
    await database.items.add({ id: 'guest', enabled: true, amount: 1.25 })
    expect((await database.items.get('guest'))?.enabled).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    useStorageState.setState({ status: 'error', client: null, error: 'API offline' })
    await expect(database.items.put({ id: 'remote', enabled: false, amount: 2 })).rejects.toThrow('API offline')
    expect(await local.items.get('remote')).toBeUndefined()
    await local.delete()
  })

  it('sends explicit database batches and preserves booleans, null and absent fields', async () => {
    const local = new TestDatabase()
    let stored: Record<string, unknown> | undefined
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const body = init.body ? JSON.parse(String(init.body)) : {}
      if (url.endsWith('/$transactions')) {
        expect(body.database).toBe('appz-unit')
        return Response.json({ id: 'unit-transaction' })
      }
      if (url.endsWith('/commit')) return Response.json({ state: 'Committed' })
      const operation = body.operations[0]
      if (operation.op === 'putTable') stored = operation.value
      return Response.json({ committed: false, results: [{ status: operation.op === 'getTable' && !stored ? 404 : 200,
        value: operation.op === 'getTable' ? [stored] : [] }] })
    })
    vi.stubGlobal('fetch', fetch)
    useStorageState.setState({ status: 'remote', client: new QuillClient(connection, 'test-only-token') })
    const database = createStorageDatabase<{ items: Item }>(local, {
      items: { name: 'UnitItems', fields: { id: 'text', enabled: 'boolean', amount: 'real', optional: 'text', nullable: 'text' } },
    })
    const input = { id: 'item', enabled: false, amount: 12.5, nullable: null }
    await database.items.put(input)
    expect(stored?.enabled).toBe(0)
    expect(await database.items.get('item')).toEqual(input)
    expect(await local.items.count()).toBe(0)
    await local.delete()
  })

  it.each([403, 404])('does not silently accept failed batch operations (%s) or forward redirects', async status => {
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      expect(init.redirect).toBe('error')
      return Response.json({ committed: false, results: [{ status }] })
    })
    vi.stubGlobal('fetch', fetch)
    const client = new QuillClient(connection, 'test-only-token')
    await expect(client.batch([{ op: 'insertTable' }])).rejects.toThrow('batch operation failed')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('never falls back to IndexedDB when an active remote connection fails', async () => {
    const local = new TestDatabase()
    const database = createStorageDatabase<{ items: Item }>(local, {
      items: { name: 'OfflineItems', fields: { id: 'text', enabled: 'boolean', amount: 'real' } },
    })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network unavailable')))
    useStorageState.setState({ status: 'remote', client: new QuillClient(connection, 'test-only-token') })
    await expect(database.items.put({ id: 'unsaved', enabled: true, amount: 5 })).rejects.toThrow('did not confirm')
    expect(await local.items.count()).toBe(0)
    expect(useStorageState.getState().status).toBe('remote')
    await local.delete()
  })

  it('cancels a guest read crossing a workspace switch before its result can be saved elsewhere', async () => {
    const local = new TestDatabase()
    const database = createStorageDatabase<{ items: Item }>(local, {
      items: { name: 'SwitchItems', fields: { id: 'text', enabled: 'boolean', amount: 'real' } },
    })
    useStorageState.setState({ status: 'guest' })
    await local.items.put({ id: 'guest', enabled: true, amount: 1 })
    const pending = database.items.get('guest')
    useStorageState.setState(state => ({ identity: state.identity + 1 }))
    await expect(pending).rejects.toThrow('storage workspace changed')
    expect(await local.items.count()).toBe(1)
    await local.delete()
  })
})
