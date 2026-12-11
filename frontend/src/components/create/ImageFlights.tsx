import { m } from 'motion/react'
import { createPortal } from 'react-dom'
import type { AssemblyImage } from '../../features/create/assembly'
import { IMAGE_FLIGHT, type ImageFate } from '../../features/create/imageFlights'
import { EASE } from '../../features/create/motionTokens'

/** Images en vol, dans un calque au-dessus de toute la page (jamais coupées par l'écran du téléphone pendant le trajet). */
export function FlightLayer({ images, fates }: { images: AssemblyImage[]; fates: Record<string, ImageFate> }) {
  const flights = images.flatMap((image) => {
    const fate = fates[image.key]
    return fate?.kind === 'flying' ? [{ image, fate }] : []
  })
  if (flights.length === 0 || typeof document === 'undefined') return null
  return createPortal(
    <div className="gb-flight-layer" aria-hidden="true" data-testid="flight-layer">
      {flights.map(({ image, fate }) => (
        <m.img
          key={image.key}
          src={image.src}
          alt=""
          className="gb-flight-img"
          data-testid="flying-image"
          data-asset={image.assetId}
          initial={{ x: fate.from.left, y: fate.from.top, width: fate.from.width, height: fate.from.height, borderRadius: 14 }}
          animate={{ x: fate.to.left, y: fate.to.top, width: fate.to.width, height: fate.to.height, borderRadius: fate.radius }}
          transition={{ duration: IMAGE_FLIGHT.ms / 1000, ease: EASE }}
        />
      ))}
    </div>,
    document.body,
  )
}
