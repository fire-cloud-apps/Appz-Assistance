import { StorageTable, registeredLocalTables, registeredTables } from './storage'
import { activeClient, endWrite, startWrite } from './runtime'
import { hydratePreferences, preferencesDb } from './preferences'
import { z } from 'zod'

export async function guestDataSummary(): Promise<string> {
  const counts = await Promise.all(registeredTables()
    .filter(table => table.name !== 'AppZSchema' && table.name !== 'UserPreferences')
    .map(async table => {
      const local = registeredLocalTables().get(table.name)
      if (!local) throw new Error(`Missing guest source for ${table.name}.`)
      return { name: table.name, count: await local.count() }
    }))
  return `${counts.reduce((total, table) => total + table.count, 0)} guest records across ${counts.length} tables.\n${counts.filter(table => table.count).map(table => `${table.name}: ${table.count}`).join('\n')}`
}

export async function copyGuestData(): Promise<string> {
  const client = activeClient()
  if (!client) throw new Error('Key Login before copying guest data.')
  startWrite()
  const report: string[] = []
  try {
    for (const definition of registeredTables()) {
      if (definition.name === 'AppZSchema' || definition.name === 'UserPreferences') continue
      const local = registeredLocalTables().get(definition.name)
      if (!local) throw new Error(`Missing guest source for ${definition.name}.`)
      const remote = new StorageTable(local, definition, () => ({ client }))
      let inserted = 0, skipped = 0, failed = 0
      for (const record of await local.toArray()) {
        try {
          const key = remote.recordKey(record)
          if (await remote.get(key)) skipped++
          else { await remote.add(record); inserted++ }
        } catch (reason) {
          failed++
          report.push(`${definition.name}: ${reason instanceof Error ? reason.message : 'Copy failed.'}`)
          break
        }
      }
      report.push(`${definition.name}: ${inserted} inserted, ${skipped} skipped, ${failed} failed`)
      if (failed) throw new Error(`Guest copy is incomplete. Retry safely; existing IDs will be skipped.\n${report.join('\n')}`)
    }
    const settings = localStorage.getItem('appz_user_settings')
    const legacySync = localStorage.getItem('appz_sync_enabled')
    if (settings || legacySync !== null) {
      const values = settings ? z.record(z.string(), z.unknown()).parse(JSON.parse(settings)) : {}
      if (values.syncEnabled === undefined && legacySync !== null) values.syncEnabled = legacySync === 'true'
      if (await preferencesDb.preferences.get('user-settings')) report.push('UserPreferences: existing settings skipped')
      else { await preferencesDb.preferences.add({ id: 'user-settings', value: JSON.stringify(values) }); report.push('UserPreferences: copied') }
    }
    const guestScheme = localStorage.getItem('appz-guest-color-scheme')
    if (guestScheme !== null && !(await preferencesDb.preferences.get('color-scheme'))) {
      const scheme: unknown = JSON.parse(guestScheme)
      if (scheme === null || scheme === 'auto' || scheme === 'light' || scheme === 'dark') {
        await preferencesDb.preferences.add({ id: 'color-scheme', value: scheme ?? 'auto' })
        report.push('UserPreferences: guest color scheme copied')
      } else throw new Error('The saved guest color scheme is invalid.')
    }
    await hydratePreferences(client)
    window.dispatchEvent(new Event('storage'))
    return report.join('\n')
  } finally { endWrite() }
}
