import type { ReactNode } from 'react'

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
      <div>
        <h1 className="text-display text-ink">{title}</h1>
        <p className="mt-2 max-w-3xl text-lg text-ink-muted">{description}</p>
      </div>
      {actions}
    </header>
  )
}
