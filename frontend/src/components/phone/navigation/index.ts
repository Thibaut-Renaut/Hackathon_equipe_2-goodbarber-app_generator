import type { ComponentType } from 'react'
import type { NavigationPattern } from '../../../features/blueprint/resolve'
import { GridHome } from './GridHome'
import { SideMenu } from './SideMenu'
import { TabBar } from './TabBar'
import { TabBarWithMore } from './TabBarWithMore'
import type { NavigationProps } from './types'

/** Un composant par `navigation.pattern` (exhaustif) ; `unknown` est rendu comme `tab_bar` et signalé. */
export const NAVIGATION_COMPONENTS: Record<NavigationPattern, ComponentType<NavigationProps>> = {
  tab_bar: TabBar,
  tab_bar_with_more: TabBarWithMore,
  side_menu: SideMenu,
  grid_home: GridHome,
  unknown: TabBar,
}
