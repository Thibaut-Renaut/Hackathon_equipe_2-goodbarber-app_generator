/**
 * Fond « aurore » de la scène de génération (/generate, P10E).
 *
 * Provenance : composant « Aurora Hero » de Vengeance UI (https://www.vengenceui.com/components/aurora-hero,
 * registre https://raw.githubusercontent.com/Ashutoshx7/VengeanceUI/main/public/r/aurora-hero.json),
 * © 2025-2026 Ashutoshx7, licence MIT :
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 *   documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 *   the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 *   to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
 *   copyright notice and this permission notice shall be included in all copies or substantial portions of the
 *   Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.
 *
 * Adaptations (P10E) :
 * - palette arc-en-ciel remplacée par la palette GoodBarber (corail, pêche, ambre, bleu nuit très dilué), passée
 *   par variables CSS ; version claire uniquement ; titre, interrupteur `showSwitch`, `useState` et `cn` retirés ;
 * - animation sur `transform` (bande élargie qui glisse d'une période exacte, boucle sans saut) au lieu de
 *   `background-position` ;
 * - trois ambiances (froide et lente, chaude, plus chaude et plus vive) superposées : l'étape change seulement
 *   leur opacité (fondu de 1,4 s), donc ni la teinte ni la vitesse ne « sautent » ;
 * - intensité réduite (opacité, flou, masque radial, voile blanc ; P10F : centrée sur le téléphone, opacité 0,34) : contraste AA du texte
 *   vérifié par test (src/test/generateScene.test.tsx) ;
 * - effet cannelé (`backdrop-filter: url(#…)`) seulement dans les navigateurs Chromium, repli en dégradé flouté
 *   ailleurs ; fond figé avec `prefers-reduced-motion` et pendant l'écran d'erreur (`paused`).
 * Styles : generate.css (section « Fond aurore »).
 */
import { useMemo, type CSSProperties } from 'react'
import { AURORA_MAX_STRENGTH, AURORA_PALETTES, FLUTED_FILTER_ID, supportsFlutedBackdrop, type AuroraTone } from '../../features/create/aurora'

// Image du filtre cannelé (inchangée) : dégradés radiaux qui décalent l'arrière-plan bande par bande.
const FILTER_IMAGE =
  'data:image/svg+xml,' +
  encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1' color-interpolation-filters='sRGB'>
  <g><rect width='1' height='1' fill='black'/><rect width='1' height='1' fill='url(#red)' style='mix-blend-mode:screen'/>
  <rect width='1' height='1' fill='url(#green)' style='mix-blend-mode:screen'/><rect width='1' height='1' fill='url(#yellow)' style='mix-blend-mode:screen'/></g>
  <defs><radialGradient id='yellow' cx='0' cy='0' r='1'><stop stop-color='yellow'/><stop stop-color='yellow' offset='1' stop-opacity='0'/></radialGradient>
  <radialGradient id='green' cx='1' cy='0' r='1'><stop stop-color='green'/><stop stop-color='green' offset='1' stop-opacity='0'/></radialGradient>
  <radialGradient id='red' cx='0' cy='1' r='1'><stop stop-color='red'/><stop stop-color='red' offset='1' stop-opacity='0'/></radialGradient></defs></svg>`)

export interface AuroraBackgroundProps {
  tone: AuroraTone
  /** Fond figé (écran d'erreur). */
  paused?: boolean
  /** Force l'effet cannelé (true) ou le repli (false) ; par défaut : détection du navigateur. */
  fluted?: boolean
}

export function AuroraBackground({ tone, paused = false, fluted }: AuroraBackgroundProps) {
  const useFluted = useMemo(() => fluted ?? supportsFlutedBackdrop(), [fluted])
  const style = useMemo(() => {
    const vars: Record<string, string> = { '--aurora-strength': String(AURORA_MAX_STRENGTH) }
    for (const [name, colors] of Object.entries(AURORA_PALETTES)) colors.forEach((color, index) => (vars[`--aurora-${name}-${index}`] = color))
    return vars as CSSProperties
  }, [])

  return (
    <div
      className={['gb-aurora', useFluted ? 'is-fluted' : 'is-flat', paused ? 'is-paused' : ''].filter(Boolean).join(' ')}
      style={style}
      data-testid="aurora"
      data-tone={tone}
      data-effect={useFluted ? 'fluted' : 'flat'}
      data-paused={paused ? 'true' : 'false'}
      aria-hidden="true"
    >
      {(Object.keys(AURORA_PALETTES) as AuroraTone[]).map((name) => (
        <div key={name} className={['gb-aurora-layer', `is-${name}`, name === tone ? 'is-on' : ''].filter(Boolean).join(' ')}>
          <div className="gb-aurora-flow" />
          <div className="gb-aurora-flow is-counter" />
        </div>
      ))}
      <div className="gb-aurora-glass" />
      {useFluted && (
        <svg className="gb-aurora-defs" colorInterpolationFilters="sRGB" focusable="false">
          <filter id={FLUTED_FILTER_ID} primitiveUnits="objectBoundingBox">
            <feImage x="0" y="0" result="image_0" crossOrigin="anonymous" href={FILTER_IMAGE} preserveAspectRatio="none meet" width=".03" height="1" />
            <feTile in="image_0" result="tile_0" />
            <feGaussianBlur stdDeviation=".0001" edgeMode="none" in="tile_0" result="bar_smoothness" x="0" y="0" />
            <feDisplacementMap scale=".08" xChannelSelector="R" yChannelSelector="G" in="SourceGraphic" in2="bar_smoothness" result="displacement_0" />
          </filter>
        </svg>
      )}
    </div>
  )
}

export type { AuroraTone }
