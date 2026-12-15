import { create } from 'zustand'
import Dexie, { type Table } from 'dexie'
import { z } from 'zod'
import { QuillClient, loginSchema, validateConnection, type Connection } from './quillClient'

interface SavedConnection extends Connection { id: string; apiKey?: string; selected: boolean }
class CredentialDatabase extends Dexie {
  connections!: Table<SavedConnection, string>
  constructor() {
    super('appz-persistence-device')
    this.version(1).stores({ connections: 'id' })
  }
}
const deviceDb = new CredentialDatabase()
export const defaultConnection: Connection = { endpoint: 'https://localhost:5001', database: 'appz-private', restPath: '/api' }

interface StorageState {
  status: 'initializing' | 'guest' | 'connecting' | 'remote' | 'error'
  connection: Connection
  client: QuillClient | null
  error: string | null
  identity: number
  revision: number
}
export const useStorageState = create<StorageState>(() => ({
  status: 'initializing', connection: defaultConnection, client: null, error: null, identity: 0, revision: 0,
}))

let pendingWrites = 0
export function startWrite() { pendingWrites++ }
export function endWrite() { pendingWrites-- }
export function assertIdle() {
  if (pendingWrites) throw new Error('Wait for pending storage operations before changing the connection.')
}
export function assertStorageIdentity(identity: number) {
  if (useStorageState.getState().identity !== identity) throw new Error('The storage workspace changed. Reopen this record before saving.')
}
export function changed() { useStorageState.setState(state => ({ revision: state.revision + 1 })) }
export function storageNamespace() {
  const state = useStorageState.getState()
  return state.status === 'guest' ? 'guest' : encodeURIComponent(`${state.connection.endpoint}|${state.connection.database}`)
}
export function scopedDeviceKey(key: string) {
  const namespace = storageNamespace()
  return namespace === 'guest' ? key : `${namespace}:${key}`
}
export function activeClient(): QuillClient | null {
  const state = useStorageState.getState()
  if (state.status === 'guest') return null
  if (state.status !== 'remote' || !state.client) throw new Error(state.error ?? 'Storage is not ready. Reconnect or explicitly return to guest mode.')
  return state.client
}

const scopeSchema = z.object({ databaseScoped: z.boolean() })
const databasesSchema = z.object({ value: z.array(z.object({ name: z.string() })) })
type Initializer = (client: QuillClient) => Promise<void>
let initializeData: Initializer | undefined
let cleanupData: (() => void) | undefined
export function registerStorageInitializer(initializer: Initializer) { initializeData = initializer }
export function registerStorageCleanup(cleanup: () => void) { cleanupData = cleanup }

export async function connectStorage(input: Connection, apiKey: string): Promise<void> {
  assertIdle()
  const connection = validateConnection(input)
  if (!apiKey.trim()) throw new Error('Enter an API key.')
  const previous = useStorageState.getState()
  previous.client?.close()
  useStorageState.setState({ status: 'connecting', client: null, error: null, connection, identity: previous.identity + 1 })
  let client: QuillClient | undefined
  try {
    const anonymous = new QuillClient(connection, '')
    const login = loginSchema.parse(await anonymous.request('/gui/auth/login', 'POST', { apiKey: apiKey.trim() }))
    client = new QuillClient(connection, login.accessToken)
    const settings = scopeSchema.parse(await client.request('/gui/settings'))
    const databases = databasesSchema.parse(await client.request('/admin/databases'))
    if (!settings.databaseScoped || login.role !== 'admin' || databases.value.length !== 1 ||
        databases.value[0].name.toLowerCase() !== connection.database.toLowerCase()) {
      throw new Error('Use a writable database-scoped key granted only to the selected private workspace. Unrestricted administrator keys cannot be saved here.')
    }
    if (!initializeData) throw new Error('Storage modules have not been registered.')
    await initializeData(client)
    await deviceDb.connections.put({ ...connection, apiKey: apiKey.trim(), selected: true, id: 'active' })
    useStorageState.setState({ status: 'remote', client, error: null })
  } catch (reason) {
    if (client) {
      try { await client.request('/gui/auth/logout', 'POST') }
      catch (logoutReason) { console.error('Could not revoke rejected storage session:', logoutReason instanceof Error ? logoutReason.message : 'Unknown error') }
      client.close()
    }
    const message = reason instanceof Error ? reason.message : 'Key Login failed.'
    useStorageState.setState({ status: 'error', client: null, error: message })
    throw new Error(message)
  }
}

let initialization: Promise<void> | undefined
export function initializeStorage(): Promise<void> {
  initialization ??= (async () => {
    try {
      const saved = await deviceDb.connections.get('active')
      if (saved?.selected && saved.apiKey) await connectStorage(saved, saved.apiKey)
      else useStorageState.setState({ status: 'guest', connection: saved ?? defaultConnection })
    } catch (reason) {
      useStorageState.setState({ status: 'error', error: reason instanceof Error ? reason.message : 'Could not restore storage.' })
    }
  })()
  return initialization
}

export async function saveConnection(connection: Connection) {
  assertIdle()
  if (useStorageState.getState().status === 'remote') throw new Error('Key Logout before changing the endpoint or workspace.')
  const validated = validateConnection(connection)
  await deviceDb.connections.put({ ...validated, id: 'active', selected: false })
  useStorageState.setState({ connection: validated })
}

export async function disconnectStorage(): Promise<string | null> {
  assertIdle()
  const { client, connection, identity } = useStorageState.getState()
  useStorageState.setState({ status: 'connecting', identity: identity + 1 })
  let warning: string | null = null
  if (client) {
    try { await client.request('/gui/auth/logout', 'POST') }
    catch { warning = 'The saved key was removed locally, but server session revocation could not be confirmed.' }
    client.close()
  }
  try {
    await deviceDb.connections.put({ ...connection, id: 'active', selected: false })
    cleanupData?.()
    useStorageState.setState({ status: 'guest', client: null, error: null, identity: identity + 1 })
  } catch (reason) {
    useStorageState.setState({ status: 'error', client: null, error: 'Could not remove the saved key. Close this browser profile or retry Forget Key.' })
    throw reason
  }
  return warning
}
