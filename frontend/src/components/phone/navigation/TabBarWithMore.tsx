import { CaretRightIcon, DotsThreeOutlineIcon } from '@phosphor-icons/react'
import { usePhoneDisplay } from '../phoneContext'
import { navIcon } from './icons'
import { BottomBar, TabButton } from './TabButton'
import { TopBar } from './TopBar'
import { isItemActive, TAB_BAR_MAX_ITEMS, TAB_BAR_VISIBLE_WITH_MORE, type NavigationProps } from './types'

/** `tab_bar_with_more` : au-delà de 5 entrées, 4 onglets puis « Plus » qui liste la suite. */
export function TabBarWithMore({ app, screen, items, onSelect, children }: NavigationProps) {
  const { navigate } = usePhoneDisplay()
  const homeId = app.home.homeSection?.section.section_id ?? null
  const overflow = items.length > TAB_BAR_MAX_ITEMS
  const visible = overflow ? items.slice(0, TAB_BAR_VISIBLE_WITH_MORE) : items
  const rest = overflow ? items.slice(TAB_BAR_VISIBLE_WITH_MORE) : []
  const moreActive = screen.kind === 'more' || rest.some((item) => isItemActive(item, screen, homeId))
  return (
    <>
      <TopBar app={app} />
      <main className="min-h-0 flex-1 overflow-y-auto">
        {screen.kind === 'more' ? (
          <ul aria-label="Autres rubriques" className="flex flex-col px-4 py-3">
            {rest.map((item) => {
              const Icon = navIcon(item.iconKeyword)
              return (
                <li key={`${item.order}-${item.sectionId}`} className="border-b border-current/10 last:border-b-0">
                  <button type="button" disabled={!item.exists} onClick={() => onSelect(item)} className="flex w-full items-center gap-3 py-3 text-left text-sm disabled:opacity-40">
                    <Icon aria-hidden="true" size={20} className="text-(--bp-primary)" />
                    <span className="flex-1">{item.label}</span>
                    <CaretRightIcon aria-hidden="true" size={14} />
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          children
        )}
      </main>
      <BottomBar>
        {visible.map((item) => (
          <TabButton
            key={`${item.order}-${item.sectionId}`}
            icon={navIcon(item.iconKeyword)}
            label={item.label}
            active={isItemActive(item, screen, homeId)}
            disabled={!item.exists}
            onClick={() => onSelect(item)}
          />
        ))}
        {overflow && <TabButton icon={DotsThreeOutlineIcon} label="Plus" active={moreActive} onClick={() => navigate({ kind: 'more' })} />}
      </BottomBar>
    </>
  )
}
