import {
  ChartBarIcon,
  CheckSquareOffsetIcon,
  FingerprintIcon,
  FolderSimplePlusIcon,
  PaletteIcon,
  SquaresFourIcon,
  type Icon,
} from '@phosphor-icons/react'

export interface NavItem {
  path: string
  label: string
  icon: Icon
}

/** Navigation principale. `/_ui` (revue visuelle) n'y figure volontairement pas. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/nouveau', label: 'Nouveau projet', icon: FolderSimplePlusIcon },
  { path: '/studio', label: 'Studio', icon: SquaresFourIcon },
  { path: '/business-dna', label: 'Business DNA', icon: FingerprintIcon },
  { path: '/charte', label: 'Charte', icon: PaletteIcon },
  { path: '/review', label: 'Review & Sync', icon: CheckSquareOffsetIcon },
  { path: '/rapport', label: 'Rapport', icon: ChartBarIcon },
]
