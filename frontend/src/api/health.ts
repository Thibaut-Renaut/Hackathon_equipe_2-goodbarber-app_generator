import { useQuery } from '@tanstack/react-query'
import { apiGet } from './client'
import { endpoints } from './endpoints'

export type Health = { status: string; schema_version: string }

export function fetchHealth(signal?: AbortSignal): Promise<Health> {
  return apiGet<Health>(endpoints.health(), { signal, timeoutMs: 5_000 })
}

export function useHealth() {
  return useQuery({ queryKey: ['health'], queryFn: ({ signal }) => fetchHealth(signal), refetchInterval: 10_000, retry: false })
}
