export type Issue = { path: string; code: string }

export class ApiError extends Error {
  readonly status: number
  readonly issues: Issue[]

  constructor(status: number, issues: Issue[]) {
    super(`HTTP ${status}`)
    this.status = status
    this.issues = issues
  }
}

function parseIssues(payload: unknown): Issue[] {
  if (!payload || typeof payload !== 'object' || !('issues' in payload) || !Array.isArray(payload.issues)) return []
  return payload.issues.filter((issue: unknown): issue is Issue =>
    !!issue && typeof issue === 'object'
    && 'path' in issue && typeof issue.path === 'string'
    && 'code' in issue && typeof issue.code === 'string',
  )
}

export const rateLimitMessage = 'Слишком много запросов. Подождите немного и попробуйте ещё раз.'

type RequestOptions = {
  method?: string
  body?: unknown
  signal?: AbortSignal
  credentials?: RequestCredentials
}

async function fetchApi(
  path: string,
  { method = 'GET', body, signal, credentials }: RequestOptions = {},
) {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    credentials,
  })

  if (!response.ok) {
    const issues = response.status === 422 ? parseIssues(await response.json().catch(() => null)) : []
    throw new ApiError(response.status, issues)
  }
  return response
}

export async function request<T>(path: string, options?: RequestOptions): Promise<T> {
  return (await fetchApi(path, options)).json()
}

export async function requestNoContent(path: string, options: RequestOptions): Promise<void> {
  await fetchApi(path, options)
}

export const isStatus = (error: unknown, status: number) =>
  error instanceof ApiError && error.status === status
