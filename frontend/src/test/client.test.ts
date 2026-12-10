import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiGet, shouldRetry } from '../api/client'

afterEach(() => vi.useRealTimers())

describe('apiGet', () => {
  it('renvoie le JSON typé', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"a":1}')))
    await expect(apiGet<{ a: number }>('/api/x')).resolves.toEqual({ a: 1 })
  })

  it.each([
    [404, 'not_found', false],
    [401, 'auth_error', false],
    [429, 'rate_limited', true],
    [503, 'internal', true],
    [500, 'internal', false],
  ])('HTTP %i -> %s (retryable=%s)', async (status, code, retryable) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status })))
    await expect(apiGet('/api/x')).rejects.toMatchObject({ name: 'ApiError', code, status, retryable })
  })

  it('respecte une erreur déjà normalisée par le backend', async () => {
    const body = { detail: { code: 'budget_exceeded', message: 'Budget du run dépassé', retryable: false } }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 409 })))
    await expect(apiGet('/api/x')).rejects.toMatchObject({ code: 'budget_exceeded', message: 'Budget du run dépassé' })
  })

  it('réseau coupé -> provider_error retryable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    await expect(apiGet('/api/x')).rejects.toMatchObject({ code: 'provider_error', retryable: true })
  })

  it('délai dépassé -> timeout', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_: string, init: RequestInit) =>
          new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
      ),
    )
    const promise = apiGet('/api/x', { timeoutMs: 1000 })
    const assertion = expect(promise).rejects.toMatchObject({ code: 'timeout' })
    await vi.advanceTimersByTimeAsync(1000)
    await assertion
  })

  it('refuse un chemin hors /api/', async () => {
    await expect(apiGet('https://exemple.test/x')).rejects.toThrow('Chemin d\'API invalide')
  })
})

describe('shouldRetry', () => {
  it('retry borné à 2 et seulement si retryable', () => {
    const retryable = new ApiError('timeout', 't', { retryable: true })
    expect(shouldRetry(0, retryable)).toBe(true)
    expect(shouldRetry(2, retryable)).toBe(false)
    expect(shouldRetry(0, new ApiError('not_found', 'n'))).toBe(false)
    expect(shouldRetry(0, new Error('autre'))).toBe(false)
  })
})
