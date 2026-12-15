import { readFile } from 'node:fs/promises'

export async function readLocalTestKey() {
  const file = process.env.APPZ_QUILL_ENV_FILE
  if (!file) throw new Error('Set APPZ_QUILL_ENV_FILE to the authorized local credential file. Never pass the key as a command argument.')
  const text = await readFile(file, 'utf8')
  const match = text.match(/^QUILLDB_API_KEY\s*=\s*["']?([^"'\r\n]+)["']?\s*$/m)
  if (!match) throw new Error('The local credential file does not define QUILLDB_API_KEY.')
  return match[1].trim()
}

export async function provisionWorkspace(endpoint, apiKey, database) {
  if (!/^appz-[a-z0-9-]+$/.test(database) || database.length > 63) throw new Error('Use a lowercase appz-<workspace> database name (maximum 63 characters).')
  let token
  async function request(path, method = 'GET', body) {
    const response = await fetch(`${endpoint}${path}`, {
      method, redirect: 'error',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const result = response.status === 204 ? undefined : await response.json()
    if (!response.ok) throw new Error(`Workspace operation failed: ${response.status} ${result?.error?.code ?? ''}: ${result?.error?.message ?? 'No error detail'}`)
    return result
  }
  token = (await request('/gui/auth/login', 'POST', { apiKey })).accessToken
  let created = false
  let keyId
  return {
    async create() {
      await request('/admin/databases', 'POST', { name: database, directory: database, openNow: true })
      created = true
      const expiry = new Date()
      expiry.setUTCDate(expiry.getUTCDate() + 90)
      const result = await request('/gui/api-keys', 'POST', {
        name: database, expiryDate: expiry.toISOString().slice(0, 10), isActive: true,
        purpose: 'AppZ isolated persistence validation', databases: [database], role: 'admin',
      })
      keyId = result.key.id
      return result.apiKey
    },
    request,
    async cleanup() {
      const failures = []
      if (keyId) {
        try { await request(`/gui/api-keys/${encodeURIComponent(keyId)}`, 'DELETE') }
        catch (error) { failures.push(error.message) }
      }
      if (created) {
        try { await request(`/admin/databases/${encodeURIComponent(database)}`, 'DELETE') }
        catch (error) { failures.push(error.message) }
      }
      try { await request('/gui/auth/logout', 'POST') }
      catch (error) { failures.push(error.message) }
      if (failures.length) throw new Error(`Test-resource cleanup incomplete for ${database}: ${failures.join('; ')}`)
    },
  }
}
