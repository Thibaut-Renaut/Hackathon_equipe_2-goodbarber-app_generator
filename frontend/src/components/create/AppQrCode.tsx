import { useEffect, useState } from 'react'
import { COPY } from '../../features/create/copy'

/**
 * QR code de l'app (P10I) : « Scannez pour ouvrir votre app sur votre téléphone ». Affiché seulement avec un lien réel (https).
 * Génération : bibliothèque `uqr` (MIT, sans dépendance, ADR-092), chargée à la demande (chunk séparé, seulement
 * sur la vue finale). Rendu en SVG React (pas d'injection de HTML). Rien n'est affiché tant que le code n'est pas prêt
 * ou s'il ne peut pas être généré.
 */
export function AppQrCode({ url }: { url: string }) {
  const [modules, setModules] = useState<{ url: string; data: boolean[][] } | null>(null)

  useEffect(() => {
    let alive = true
    import('uqr').then(
      ({ encode }) => {
        if (!alive) return
        try {
          setModules({ url, data: encode(url, { ecc: 'M', border: 2 }).data })
        } catch {
          setModules(null)
        }
      },
      () => alive && setModules(null),
    )
    return () => {
      alive = false
    }
  }, [url])

  if (!modules || modules.url !== url) return null
  const size = modules.data.length
  const path = modules.data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('')

  return (
    <figure className="gb-app-qr" data-testid="app-qr">
      <svg viewBox={`0 0 ${size} ${size}`} width="112" height="112" role="img" aria-label={COPY.final.qrCode} shapeRendering="crispEdges" data-url={url}>
        <rect width={size} height={size} fill="#fff" />
        <path d={path} fill="#0F1A2E" />
      </svg>
      <figcaption className="gb-app-qr-caption">Scannez pour ouvrir votre app sur votre téléphone</figcaption>
    </figure>
  )
}
