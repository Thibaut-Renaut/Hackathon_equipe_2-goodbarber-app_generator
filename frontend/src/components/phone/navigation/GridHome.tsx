import { CaretLeftIcon } from '@phosphor-icons/react'
import { TopBar } from './TopBar'
import type { NavigationProps } from './types'

/** `grid_home` : l'accueil présente les entrées en grille (HomeScreen) ; ailleurs, un bouton retour. */
export function GridHome({ app, screen, onHome, children }: NavigationProps) {
  return (
    <>
      <TopBar
        app={app}
        leading={
          screen.kind !== 'home' ? (
            <button type="button" onClick={onHome} className="rounded p-1">
              <CaretLeftIcon aria-hidden="true" size={20} />
              <span className="sr-only">Retour à l’accueil</span>
            </button>
          ) : undefined
        }
      />
      <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
    </>
  )
}
