import { navIcon } from './icons'
import { TabButton, BottomBar } from './TabButton'
import { TopBar } from './TopBar'
import { isItemActive, type NavigationProps } from './types'

/** `tab_bar` (et repli de `unknown`) : toutes les entrées dans la barre du bas. */
export function TabBar({ app, screen, items, onSelect, children }: NavigationProps) {
  const homeId = app.home.homeSection?.section.section_id ?? null
  return (
    <>
      <TopBar app={app} />
      <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      <BottomBar>
        {items.map((item) => (
          <TabButton
            key={`${item.order}-${item.sectionId}`}
            icon={navIcon(item.iconKeyword)}
            label={item.label}
            active={isItemActive(item, screen, homeId)}
            disabled={!item.exists}
            onClick={() => onSelect(item)}
          />
        ))}
      </BottomBar>
    </>
  )
}
