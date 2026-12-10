import type { AgentResult } from '../types/generated'

/** Codes d'erreur normalisés : ceux de `agent-result` (schemas/agent-result.schema.json). */
export type ErrorCode = AgentResult['errors'][number]['code']

export const DEFAULT_TIMEOUT_MS = 10_000

export class ApiError extends Error {
  readonly code: ErrorCode
  readonly status: number | null
  readonly retryable: boolean

  constructor(code: ErrorCode, message: string, options: { status?: number | null; retryable?: boolean } = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = options.status ?? null
    this.retryable = options.retryable ?? false
  }
}

function codeForStatus(status: number): { code: ErrorCode; retryable: boolean } {
  if (status === 404) return { code: 'not_found', retryable: false }
  if (status === 401 || status === 403) return { code: 'auth_error', retryable: false }
  if (status === 408 || status === 504) return { code: 'timeout', retryable: true }
  if (status === 422) return { code: 'schema_validation', retryable: false }
  if (status === 429) return { code: 'rate_limited', retryable: true }
  if (status >= 500) return { code: 'internal', retryable: status === 502 || status === 503 }
  return { code: 'internal', retryable: false }
}

/** Le backend peut renvoyer une erreur déjà normalisée ({ code, message, retryable }) : on la respecte. */
async function errorFromResponse(response: Response): Promise<ApiError> {
  const fallback = codeForStatus(response.status)
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    // corps absent ou non JSON : on garde le code dérivé du statut HTTP
  }
  const detail = (body && typeof body === 'object' && 'detail' in body ? body.detail : body) as
    | { code?: unknown; message?: unknown; retryable?: unknown }
    | string
    | null
  if (detail && typeof detail === 'object') {
    return new ApiError(
      typeof detail.code === 'string' ? (detail.code as ErrorCode) : fallback.code,
      typeof detail.message === 'string' ? detail.message : `Erreur API ${response.status}`,
      { status: response.status, retryable: typeof detail.retryable === 'boolean' ? detail.retryable : fallback.retryable },
    )
  }
  const message = typeof detail === 'string' ? detail : `Erreur API ${response.status}`
  return new ApiError(fallback.code, message, { status: response.status, retryable: fallback.retryable })
}

/**
 * GET JSON typé sur l'API du backend (base `/api`, proxifiée par Vite).
 * Délai d'expiration via AbortController ; toute erreur est convertie en ApiError.
 */
export async function apiGet<T>(path: string, options: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<T> {
  if (!path.startsWith('/api/')) throw new Error(`Chemin d'API invalide : ${path}`)
  const controller = new AbortController()
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const onOuterAbort = () => controller.abort()
  options.signal?.addEventListener('abort', onOuterAbort)

  try {
    let response: Response
    try {
      response = await fetch(path, { headers: { Accept: 'application/json' }, signal: controller.signal })
    } catch (error) {
      if (timedOut) throw new ApiError('timeout', `Pas de réponse de l'API après ${timeoutMs / 1000} s`, { retryable: true })
      if (options.signal?.aborted) throw error // annulation voulue (TanStack Query) : ne pas la transformer
      throw new ApiError('provider_error', 'API injoignable — le backend est-il lancé ?', { retryable: true })
    }
    if (!response.ok) throw await errorFromResponse(response)
    try {
      return (await response.json()) as T
    } catch {
      throw new ApiError('schema_validation', 'Réponse de l’API illisible (JSON attendu)', { status: response.status })
    }
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onOuterAbort)
  }
}

/** Politique de retry bornée pour TanStack Query : 2 essais supplémentaires, erreurs retryables seulement. */
export function shouldRetry(failureCount: number, error: Error): boolean {
  return failureCount < 2 && error instanceof ApiError && error.retryable
}
