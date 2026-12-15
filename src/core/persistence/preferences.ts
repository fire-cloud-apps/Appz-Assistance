import Dexie, { type Table } from 'dexie'
import { z } from 'zod'
import { createStorageDatabase } from './storage'
import { activeClient, useStorageState } from './runtime'
import type { QuillClient } from './quillClient'

interface Preference { id: string; value: string }
class PreferenceDatabase extends Dexie {
  preferences!: Table<Preference, string>
  metadata!: Table<Preference, string>
  constructor() {
    super('appz-preferences')
    this.version(1).stores({ preferences: 'id', metadata: 'id' })
  }
}
export const preferencesDb = createStorageDatabase<{ preferences: Preference; metadata: Preference }>(new PreferenceDatabase(), {
  preferences: { name: 'UserPreferences', fields: { id: 'text', value: 'text' } },
  metadata: { name: 'AppZSchema', fields: { id: 'text', value: 'text' } },
})
let remoteSettings: string | null = null
export function readSettings(): string | null {
  return useStorageState.getState().status === 'guest' || useStorageState.getState().status === 'initializing'
    ? localStorage.getItem('appz_user_settings') : remoteSettings
}
export async function writeSettings(value: string) {
  if (!activeClient()) localStorage.setItem('appz_user_settings', value)
  else {
    await preferencesDb.preferences.put({ id: 'user-settings', value })
    remoteSettings = value
  }
  window.dispatchEvent(new Event('storage'))
}
export async function hydratePreferences(client: QuillClient) {
  remoteSettings = null
  const result = await client.batch([{ op: 'getTable', table: 'UserPreferences', key: { id: 'user-settings' } }], undefined, true)
  if (result[0].status !== 404) {
    const stored = z.array(z.object({ value: z.string() })).parse(result[0].value)
    if (stored.length) remoteSettings = stored[0].value
  }
  const version = await client.batch([{ op: 'getTable', table: 'AppZSchema', key: { id: 'version' } }], undefined, true)
  if (version[0].status === 404) {
    await client.batch([{ op: 'insertTable', table: 'AppZSchema', value: { id: 'version', value: '1', _present: ['id', 'value'] } }])
  } else {
    const rows = z.array(z.object({ value: z.literal('1') })).safeParse(version[0].value)
    if (!rows.success) throw new Error('Unsupported AppZ storage schema version. Ask the administrator to migrate this workspace.')
  }
  const appearance = await client.batch([{ op: 'getTable', table: 'UserPreferences', key: { id: 'color-scheme' } }], undefined, true)
  const scheme = appearance[0].status === 404 ? 'auto'
    : z.array(z.object({ value: z.enum(['auto', 'light', 'dark']) })).parse(appearance[0].value)[0].value
  if (typeof window !== 'undefined' && typeof StorageEvent !== 'undefined') {
    if (localStorage.getItem('appz-guest-color-scheme') === null) {
      localStorage.setItem('appz-guest-color-scheme', JSON.stringify(localStorage.getItem('mantine-color-scheme-value')))
    }
    localStorage.setItem('mantine-color-scheme-value', scheme)
    window.dispatchEvent(new StorageEvent('storage', { key: 'mantine-color-scheme-value', newValue: scheme }))
  }
}
export function clearRemotePreferences() { remoteSettings = null }
export async function saveColorScheme(value: 'auto' | 'light' | 'dark') {
  if (activeClient()) await preferencesDb.preferences.put({ id: 'color-scheme', value })
}
export function restoreGuestAppearance() {
  const saved = localStorage.getItem('appz-guest-color-scheme')
  if (saved !== null) {
    const value = z.string().nullable().parse(JSON.parse(saved))
    if (value === null) localStorage.removeItem('mantine-color-scheme-value')
    else localStorage.setItem('mantine-color-scheme-value', value)
    localStorage.removeItem('appz-guest-color-scheme')
    window.dispatchEvent(new StorageEvent('storage', { key: 'mantine-color-scheme-value', newValue: value }))
  }
}
