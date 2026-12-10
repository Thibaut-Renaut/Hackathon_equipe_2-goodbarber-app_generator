import { useState, type ReactNode } from 'react'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { Tabs } from './ui/Tabs'

export interface StudioColumn {
  id: string
  title: string
  description: string
  content: ReactNode
}

/** Largeur à partir de laquelle les 3 colonnes sont affichées côte à côte (breakpoint lg de Tailwind). */
export const STUDIO_COLUMNS_QUERY = '(min-width: 1024px)'

/** Écran de projection (même seuil que la variante Tailwind `projector` de index.css). */
export const PROJECTOR_QUERY = '(min-width: 1600px)'

/**
 * Écran de scène du Studio : Sources & couverture | Décisions | App.
 * ≥ 1024 px : 3 colonnes. En dessous (tablette) : une colonne à la fois, via des onglets,
 * sans perte de contenu (les mêmes colonnes, dans le même ordre).
 */
export function StudioLayout({ columns }: { columns: StudioColumn[] }) {
  const wide = useMediaQuery(STUDIO_COLUMNS_QUERY)
  const [active, setActive] = useState(columns[0]?.id ?? '')

  if (!wide) {
    return (
      <Tabs
        label="Colonnes du Studio"
        value={active}
        onValueChange={setActive}
        items={columns.map((column) => ({
          id: column.id,
          label: column.title,
          content: <ColumnBody column={column} />,
        }))}
      />
    )
  }

  return (
    <div className="grid grid-cols-3 gap-5 projector:gap-8" data-testid="studio-columns">
      {columns.map((column) => (
        <section
          key={column.id}
          aria-labelledby={`col-${column.id}`}
          className="flex min-w-0 flex-col rounded-lg border border-line bg-surface shadow-card"
        >
          <header className="border-b border-line px-5 py-4">
            <h2 id={`col-${column.id}`} className="text-2xl text-ink">
              {column.title}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">{column.description}</p>
          </header>
          <div className="flex-1 px-5 py-4">{column.content}</div>
        </section>
      ))}
    </div>
  )
}

function ColumnBody({ column }: { column: StudioColumn }) {
  return (
    <section aria-label={column.title}>
      <p className="mb-4 text-sm text-ink-muted">{column.description}</p>
      {column.content}
    </section>
  )
}
