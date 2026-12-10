import { useHealth } from '../api/health'

function ApiStatus() {
  const { data, error, isPending } = useHealth()
  if (isPending) return <span className="text-slate-500">API : vérification…</span>
  if (error) return <span className="text-red-600">API injoignable — lancer le backend (port 8000)</span>
  return (
    <span className="text-emerald-700">
      API : {data.status} · schémas v{data.schema_version}
    </span>
  )
}

const COLUMNS = [
  { title: 'Sources & couverture', hint: 'Sources trouvées (Exa, Tavily, Firecrawl, open data), pages, faits par famille.' },
  { title: 'Décisions', hint: 'Flux des événements du run (SSE), avec liens vers les preuves.' },
  { title: 'App', hint: 'Aperçu du blueprint, puis prévisualisation GoodBarber réelle.' },
]

export default function Studio() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <h1 className="text-lg font-semibold">GoodBarber AI Builder — Studio</h1>
        <ApiStatus />
      </header>
      <main className="grid grid-cols-1 gap-4 p-6 lg:grid-cols-3">
        {COLUMNS.map((column) => (
          <section key={column.title} className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="font-medium">{column.title}</h2>
            <p className="mt-2 text-sm text-slate-500">{column.hint}</p>
          </section>
        ))}
      </main>
    </div>
  )
}
