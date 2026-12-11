/**
 * Cadre d'iPhone réaliste de /generate (P10F) : le formulaire et la scène de génération.
 *
 * Provenance : composant « iPhone » de Magic UI (https://magicui.design/docs/components/iphone,
 * registre https://magicui.design/r/iphone.json, fichier registry/magicui/iphone.tsx), © Magic UI, licence MIT :
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 *   documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 *   the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 *   to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
 *   copyright notice and this permission notice shall be included in all copies or substantial portions of the
 *   Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.
 *
 * Adaptations (P10F) :
 * - l'écran reçoit des enfants React (l'app) au lieu d'une image ou d'une vidéo (`src`, `videoSrc` retirés) ;
 * - identifiant du masque unique par instance (`useId`) : plusieurs téléphones sur la page sans conflit ;
 * - version claire seulement, teintes du cadre en variables CSS (generate.css, section « iPhone ») ;
 * - le SVG du cadre ne capte pas le pointeur : l'app dans l'écran reste cliquable ;
 * - le chemin `clipPath` inutilisé du fichier d'origine est retiré.
 * Aucune dépendance (le composant d'origine n'en avait pas).
 */
import { useId, type CSSProperties, type ReactNode } from 'react'

const PHONE_WIDTH = 433
const PHONE_HEIGHT = 882
const SCREEN_X = 21.25
const SCREEN_Y = 19.25
const SCREEN_WIDTH = 389.5
const SCREEN_HEIGHT = 843.5
const SCREEN_RADIUS = 55.75

const pct = (value: number, total: number) => `${(value / total) * 100}%`

/** Position et arrondi de l'écran dans le cadre (pourcentages du cadre : suit sa taille). */
const SCREEN_STYLE: CSSProperties = {
  left: pct(SCREEN_X, PHONE_WIDTH),
  top: pct(SCREEN_Y, PHONE_HEIGHT),
  width: pct(SCREEN_WIDTH, PHONE_WIDTH),
  height: pct(SCREEN_HEIGHT, PHONE_HEIGHT),
  borderRadius: `${pct(SCREEN_RADIUS, SCREEN_WIDTH)} / ${pct(SCREEN_RADIUS, SCREEN_HEIGHT)}`,
}

/** Proportions du cadre (largeur / hauteur), pour la mise en page. */
export const IPHONE_ASPECT = `${PHONE_WIDTH} / ${PHONE_HEIGHT}`

export interface DeviceIphoneProps {
  children?: ReactNode
  className?: string
  style?: CSSProperties
  /** Nom accessible du téléphone (sinon : décoratif). */
  label?: string
}

export function DeviceIphone({ children, className, style, label }: DeviceIphoneProps) {
  const maskId = `gb-iphone-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const mask = `url(#${maskId})`
  return (
    <div
      className={['gb-iphone', className].filter(Boolean).join(' ')}
      style={{ aspectRatio: IPHONE_ASPECT, ...style }}
      role={label ? 'group' : undefined}
      aria-label={label}
      data-testid="device-iphone"
    >
      <div className="gb-iphone-screen" style={SCREEN_STYLE}>
        {children}
      </div>

      <svg className="gb-iphone-frame" viewBox={`0 0 ${PHONE_WIDTH} ${PHONE_HEIGHT}`} fill="none" aria-hidden="true" focusable="false">
        <g mask={mask}>
          <path
            className="gb-iphone-edge"
            d="M2 73C2 32.6832 34.6832 0 75 0H357C397.317 0 430 32.6832 430 73V809C430 849.317 397.317 882 357 882H75C34.6832 882 2 849.317 2 809V73Z"
          />
          <path className="gb-iphone-edge" d="M0 171C0 170.448 0.447715 170 1 170H3V204H1C0.447715 204 0 203.552 0 203V171Z" />
          <path className="gb-iphone-edge" d="M1 234C1 233.448 1.44772 233 2 233H3.5V300H2C1.44772 300 1 299.552 1 299V234Z" />
          <path className="gb-iphone-edge" d="M1 319C1 318.448 1.44772 318 2 318H3.5V385H2C1.44772 385 1 384.552 1 384V319Z" />
          <path className="gb-iphone-edge" d="M430 279H432C432.552 279 433 279.448 433 280V384C433 384.552 432.552 385 432 385H430V279Z" />
          <path
            className="gb-iphone-body"
            d="M6 74C6 35.3401 37.3401 4 76 4H356C394.66 4 426 35.3401 426 74V808C426 846.66 394.66 878 356 878H76C37.3401 878 6 846.66 6 808V74Z"
          />
        </g>
        <path className="gb-iphone-edge" opacity="0.5" d="M174 5H258V5.5C258 6.60457 257.105 7.5 256 7.5H176C174.895 7.5 174 6.60457 174 5.5V5Z" />
        <path
          className="gb-iphone-bezel"
          d={`M${SCREEN_X} 75C${SCREEN_X} 44.2101 46.2101 ${SCREEN_Y} 77 ${SCREEN_Y}H355C385.79 ${SCREEN_Y} 410.75 44.2101 410.75 75V807C410.75 837.79 385.79 862.75 355 862.75H77C46.2101 862.75 ${SCREEN_X} 837.79 ${SCREEN_X} 807V75Z`}
          mask={mask}
        />
        {/* Dynamic Island */}
        <path className="gb-iphone-island" d="M154 48.5C154 38.2827 162.283 30 172.5 30H259.5C269.717 30 278 38.2827 278 48.5C278 58.7173 269.717 67 259.5 67H172.5C162.283 67 154 58.7173 154 48.5Z" />
        <path className="gb-iphone-island" d="M249 48.5C249 42.701 253.701 38 259.5 38C265.299 38 270 42.701 270 48.5C270 54.299 265.299 59 259.5 59C253.701 59 249 54.299 249 48.5Z" />
        <path className="gb-iphone-lens" d="M254 48.5C254 45.4624 256.462 43 259.5 43C262.538 43 265 45.4624 265 48.5C265 51.5376 262.538 54 259.5 54C256.462 54 254 51.5376 254 48.5Z" />
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse">
            <rect x="0" y="0" width={PHONE_WIDTH} height={PHONE_HEIGHT} fill="white" />
            <rect x={SCREEN_X} y={SCREEN_Y} width={SCREEN_WIDTH} height={SCREEN_HEIGHT} rx={SCREEN_RADIUS} ry={SCREEN_RADIUS} fill="black" />
          </mask>
        </defs>
      </svg>
    </div>
  )
}

/**
 * Barre d'état de l'écran (place de la Dynamic Island, décorative) : couleur de fond fournie par l'écran
 * (header de l'app), contenu libre à droite (indicateur discret).
 */
export function IphoneStatusBar({ background, color, right }: { background?: string; color?: string; right?: ReactNode }) {
  return (
    <div className="gb-iphone-status" style={{ background, color }} aria-hidden="true">
      <span className="gb-iphone-status-time">9:41</span>
      <span className="gb-iphone-status-right">{right}</span>
    </div>
  )
}
