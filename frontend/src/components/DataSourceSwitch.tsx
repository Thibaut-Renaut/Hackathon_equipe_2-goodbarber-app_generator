import { useId } from 'react'
import { useDataSource, type DataSource } from '../data/DataSourceContext'
import { cn } from './ui/cn'

const OPTIONS: Array<{ value: DataSource; label: string }> = [
  { value: 'api', label: 'API' },
  { value: 'fixtures', label: 'Exemples' },
]

/** Sélecteur de source de données (groupe de boutons radio natifs : clavier et lecteurs d'écran gratuits). */
export function DataSourceSwitch() {
  const { source, setSource } = useDataSource()
  const name = useId()
  return (
    <fieldset className="flex items-center gap-2">
      <legend className="sr-only">Source des données</legend>
      <span aria-hidden="true" className="text-sm text-ink-muted">
        Source
      </span>
      <div className="flex rounded-md border border-line-strong bg-surface p-0.5">
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            className={cn(
              'cursor-pointer rounded-sm px-3 py-1 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent',
              source === option.value ? 'bg-ink text-paper' : 'text-ink-muted hover:text-ink',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={source === option.value}
              onChange={() => setSource(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
