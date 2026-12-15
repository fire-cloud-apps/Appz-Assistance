import { z } from 'zod'

export interface Connection {
  endpoint: string
  database: string
  restPath: string
}

export const connectionSchema = z.object({
  endpoint: z.string().url(),
  database: z.string().regex(/^(?:AppZ_|appz-)[A-Za-z0-9_-]+$/, 'Use an administrator-provisioned appz-<workspace> database.'),
  restPath: z.string().regex(/^\/[A-Za-z0-9_/-]+$/),
})

export function validateConnection(value: Connection): Connection {
  const parsed = connectionSchema.parse(value)
  const url = new URL(parsed.endpoint)
  if (url.username || url.password || url.search || url.hash) throw new Error('The endpoint must not contain credentials, query parameters, or a fragment.')
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost')) {
    throw new Error('Use HTTPS, or HTTP localhost for local development.')
  }
  const database = parsed.database.replace(/_/g, '-').toLowerCase()
  if (database.length > 63) throw new Error('Workspace database names must contain at most 63 characters.')
  return { ...parsed, database, endpoint: url.href.replace(/\/+$/, ''), restPath: parsed.restPath.replace(/\/+$/, '') }
}

export class QuillError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: string) {
    super(message)
    this.name = 'QuillError'
  }
}

export const loginSchema = z.object({
  accessToken: z.string().min(1),
  role: z.enum(['admin', 'authenticated', 'readonly']),
  expiresAt: z.string().datetime({ offset: true }),
})

const batchSchema = z.object({
  committed: z.boolean(),
  results: z.array(z.object({ status: z.number(), value: z.unknown().optional() })),
})

export class QuillClient {
  private readonly controller = new AbortController()
  constructor(public readonly connection: Connection, private readonly token: string) {}

  close() { this.controller.abort() }
  private fail(error: Error): never {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('appz-storage-error', { detail: error.message }))
    }
    throw error
  }

  async request(path: string, method = 'GET', body?: unknown, transactionId?: string): Promise<unknown> {
    if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid API path.')
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Quill-Json-Columns': 'raw' }
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (transactionId) headers['X-Quill-Transaction-Id'] = transactionId
    let response: Response
    try {
      response = await fetch(`${this.connection.endpoint}${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store', credentials: 'omit', redirect: 'error',
        signal: AbortSignal.any([this.controller.signal, AbortSignal.timeout(30_000)]),
      })
    } catch {
      if (this.controller.signal.aborted) throw new Error('The storage connection was closed. No further requests will be sent.')
      this.fail(new Error(method === 'GET'
        ? 'QuillDB is unreachable. Check the endpoint, HTTPS certificate, CORS, and connection.'
        : 'QuillDB did not confirm the operation. Reload and verify the server data before retrying; the write may have committed.'))
    }
    if (response.status === 204) return undefined
    let value: unknown
    try { value = await response.json() }
    catch { this.fail(new Error(`QuillDB returned an invalid response (${response.status}). Verify the endpoint and API availability.`)) }
    if (!response.ok) {
      const error = z.object({ error: z.object({ code: z.string(), message: z.string() }) }).safeParse(value)
      this.fail(new QuillError(error.success ? error.data.error.message : `QuillDB request failed (${response.status}).`,
        response.status, error.success ? error.data.error.code : 'InvalidResponse'))
    }
    return value
  }

  async batch(operations: Record<string, unknown>[], transactionId?: string, readOnly = false) {
    const response = batchSchema.parse(await this.request(`${this.connection.restPath}/$batch`, 'POST',
      transactionId ? { operations } : { database: this.connection.database, readOnly, operations }, transactionId))
    if (response.results.length !== operations.length) throw new Error('QuillDB returned an incomplete batch response.')
    for (const [index, result] of response.results.entries()) {
      const missingRecord = result.status === 404 && ['getTable', 'deleteTable'].includes(String(operations[index].op))
      if (result.status >= 400 && !missingRecord) this.fail(new QuillError('A QuillDB batch operation failed.', result.status, 'BatchFailed'))
    }
    if (!transactionId && !readOnly && !response.committed) throw new Error('QuillDB did not confirm the batch commit.')
    return response.results
  }

  async transaction<T>(callback: (id: string) => Promise<T>): Promise<T> {
    const root = `${this.connection.restPath}/$transactions`
    const session = z.object({ id: z.string() }).parse(await this.request(root, 'POST', { database: this.connection.database }))
    let committed = false
    try {
      const result = await callback(session.id)
      z.object({ state: z.literal('Committed') }).parse(await this.request(`${root}/${encodeURIComponent(session.id)}/commit`, 'POST'))
      committed = true
      return result
    } finally {
      if (!committed) {
        try { await this.request(`${root}/${encodeURIComponent(session.id)}/rollback`, 'POST') }
        catch (reason) { console.error('QuillDB rollback could not be confirmed:', reason instanceof Error ? reason.message : 'Unknown error') }
      }
    }
  }
}
