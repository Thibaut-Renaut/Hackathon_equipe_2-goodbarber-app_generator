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

/** Navigation du Studio (sous /studio, P10D). `/studio/_ui` (revue visuelle) n'y figure volontairement pas ; les pages client (/, /generate) ne l'affichent pas. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/studio/nouveau', label: 'Nouveau projet', icon: FolderSimplePlusIcon },
  { path: '/studio', label: 'Studio', icon: SquaresFourIcon },
  { path: '/studio/business-dna', label: 'ADN de l’activité', icon: FingerprintIcon },
  { path: '/studio/charte', label: 'Charte', icon: PaletteIcon },
  { path: '/studio/review', label: 'Validation et synchronisation', icon: CheckSquareOffsetIcon },
  { path: '/studio/rapport', label: 'Rapport', icon: ChartBarIcon },
]
