import { ImageIcon, ProhibitIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { ResolvedAsset } from '../../features/blueprint/resolve'
import { cn } from '../ui/cn'
import { usePhoneDisplay } from './phoneContext'

export interface PhoneImageProps {
  asset: ResolvedAsset | null
  className?: string
  /** Format de l'emplacement (classe Tailwind aspect-*). */
  aspect?: string
}

/**
 * Image d'un asset dans le téléphone (choix B1) : servie par le backend en mode API ; sinon, ou en cas
 * d'échec, emplacement neutre qui dit pourquoi. Un asset non réutilisable n'est jamais affiché en clair.
 * Texte alternatif : `detection_context.alt` de l'inventaire quand il existe.
 */
export function PhoneImage({ asset, className, aspect = 'aspect-[16/9]' }: PhoneImageProps) {
  const { imageSrc, audience } = usePhoneDisplay()
  const [failed, setFailed] = useState(false)
  if (!asset) return null

  const src = asset.status === 'available' && !failed ? imageSrc(asset.asset) : null
  if (src && asset.status === 'available') {
    return (
      <img
        src={src}
        alt={asset.alt ?? ''}
        onError={() => setFailed(true)}
        data-asset={asset.ref}
        className={cn('w-full rounded-(--bp-radius) object-cover', aspect, className)}
      />
    )
  }

  const blocked = asset.status === 'blocked'
  const reason =
    asset.status === 'missing'
      ? `image manquante : ${asset.ref}`
      : blocked
        ? 'image non réutilisable sans validation'
        : asset.status === 'not_downloaded'
          ? 'image non téléchargée'
          : failed
            ? 'image non servie par le backend'
            : 'image de l’organisation (non chargée en mode Exemples)'
  const alt = asset.status === 'missing' ? null : asset.alt
  // client : emplacement neutre (icône + texte alternatif), sans raison technique ; image manquante : rien
  if (audience === 'client') {
    if (asset.status === 'missing') return null
    return (
      <div
        role="img"
        aria-label={alt ?? 'Image'}
        data-asset={asset.ref}
        data-asset-status={asset.status}
        className={cn('flex w-full flex-col items-center justify-center gap-1 rounded-(--bp-radius) bg-current/5 px-3 text-center opacity-80', aspect, className)}
      >
        <ImageIcon aria-hidden="true" size={22} />
        {alt && <span className="text-[11px] leading-tight opacity-80">{alt}</span>}
      </div>
    )
  }
  const Icon = blocked || asset.status === 'missing' ? ProhibitIcon : ImageIcon
  return (
    <div
      role="img"
      aria-label={alt ? `${alt} — ${reason}` : reason}
      data-asset={asset.ref}
      data-asset-status={asset.status}
      className={cn(
        'flex w-full flex-col items-center justify-center gap-1 rounded-(--bp-radius) border border-dashed border-current/30 bg-current/5 px-3 text-center opacity-80',
        aspect,
        className,
      )}
    >
      <Icon aria-hidden="true" size={22} />
      <span className="text-[11px] leading-tight font-medium">{reason}</span>
      {alt && <span className="text-[11px] leading-tight opacity-80">« {alt} »</span>}
    </div>
  )
}
