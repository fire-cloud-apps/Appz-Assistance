import Dexie, { type Table } from 'dexie'
import { z } from 'zod'
import { activeClient, assertStorageIdentity, changed, endWrite, startWrite, useStorageState } from './runtime'
import type { QuillClient } from './quillClient'

export type FieldType = 'text' | 'integer' | 'real' | 'json' | 'blob' | 'boolean'
export interface TableDefinition {
  name: string
  key?: string
  fields: Record<string, FieldType>
  additiveFields?: string[]
}
const rowSchema = z.record(z.string(), z.unknown())
const catalogSchema = z.object({ tables: z.array(z.object({
  name: z.string(), columns: z.array(z.object({ name: z.string(), type: z.string(), nullable: z.boolean().optional() })),
})) })
const definitions = new Map<string, TableDefinition>()
const localTables = new Map<string, Table<object, string>>()
const chunksDefinition: TableDefinition = { name: 'AppZChunks', fields: { id: 'text', data: 'text' } }
const CHUNK_CHARACTERS = 256 * 1024

export function registeredTables() { return [...definitions.values()] }
export function registeredLocalTables() { return localTables }

function quote(value: string) { return `'${value.replace(/'/g, "''")}'` }
function asRows(value: unknown): Record<string, unknown>[] { return z.array(rowSchema).parse(value) }
function keyOf(definition: TableDefinition) { return definition.key ?? 'id' }

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  return btoa(binary)
}

async function encode(definition: TableDefinition, record: object): Promise<Record<string, unknown>> {
  const source = record as Record<string, unknown>
  const result: Record<string, unknown> = { _present: Object.keys(source).filter(key => source[key] !== undefined) }
  for (const [field, type] of Object.entries(definition.fields)) {
    const value = source[field]
    if (value === undefined || value === null) { result[field] = null; continue }
    if (type === 'boolean') result[field] = z.boolean().parse(value) ? 1 : 0
    else if (type === 'blob') {
      if (!(value instanceof Blob)) throw new Error(`Invalid binary value for ${definition.name}.${field}.`)
      result[field] = toBase64(new Uint8Array(await value.arrayBuffer()))
    } else if (type === 'text') result[field] = z.string().parse(value)
    else if (type === 'integer') result[field] = z.number().int().safe().parse(value)
    else if (type === 'real') result[field] = z.number().finite().parse(value)
    else result[field] = value
  }
  const unknown = Object.keys(source).filter(key => source[key] !== undefined && !(key in definition.fields))
  if (unknown.length) throw new Error(`Unmapped fields in ${definition.name}: ${unknown.join(', ')}. Update the storage schema before saving.`)
  return result
}

function decode<T extends object>(definition: TableDefinition, row: Record<string, unknown>): T {
  const present = z.array(z.string()).parse(row._present)
  const result: Record<string, unknown> = {}
  for (const field of present) {
    const type = definition.fields[field]
    if (!type) throw new Error(`Unknown stored field ${definition.name}.${field}.`)
    const value = row[field]
    if (value === null) { result[field] = null; continue }
    if (type === 'boolean') {
      result[field] = z.union([z.literal(0), z.literal(1)]).parse(value) === 1
    } else if (type === 'text') result[field] = z.string().parse(value)
    else if (type === 'integer') result[field] = z.number().int().safe().parse(value)
    else if (type === 'real') result[field] = z.number().finite().parse(value)
    else if (type === 'blob') {
      const binary = atob(z.string().parse(value))
      result[field] = new Blob([Uint8Array.from(binary, char => char.charCodeAt(0))], { type: z.string().parse(row.mimeType) })
    } else result[field] = value
  }
  return result as T
}

export async function initializeSchema(client: QuillClient) {
  const result = await client.batch([{ op: 'catalog' }], undefined, true)
  const catalog = catalogSchema.parse(result[0].value)
  const tables = [...definitions.values(), chunksDefinition]
  for (const definition of tables) {
    const existing = catalog.tables.find(table => table.name === definition.name)
    if (!existing) continue
    for (const [name, type] of Object.entries(definition.fields)) {
      const column = existing.columns.find(item => item.name === name)
      const expected = type === 'boolean' ? 'integer' : type
      if ((!column && !definition.additiveFields?.includes(name)) ||
          (column && (column.type.toLowerCase() !== expected || (definition.additiveFields?.includes(name) && column.nullable !== true)))) {
        throw new Error(`Incompatible ${definition.name} schema. No data was changed; ask the workspace administrator to migrate it.`)
      }
    }
    if (!existing.columns.some(item => item.name === '_present' && item.type.toLowerCase() === 'json') ||
        !existing.columns.some(item => item.name === '_chunks' && item.type.toLowerCase() === 'json')) {
      throw new Error(`Incompatible ${definition.name} schema. No data was changed; ask the workspace administrator to migrate it.`)
    }
  }
  for (const definition of tables) {
    const columns = [
      ...Object.entries(definition.fields).map(([name, type]) => ({
        name, type: type === 'boolean' ? 'integer' : type, nullable: name !== keyOf(definition),
      })),
      { name: '_present', type: 'json', nullable: false },
      { name: '_chunks', type: 'json', nullable: true },
    ]
    const existing = catalog.tables.find(table => table.name === definition.name)
    if (existing) {
      for (const column of columns.filter(item => definition.additiveFields?.includes(item.name) &&
          !existing.columns.some(existingColumn => existingColumn.name === item.name))) {
        try {
          await client.batch([{ op: 'addColumn', table: definition.name, column }])
        } catch (reason) {
          const refreshed = await client.batch([{ op: 'catalog' }], undefined, true)
          const latest = catalogSchema.parse(refreshed[0].value)
          const added = latest.tables.find(table => table.name === definition.name)?.columns.find(item => item.name === column.name)
          if (!added || added.type.toLowerCase() !== column.type || added.nullable !== true) throw reason
        }
      }
    } else {
      await client.batch([{ op: 'createTable', table: {
        name: definition.name, columns,
        indexes: [
          { name: `pk_${definition.name}`, columns: [keyOf(definition)], primaryKey: true },
          ...Object.keys(definition.fields).filter(name => name !== keyOf(definition) &&
            /^(taskId|noteId|folderId|parentId|investorId|portfolioId|createdAt|updatedAt|status)$/.test(name) &&
            definition.fields[name] === 'text').map(name => ({ name: `ix_${definition.name}_${name}`, columns: [name], primaryKey: false })),
        ],
      } }])
    }
  }
}

interface Context { client: QuillClient; transactionId?: string }
type ContextProvider = () => Context | null

// This adapter covers only the collection operations used by AppZ repositories.
class StorageCollection<T extends object> {
  constructor(private readonly table: StorageTable<T>, private readonly predicate: (row: T) => boolean = () => true,
    private readonly order?: string, private readonly descending = false, private readonly skip = 0, private readonly take?: number) {}
  async toArray(): Promise<T[]> {
    const rows = (await this.table.toArray()).filter(this.predicate)
    if (this.order) {
      const field = this.order
      rows.sort((a, b) => {
        const left = (a as Record<string, unknown>)[field]
        const right = (b as Record<string, unknown>)[field]
        return left === right ? 0 : left == null ? -1 : right == null ? 1 : left < right ? -1 : 1
      })
    }
    if (this.descending) rows.reverse()
    return rows.slice(this.skip, this.take === undefined ? undefined : this.skip + this.take)
  }
  reverse() { return new StorageCollection(this.table, this.predicate, this.order, !this.descending, this.skip, this.take) }
  offset(skip: number) { return new StorageCollection(this.table, this.predicate, this.order, this.descending, skip, this.take) }
  limit(take: number) { return new StorageCollection(this.table, this.predicate, this.order, this.descending, this.skip, take) }
  async sortBy(field: string) { return new StorageCollection(this.table, this.predicate, field, this.descending, this.skip, this.take).toArray() }
  async count() { return (await this.toArray()).length }
  async primaryKeys(): Promise<string[]> { return (await this.toArray()).map(row => this.table.recordKey(row)) }
  async delete() {
    const ids = await this.primaryKeys()
    await this.table.bulkDelete(ids)
    return ids.length
  }
}

export class StorageTable<T extends object> {
  readonly name: string
  constructor(readonly local: Table<T, string>, readonly definition: TableDefinition, private readonly context: ContextProvider) {
    this.name = local.name
  }
  recordKey(record: T): string {
    return z.string().min(1).parse((record as Record<string, unknown>)[keyOf(this.definition)])
  }
  private async expand(row: Record<string, unknown>, context: Context): Promise<Record<string, unknown>> {
    if (!row._chunks) return row
    const fields = z.record(z.string(), z.array(z.string())).parse(row._chunks)
    const expanded = { ...row }
    for (const [field, ids] of Object.entries(fields)) {
      let serialized = ''
      for (let offset = 0; offset < ids.length; offset += 40) {
        const results = await context.client.batch(ids.slice(offset, offset + 40).map(id => ({
          op: 'getTable', table: 'AppZChunks', key: { id },
        })), context.transactionId, true)
        for (const result of results) {
          if (result.status === 404) throw new Error('Storage content changed while loading. Reload this record before editing.')
          serialized += z.array(z.object({ data: z.string() })).parse(result.value)[0].data
        }
      }
      expanded[field] = JSON.parse(serialized)
    }
    return expanded
  }
  async toArray(): Promise<T[]> {
    const identity = useStorageState.getState().identity
    const context = this.context()
    if (!context) {
      const rows = await this.local.toArray()
      assertStorageIdentity(identity)
      return rows
    }
    const rows: T[] = []
    let after: string | undefined
    const key = keyOf(this.definition)
    for (;;) {
      const results = await context.client.batch([{
        op: 'queryTable', table: this.definition.name, first: 100,
        orderBy: `${key} asc`, ...(after === undefined ? {} : { filter: `${key} gt ${quote(after)}` }),
      }], context.transactionId, true)
      const page = asRows(results[0].value)
      for (const row of page) rows.push(decode<T>(this.definition, await this.expand(row, context)))
      if (page.length < 100) {
        assertStorageIdentity(identity)
        return rows
      }
      const next = z.string().parse(page[page.length - 1][key])
      if (after !== undefined && next <= after) throw new Error('QuillDB paging did not advance.')
      after = next
    }
  }
  async get(id: string): Promise<T | undefined> {
    const identity = useStorageState.getState().identity
    const context = this.context()
    if (!context) {
      const row = await this.local.get(id)
      assertStorageIdentity(identity)
      return row
    }
    const results = await context.client.batch([{ op: 'getTable', table: this.definition.name, key: { [keyOf(this.definition)]: id } }], context.transactionId, true)
    assertStorageIdentity(identity)
    if (results[0].status === 404) return undefined
    const value = results[0].value
    const rows = Array.isArray(value) ? asRows(value) : [rowSchema.parse(value)]
    const row = rows.length ? decode<T>(this.definition, await this.expand(rows[0], context)) : undefined
    assertStorageIdentity(identity)
    return row
  }
  private async write(op: string, records: T[] = [], ids: string[] = []) {
    const context = this.context()
    if (!context) throw new Error('Remote write requested without a connection.')
    startWrite()
    try {
      const operations: Record<string, unknown>[] = []
      const chunks: Record<string, unknown>[] = []
      const obsolete: string[] = []
      for (const record of records) {
        const value = await encode(this.definition, record)
        const pointers: Record<string, string[]> = {}
        for (const [field, encoded] of Object.entries(value)) {
          if (field.startsWith('_') || encoded === null) continue
          const serialized = JSON.stringify(encoded)
          if (serialized.length <= CHUNK_CHARACTERS) continue
          pointers[field] = []
          for (let offset = 0; offset < serialized.length; offset += CHUNK_CHARACTERS) {
            const id = crypto.randomUUID()
            pointers[field].push(id)
            chunks.push({ op: 'insertTable', table: 'AppZChunks', value: {
              id, data: serialized.slice(offset, offset + CHUNK_CHARACTERS), _present: ['id', 'data'], _chunks: null,
            } })
          }
          value[field] = null
        }
        value._chunks = Object.keys(pointers).length ? pointers : null
        operations.push({ op, table: this.definition.name, value,
          ...(op === 'putTable' ? { key: { [keyOf(this.definition)]: this.recordKey(record) } } : {}) })
      }
      for (const id of ids) operations.push({ op: 'deleteTable', table: this.definition.name, key: { [keyOf(this.definition)]: id } })
      const perform = async (transactionId?: string) => {
        for (const id of [...(op === 'putTable' ? records.map(record => this.recordKey(record)) : []), ...ids]) {
          const existing = await context.client.batch([{ op: 'getTable', table: this.definition.name,
            key: { [keyOf(this.definition)]: id } }], transactionId, true)
          if (existing[0].status !== 404) {
            const row = asRows(existing[0].value)[0]
            if (row?._chunks) obsolete.push(...Object.values(z.record(z.string(), z.array(z.string())).parse(row._chunks)).flat())
          }
        }
        for (let offset = 0; offset < chunks.length; offset += 4) await context.client.batch(chunks.slice(offset, offset + 4), transactionId)
        if (operations.length) await context.client.batch(operations, transactionId)
        for (let offset = 0; offset < obsolete.length; offset += 100) {
          await context.client.batch(obsolete.slice(offset, offset + 100).map(id => ({ op: 'deleteTable', table: 'AppZChunks', key: { id } })), transactionId)
        }
      }
      if (context.transactionId) await perform(context.transactionId)
      else if (operations.length) await context.client.transaction(id => perform(id))
      if (!context.transactionId) changed()
    } finally { endWrite() }
  }
  async add(record: T): Promise<string> {
    if (!this.context()) return this.local.add(record)
    await this.write('insertTable', [record])
    return this.recordKey(record)
  }
  async put(record: T): Promise<string> {
    if (!this.context()) return this.local.put(record)
    await this.write('putTable', [record])
    return this.recordKey(record)
  }
  async delete(id: string) {
    if (!this.context()) return this.local.delete(id)
    await this.write('deleteTable', [], [id])
  }
  async bulkAdd(records: T[]) {
    if (!this.context()) { await this.local.bulkAdd(records); return }
    await this.write('insertTable', records)
  }
  async bulkPut(records: T[]) {
    if (!this.context()) { await this.local.bulkPut(records); return }
    await this.write('putTable', records)
  }
  async bulkDelete(ids: string[]) {
    if (!this.context()) return this.local.bulkDelete(ids)
    await this.write('deleteTable', [], ids)
  }
  async clear() { await this.bulkDelete((await this.toArray()).map(row => this.recordKey(row))) }
  toCollection() { return new StorageCollection(this) }
  orderBy(field: string) { return new StorageCollection(this, undefined, field) }
  offset(skip: number) { return this.toCollection().offset(skip) }
  count() { return this.toCollection().count() }
  where(field: string) {
    return {
      equals: (value: unknown) => new StorageCollection(this, row => (row as Record<string, unknown>)[field] === value),
      anyOf: (values: unknown[]) => new StorageCollection(this, row => values.includes((row as Record<string, unknown>)[field])),
    }
  }
}

type Shape = Record<string, object>
export type StorageDatabase<S extends Shape> = {
  [K in keyof S]: StorageTable<S[K]>
} & {
  transaction<R>(mode: 'r' | 'rw', ...args: [...tables: ({ name: string } | { name: string }[])[], callback: (database: StorageDatabase<S>) => Promise<R>]): Promise<R>
}

export function createStorageDatabase<S extends Shape>(
  local: Dexie & { [K in keyof S]: Table<S[K], string> },
  schema: { [K in keyof S]: TableDefinition },
  fixedContext?: Context | null,
): StorageDatabase<S> {
  const context: ContextProvider = () => fixedContext === undefined
    ? (() => { const client = activeClient(); return client ? { client } : null })()
    : fixedContext
  const tables = {} as { [K in keyof S]: StorageTable<S[K]> }
  for (const name of Object.keys(schema) as (keyof S & string)[]) {
    tables[name] = new StorageTable(local[name], schema[name], context)
    if (fixedContext === undefined) {
      definitions.set(schema[name].name, schema[name])
      localTables.set(schema[name].name, local[name])
    }
  }
  return Object.assign(tables, {
    async transaction<R>(mode: 'r' | 'rw', ...args: [...refs: ({ name: string } | { name: string }[])[], callback: (database: StorageDatabase<S>) => Promise<R>]) {
      const callback = args[args.length - 1] as (database: StorageDatabase<S>) => Promise<R>
      const refs = args.slice(0, -1) as ({ name: string } | { name: string }[])[]
      const current = context()
      if (!current) {
        return local.transaction(mode, refs.flat().map(ref => local.table(ref.name)), () => callback(createStorageDatabase(local, schema, null)))
      }
      if (current.transactionId) return callback(createStorageDatabase(local, schema, current))
      startWrite()
      try {
        const result = await current.client.transaction(transactionId => callback(createStorageDatabase(local, schema, { ...current, transactionId })))
        changed()
        return result
      } finally {
        endWrite()
      }
    },
  })
}
