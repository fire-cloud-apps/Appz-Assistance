import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QuillClient } from '../../src/core/persistence/quillClient'
import { useStorageState } from '../../src/core/persistence/runtime'
import { initializeSchema, registeredTables } from '../../src/core/persistence/storage'
import { notesDb } from '../../src/modules/notes/data/datasources/notesDatabase'

const connection = { endpoint: 'https://localhost:5001', database: 'appz-unit', restPath: '/api' }
type Column = { name: string; type: string; nullable: boolean }
type Schema = { name: string; columns: Column[] }

function existingSchema(): Schema[] {
  return [...registeredTables(), { name: 'AppZChunks', fields: { id: 'text', data: 'text' } }].map(table => ({
    name: table.name,
    columns: [
      ...Object.entries(table.fields).map(([name, type]) => ({
        name, type: type === 'boolean' ? 'integer' : type, nullable: name !== 'id',
      })),
      { name: '_present', type: 'json', nullable: false },
      { name: '_chunks', type: 'json', nullable: true },
    ],
  }))
}

function mockServer(tables: Schema[], onAdd?: (table: Schema, column: Column) => number) {
  const operations: Record<string, unknown>[] = []
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    const operation = JSON.parse(String(init.body)).operations[0] as Record<string, unknown>
    operations.push(operation)
    if (operation.op === 'catalog') {
      return Response.json({ committed: false, results: [{ status: 200, value: { tables } }] })
    }
    if (operation.op === 'createTable') {
      tables.push(operation.table as Schema)
      return Response.json({ committed: true, results: [{ status: 201 }] })
    }
    if (operation.op === 'addColumn') {
      const table = tables.find(item => item.name === operation.table)!
      const column = operation.column as Column
      const status = onAdd ? onAdd(table, column) : (table.columns.push(column), 200)
      return Response.json({ committed: status < 400, results: [{ status }] })
    }
    throw new Error(`Unexpected operation ${operation.op}`)
  }))
  return operations
}

afterEach(() => {
  vi.unstubAllGlobals()
  useStorageState.setState({ status: 'guest', client: null })
})

describe('Notes icon schema', () => {
  it('creates new tables with a nullable JSON icon column', async () => {
    const tables: Schema[] = []
    mockServer(tables)
    await initializeSchema(new QuillClient(connection, 'token'))
    expect(tables.find(table => table.name === 'Notes')?.columns).toContainEqual({ name: 'icon', type: 'json', nullable: true })
  })

  it('migrates an existing workspace once and preserves the other columns', async () => {
    const tables = existingSchema()
    const notes = tables.find(table => table.name === 'Notes')!
    notes.columns = notes.columns.filter(column => column.name !== 'icon')
    const previous = structuredClone(notes.columns)
    const operations = mockServer(tables)
    const client = new QuillClient(connection, 'token')
    await initializeSchema(client)
    await initializeSchema(client)
    expect(notes.columns).toEqual([...previous, { name: 'icon', type: 'json', nullable: true }])
    expect(operations.filter(operation => operation.op === 'addColumn')).toHaveLength(1)
  })

  it('accepts a concurrent migration only after verifying the added column', async () => {
    const tables = existingSchema()
    const notes = tables.find(table => table.name === 'Notes')!
    notes.columns = notes.columns.filter(column => column.name !== 'icon')
    mockServer(tables, (table, column) => { table.columns.push(column); return 409 })
    await expect(initializeSchema(new QuillClient(connection, 'token'))).resolves.toBeUndefined()
  })

  it.each(['text', 'non-nullable', 'missing'])('rejects a failed migration without a compatible column (%s)', async kind => {
    const tables = existingSchema()
    const notes = tables.find(table => table.name === 'Notes')!
    notes.columns = notes.columns.filter(column => column.name !== 'icon')
    mockServer(tables, (table, column) => {
      if (kind !== 'missing') table.columns.push({ ...column, type: kind === 'text' ? 'text' : 'json', nullable: kind !== 'non-nullable' })
      return 409
    })
    await expect(initializeSchema(new QuillClient(connection, 'token'))).rejects.toThrow('batch operation failed')
  })

  it('rejects an incompatible existing schema before changing any table', async () => {
    const tables = existingSchema()
    const notes = tables.find(table => table.name === 'Notes')!
    notes.columns = notes.columns.filter(column => column.name !== 'icon')
    notes.columns.find(column => column.name === 'title')!.type = 'integer'
    const operations = mockServer(tables)
    await expect(initializeSchema(new QuillClient(connection, 'token'))).rejects.toThrow('Incompatible Notes schema')
    expect(operations.map(operation => operation.op)).toEqual(['catalog'])
  })

  it('round-trips an icon and decodes old notes without an icon', async () => {
    let row: Record<string, unknown> | undefined
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/$transactions')) return Response.json({ id: 'transaction' })
      if (url.endsWith('/commit')) return Response.json({ state: 'Committed' })
      const operation = JSON.parse(String(init.body)).operations[0]
      if (operation.op === 'putTable') row = operation.value
      return Response.json({ committed: false, results: [{
        status: operation.op === 'getTable' && !row ? 404 : 200,
        value: operation.op === 'getTable' && row ? [row] : [],
      }] })
    }))
    useStorageState.setState({ status: 'remote', client: new QuillClient(connection, 'token') })
    const note = {
      id: 'note', folderId: 'folder', title: 'Test', icon: { name: 'lucide:book', svg: '<svg viewBox="0 0 24 24"/>' },
      content: '', tags: [], isPinned: false, isFavorite: false, createdAt: '', updatedAt: '', isDeleted: false, sync: false, userId: '',
    }
    await notesDb.notes.put(note)
    expect(await notesDb.notes.get(note.id)).toEqual(note)
    row!._present = (row!._present as string[]).filter(field => field !== 'icon')
    delete row!.icon
    const legacy = Object.fromEntries(Object.entries(note).filter(([field]) => field !== 'icon'))
    expect(await notesDb.notes.get(note.id)).toEqual(legacy)
  })
})
