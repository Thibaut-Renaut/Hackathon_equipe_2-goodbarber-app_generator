import { useQuery } from '@tanstack/react-query'

export type Health = { status: string; schema_version: string }

export async function fetchHealth(): Promise<Health> {
  const response = await fetch('/api/health')
  if (!response.ok) throw new Error(`API ${response.status}`)
  return response.json()
}

export function useHealth() {
  return useQuery({ queryKey: ['health'], queryFn: fetchHealth, refetchInterval: 10_000, retry: false })
}
