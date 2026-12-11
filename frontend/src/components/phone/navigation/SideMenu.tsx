import { ListIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '../../ui/cn'
import { navIcon } from './icons'
import { TopBar } from './TopBar'
import { isItemActive, type NavigationProps } from './types'

/** `side_menu` : bouton menu en haut, panneau latéral dans le cadre (Échap ferme, le focus revient au bouton). */
export function SideMenu({ app, screen, items, onSelect, children }: NavigationProps) {
  const [open, setOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const firstRef = useRef<HTMLButtonElement>(null)
  const homeId = app.home.homeSection?.section.section_id ?? null

  useEffect(() => {
    if (open) firstRef.current?.focus()
  }, [open])

  const close = () => {
    setOpen(false)
    toggleRef.current?.focus()
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <TopBar
        app={app}
        leading={
          <button ref={toggleRef} type="button" aria-expanded={open} aria-controls="phone-side-menu" onClick={() => setOpen((value) => !value)} className="rounded p-1">
            <ListIcon aria-hidden="true" size={22} />
            <span className="sr-only">Menu</span>
          </button>
        }
      />
      <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      {open && (
        <div
          className="absolute inset-0 z-10 flex"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              close()
            }
          }}
        >
          <nav id="phone-side-menu" aria-label="Navigation de l’app" className="flex w-3/4 flex-col bg-(--bp-navbar-bg) py-3 text-(--bp-navbar-text) shadow-xl">
            <button type="button" onClick={close} className="mx-3 mb-2 self-end rounded p-1">
              <XIcon aria-hidden="true" size={18} />
              <span className="sr-only">Fermer le menu</span>
            </button>
            <ul>
              {items.map((item, index) => {
                const Icon = navIcon(item.iconKeyword)
                const active = isItemActive(item, screen, homeId)
                return (
                  <li key={`${item.order}-${item.sectionId}`}>
                    <button
                      ref={index === 0 ? firstRef : undefined}
                      type="button"
                      disabled={!item.exists}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => {
                        onSelect(item)
                        setOpen(false)
                      }}
                      className={cn('flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm disabled:opacity-40', active && 'bg-current/10 font-semibold text-(--bp-primary)')}
                    >
                      <Icon aria-hidden="true" size={20} />
                      {item.label}
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>
          <button type="button" aria-label="Fermer le menu" tabIndex={-1} onClick={close} className="flex-1 bg-black/30" />
        </div>
      )}
    </div>
  )
}
