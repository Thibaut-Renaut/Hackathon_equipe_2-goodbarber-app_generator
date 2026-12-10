import type { ContentOrigin } from '../../types/generated'
import { OriginBadge } from '../OriginBadge'
import { usePhoneDisplay } from './phoneContext'

/** Badge d'origine compact d'un contenu du téléphone, masqué si « Afficher les origines » est désactivé. */
export function OriginMark({ origin, className }: { origin: ContentOrigin | null | undefined; className?: string }) {
  const { showOrigins } = usePhoneDisplay()
  if (!showOrigins || !origin) return null
  return <OriginBadge origin={origin} compact className={className} />
}
