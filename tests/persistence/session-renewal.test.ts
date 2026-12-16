import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QuillClient } from '../../src/core/persistence/quillClient'
import { connectStorage, disconnectStorage, registerStorageInitializer, useStorageState } from '../../src/core/persistence/runtime'

const connection = { endpoint: 'https://localhost:5001', database: 'appz-unit', restPath: '/api' }
const initialTime = Date.parse('2026-01-01T00:00:00Z')
const expires = (time: number) => new Date(time).toISOString()

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('QuillDB session renewal', () => {
  it('keeps the active workspace across repeated token lifetimes until Key Logout', async () => {
    let now = initialTime
    let logins = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname
      if (path === '/gui/auth/login') {
        logins++
        return Response.json({ accessToken: `token-${logins}`, role: 'admin', expiresAt: expires(now + 100_000) })
      }
      if (path === '/gui/settings') return Response.json({ databaseScoped: true })
      if (path === '/admin/databases') return Response.json({ value: [{ name: 'appz-unit' }] })
      if (path === '/gui/auth/logout') return new Response(null, { status: 204 })
      expect(new Headers(init.headers).get('Authorization')).toBe(`Bearer token-${logins}`)
      return Response.json({ ok: true })
    })
    vi.stubGlobal('fetch', fetch)
    registerStorageInitializer(async () => {})
    await connectStorage(connection, 'fixture-key')
    const client = useStorageState.getState().client!
    const identity = useStorageState.getState().identity
    for (let i = 0; i < 3; i++) {
      now += 110_000
      await client.request('/data')
      expect(useStorageState.getState()).toMatchObject({ status: 'remote', client, identity })
    }
    expect(logins).toBe(4)
    await disconnectStorage()
    expect(useStorageState.getState().status).toBe('guest')
    await expect(client.request('/data')).rejects.toThrow('connection was closed')
  })

  it('renews once for concurrent requests, rechecks scope, and revokes live tokens on logout', async () => {
    let now = initialTime
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const calls: { path: string; token: string | null }[] = []
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname
      const token = new Headers(init.headers).get('Authorization')
      calls.push({ path, token })
      if (path === '/gui/auth/login') {
        expect(token).toBeNull()
        expect(JSON.parse(String(init.body))).toEqual({ apiKey: 'fixture-key' })
        return Response.json({ accessToken: 'new-token', role: 'admin', expiresAt: expires(now + 3_600_000) })
      }
      if (path === '/gui/settings') return Response.json({ databaseScoped: true })
      if (path === '/admin/databases') return Response.json({ value: [{ name: 'appz-unit' }] })
      if (path === '/gui/auth/logout') return new Response(null, { status: 204 })
      return Response.json({ ok: true })
    })
    vi.stubGlobal('fetch', fetch)
    const client = new QuillClient(connection, 'old-token')
    client.enableRenewal('fixture-key', expires(now + 3_600_000))
    await client.request('/before')
    now += 3_550_000
    await Promise.all([client.request('/one'), client.request('/two', 'POST', { value: 1 })])
    expect(calls.filter(call => call.path === '/gui/auth/login')).toHaveLength(1)
    expect(calls.filter(call => call.path === '/one' || call.path === '/two').map(call => call.token)).toEqual(['Bearer new-token', 'Bearer new-token'])
    expect(calls.filter(call => call.path === '/gui/settings' || call.path === '/admin/databases').map(call => call.token)).toEqual(['Bearer new-token', 'Bearer new-token'])
    await client.logout()
    expect(calls.filter(call => call.path === '/gui/auth/logout').map(call => call.token)).toEqual(['Bearer old-token', 'Bearer new-token'])
    await expect(client.request('/after')).rejects.toThrow('connection was closed')
  })

  it('renews after a long idle period and surfaces invalid keys without sending the write', async () => {
    let now = initialTime
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const fetch = vi.fn(async () => Response.json({ error: { code: 'AuthenticationRequired', message: 'The supplied API key is invalid.' } }, { status: 401 }))
    vi.stubGlobal('fetch', fetch)
    const client = new QuillClient(connection, 'old-token')
    client.enableRenewal('expired-key', expires(now + 1000))
    now += 10_000
    await expect(client.request('/api/items', 'POST', { value: 'draft' })).rejects.toThrow('API key is invalid')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(String(fetch.mock.calls[0][0])).toContain('/gui/auth/login')
  })

  it('does not replay a rejected write, but attempts renewal before the next request', async () => {
    const now = initialTime
    vi.spyOn(Date, 'now').mockReturnValue(now)
    const fetch = vi.fn(async (url: string) => {
      const path = new URL(url).pathname
      if (path === '/gui/auth/login') return Response.json({ accessToken: 'new-token', role: 'admin', expiresAt: expires(now + 3_600_000) })
      if (path === '/gui/settings') return Response.json({ databaseScoped: true })
      if (path === '/admin/databases') return Response.json({ value: [{ name: 'appz-unit' }] })
      if (path === '/write') return Response.json({ error: { code: 'AuthenticationRequired', message: 'Token rejected' } }, { status: 401 })
      return Response.json({ ok: true })
    })
    vi.stubGlobal('fetch', fetch)
    const client = new QuillClient(connection, 'old-token')
    client.enableRenewal('fixture-key', expires(now + 3_600_000))
    await expect(client.request('/write', 'POST', { value: 1 })).rejects.toThrow('Token rejected')
    expect(fetch).toHaveBeenCalledTimes(1)
    await client.request('/read')
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/write'))).toHaveLength(1)
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/gui/auth/login'))).toHaveLength(1)
  })

  it('rejects changed scope and revokes the newly issued token', async () => {
    let now = initialTime
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const path = new URL(url).pathname
      calls.push(path)
      if (path === '/gui/auth/login') return Response.json({ accessToken: 'new-token', role: 'admin', expiresAt: expires(now + 10_000) })
      if (path === '/gui/settings') return Response.json({ databaseScoped: false })
      if (path === '/admin/databases') return Response.json({ value: [{ name: 'appz-unit' }] })
      return new Response(null, { status: 204 })
    }))
    const client = new QuillClient(connection, 'old-token')
    client.enableRenewal('fixture-key', expires(now + 1000))
    now += 1000
    await expect(client.request('/data')).rejects.toThrow('database-scoped key')
    expect(calls).toEqual(['/gui/auth/login', '/gui/settings', '/admin/databases', '/gui/auth/logout'])
  })

  it('waits for in-flight renewal when signing out and blocks the pending request', async () => {
    let now = initialTime
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    let resolveLogin!: (value: Response) => void
    let loginStarted!: () => void
    const started = new Promise<void>(resolve => { loginStarted = resolve })
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const path = new URL(url).pathname
      calls.push(path)
      if (path === '/gui/auth/login') {
        loginStarted()
        return new Promise<Response>(resolve => { resolveLogin = resolve })
      }
      if (path === '/gui/settings') return Response.json({ databaseScoped: true })
      if (path === '/admin/databases') return Response.json({ value: [{ name: 'appz-unit' }] })
      return new Response(null, { status: 204 })
    }))
    const client = new QuillClient(connection, 'old-token')
    client.enableRenewal('fixture-key', expires(now + 10_000))
    now += 9500
    const pending = client.request('/must-not-send')
    await started
    const logout = client.logout()
    resolveLogin(Response.json({ accessToken: 'new-token', role: 'admin', expiresAt: expires(now + 10_000) }))
    await expect(pending).rejects.toThrow('connection was closed')
    await logout
    expect(calls).not.toContain('/must-not-send')
    expect(calls.filter(path => path === '/gui/auth/logout')).toHaveLength(2)
  })
})
