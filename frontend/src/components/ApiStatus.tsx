import { useHealth } from '../api/health'

/** Indicateur d'état de l'API (P00) : « API : ok · schémas v2.0.0 ». Textes inchangés. */
export function ApiStatus() {
  const { data, error, isPending } = useHealth()
  if (isPending) return <span className="text-sm text-ink-muted">API : vérification…</span>
  if (error) return <span className="text-sm font-medium text-danger">API injoignable — lancer le backend (port 8000)</span>
  return (
    <span className="text-sm font-medium text-ok">
      API : {data.status} · schémas v{data.schema_version}
    </span>
  )
}
