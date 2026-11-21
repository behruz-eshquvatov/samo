import createClient, { type Middleware } from 'openapi-fetch'
import type { components, paths } from './schema'
import { clearToken, getToken } from '../auth/token'

export type Schemas = components['schemas']
export type Problem = Schemas['Problem']

const auth: Middleware = {
  onRequest({ request }) {
    const token = getToken()
    if (token && !request.headers.has('Authorization')) {
      request.headers.set('Authorization', `Bearer ${token}`)
    }
    return request
  },
  async onResponse({ response }) {
    // A rejected or suspended partner token signs the user out. Other 401s
    // (for example a guest-only route) leave the session alone.
    if ((response.status === 401 || response.status === 403) && getToken()) {
      const body = await response
        .clone()
        .json()
        .catch(() => null)
      if (body?.code === 'invalid_partner_credentials' || body?.code === 'partner_suspended') clearToken()
    }
    return response
  },
}

/**
 * Where API calls go. Empty means the console's own origin: the admin backend in
 * production, or Vite's dev proxy. Set VITE_API_BASE_URL to call the Samo API
 * directly; that origin must then be in the API's SAMO_CORS_ORIGINS.
 */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

/** Turns an API path such as a photo's `/api/v1/...` URL into a full address. */
export function apiUrl(path: string): string {
  return /^https?:\/\//.test(path) ? path : `${API_BASE_URL}${path}`
}

export const api = createClient<paths>({ baseUrl: API_BASE_URL })
api.use(auth)

export class ApiError extends Error {
  readonly status: number
  readonly problem: Partial<Problem> | null

  constructor(status: number, problem: unknown) {
    const p = isProblem(problem) ? problem : null
    super(p?.detail || p?.title || `Request failed with status ${status}`)
    this.status = status
    this.problem = p
  }
}

function isProblem(value: unknown): value is Partial<Problem> {
  return typeof value === 'object' && value !== null && ('detail' in value || 'title' in value)
}

type Result<T> = { data?: T; error?: unknown; response: Response }

/** Returns the response data or throws an ApiError carrying the API's problem body. */
export async function unwrap<T>(request: Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await request
  if (!response.ok || error !== undefined) throw new ApiError(response.status, error)
  return data as T
}

/** Request options for endpoints that take raw file bytes. */
export function binaryBody(file: Blob) {
  return {
    body: file as unknown as string,
    bodySerializer: (body: unknown) => body as BodyInit,
    headers: { 'Content-Type': 'application/octet-stream' },
  }
}

export function describeError(error: unknown): { title: string; lines: string[] } {
  if (error instanceof ApiError) {
    const p = error.problem
    const lines: string[] = []
    if (error.status === 409 && p?.code?.includes('version')) {
      lines.push('Someone saved this record after you opened it. Reload it and make your change again.')
    } else if (p?.detail) {
      lines.push(p.detail)
    }
    for (const f of p?.field_errors ?? []) {
      lines.push(`${f.location.filter((part) => part !== 'body').join('.')}: ${f.message}`)
    }
    if (error.status === 403 && p?.code === 'partner_suspended') {
      lines.push('Samo has suspended this business account. Contact the Samo team.')
    }
    return { title: p?.title || `Error ${error.status}`, lines }
  }
  if (error instanceof TypeError) {
    return { title: 'Cannot reach the API', lines: ['Check your connection and try again.'] }
  }
  return { title: 'Something went wrong', lines: [error instanceof Error ? error.message : String(error)] }
}
