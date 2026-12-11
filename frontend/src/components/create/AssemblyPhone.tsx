import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { lazy, Suspense, useState, type CSSProperties } from 'react'
import type { AssemblyData, AssemblyImage, Reveal } from '../../features/create/assembly'
import type { Box, ImageFate } from '../../features/create/imageFlights'
import type { InventoryAsset } from '../../features/blueprint/resolve'
import { LAYOUT_IDS } from '../../features/create/stage'
import { themeCssVars, type LoadedFonts } from '../../features/blueprint/theme'
import type { AppBlueprint } from '../../types/generated'
import { DesignedPreview } from '../phone/DesignedPreview'
import { DeviceIphone, IphoneStatusBar } from './DeviceIphone'


/** Icône d'onglet du BlueprintPhone, chargée avec son module (déjà préchargé par la scène quand le blueprint arrive). */
const AssemblyTabIcon = lazy(() => import('../phone/BlueprintPhone').then((module) => ({ default: module.NavItemIcon })))

/** Onglets montrés dans la barre du bas assemblée (comme la barre du BlueprintPhone, sans « Plus »). */
const MAX_TABS = 5

export interface AssemblyPhoneProps {
  data: AssemblyData
  reveal: Reveal
  /** Adresse du logo servi par le backend (mode API), sinon null : le nom reste en texte. */
  logoSrc: string | null
  /** Polices chargées pour le thème (essai A3), comme le BlueprintPhone. */
  loadedFonts: LoadedFonts
  blueprint: AppBlueprint | null
  blueprintRef: string | null
  latestArtifacts: Record<string, string>
  /** Écran de fin : léger zoom et ombre. */
  highlighted: boolean
  /** Adresse des images pour le BlueprintPhone du relais (les mêmes que l'assemblage : relais invisible). */
  imageSrc: (asset: InventoryAsset) => string | null
  /** Images posées (P10G) : à la position exacte qu'elles ont dans le BlueprintPhone. */
  imageFates: Record<string, ImageFate>
  unavailable?: boolean
}

/**
 * Le téléphone de la génération (P10F) : écran assemblé pas à pas avec les vraies données (charte, police, logo,
 * phrase d'accueil, rubriques), puis remplacé en fondu enchaîné (≈ 400 ms) par le BlueprintPhone complet,
 * dans le même cadre, avec le même thème, le même header et la même police (aucun saut de taille ni de position).
 */
export function AssemblyPhone(props: AssemblyPhoneProps) {
  const { data, reveal, logoSrc, loadedFonts, blueprint, blueprintRef, latestArtifacts, highlighted, imageSrc, imageFates } = props
  const reduce = useReducedMotion() ?? false
  const theme = reveal.palette === 'applied' ? data.theme : null
  const fontApplied = reveal.font === 'applied'

  // variables du thème limitées au téléphone ; police du thème seulement une fois « appliquée »
  // (sans variable de police, la police de la page s'applique : var() non définie = valeur héritée)
  let style: CSSProperties | undefined
  if (theme) {
    const vars = themeCssVars(theme, loadedFonts)
    if (!fontApplied) {
      delete vars['--bp-font-heading']
      delete vars['--bp-font-body']
    }
    style = vars as CSSProperties
  }
  const navbarBg = theme?.roles.navbarBg ?? '#ffffff'
  const navbarText = theme?.roles.navbarText ?? 'var(--gb-ink)'
  const pattern = blueprint?.navigation.pattern ?? 'tab_bar'
  const tabs = pattern === 'tab_bar' || pattern === 'tab_bar_with_more' || pattern === 'unknown'
  const placed = data.sections.slice(0, reveal.sections)
  const placedImages = data.images.flatMap((image) => {
    const fate = imageFates[image.key]
    return fate?.kind === 'placed' ? [{ image, fate }] : []
  })

  return (
    <m.div
      className={['gb-scene-device', highlighted ? 'is-highlighted' : ''].filter(Boolean).join(' ')}
      animate={{ scale: highlighted && !reduce ? 1.03 : 1 }}
      transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      data-testid="scene-phone"
      data-handoff={reveal.handoff ? 'done' : 'pending'}
    >
      <DeviceIphone>
        {props.unavailable ? <div className="gb-phone-unavailable">No app blueprint available</div> :
        <div className="gb-asm" style={style}>
          <IphoneStatusBar background={navbarBg} color={navbarText} right={<SyncIndicator count={data.syncCount} />} />
          <div className="gb-asm-app">
            <div className="gb-asm-layer" aria-hidden={reveal.handoff ? true : undefined} inert={reveal.handoff || undefined} data-testid="assembly-screen">
              {theme && <m.div layoutId={LAYOUT_IDS.swatch('background')} className="gb-asm-bg" style={{ background: theme.roles.background, borderRadius: 0 }} />}
              <header className="gb-asm-header" style={{ background: navbarBg, color: navbarText }}>
                <AnimatePresence initial={false}>
                  {reveal.logo && logoSrc && data.logo && <AssemblyLogo key="logo" src={logoSrc} alt={data.logo.alt} />}
                </AnimatePresence>
                <AnimatePresence initial={false} mode="popLayout">
                  {data.appName ? (
                    <m.p
                      key={data.appName}
                      className="gb-asm-name"
                      data-testid="assembly-name"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.3 }}
                    >
                      {data.appName}
                    </m.p>
                  ) : (
                    <span key="skel" className="gb-asm-skel gb-asm-skel-name" />
                  )}
                </AnimatePresence>
              </header>

              <div className="gb-asm-main">
                <div className="gb-asm-skel gb-asm-hero" />
                <div className="gb-asm-home">
                  {reveal.headline === 'docked' && data.headline ? (
                    <m.h2 layoutId={LAYOUT_IDS.headline} className="gb-asm-headline" data-testid="assembly-headline" transition={{ type: 'spring', bounce: 0.15, duration: 0.8 }}>
                      {data.headline.quoted ? `“${data.headline.text}”` : data.headline.text}
                    </m.h2>
                  ) : (
                    <>
                      <span className="gb-asm-skel gb-asm-skel-line" />
                      <span className="gb-asm-skel gb-asm-skel-line is-short" />
                    </>
                  )}
                  {theme ? (
                    <m.span layoutId={LAYOUT_IDS.swatch('primary')} className="gb-asm-cta" style={{ background: theme.roles.primary, borderRadius: theme.radius.control }} />
                  ) : (
                    <span className="gb-asm-skel gb-asm-cta" />
                  )}
                </div>
                {!tabs && placed.length > 0 ? (
                  <ul className="gb-asm-cards" aria-label="Your sections" data-testid="assembly-sections">
                    {placed.map((section) => (
                      <SectionCard key={section.key} label={section.label} />
                    ))}
                  </ul>
                ) : (
                  <div className="gb-asm-cards" aria-hidden="true">
                    <span className="gb-asm-skel gb-asm-card" />
                    <span className="gb-asm-skel gb-asm-card" />
                  </div>
                )}
              </div>

              {/* images posées : mêmes position, taille et arrondi que dans le BlueprintPhone (relais invisible) */}
              {placedImages.length > 0 && (
                <div className="gb-asm-placed" data-testid="placed-images">
                  {placedImages.map(({ image, fate }) => (
                    <AssemblyImageView key={image.key} image={image} place={fate.place} radius={fate.radius} reduce={reduce} />
                  ))}
                </div>
              )}

              {tabs && (
                <ul className="gb-asm-tabs" aria-label="Your sections" data-testid="assembly-sections" style={{ background: navbarBg, color: navbarText }}>
                  {placed.slice(0, MAX_TABS).map((section, index) => {
                    return (
                      <m.li
                        key={section.key}
                        className={['gb-asm-tab', index === 0 ? 'is-active' : ''].filter(Boolean).join(' ')}
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ type: 'spring', stiffness: 220, damping: 22 }}
                      >
                        <Suspense fallback={<span className="gb-asm-tab-icon" />}>
                          <AssemblyTabIcon keyword={section.iconKeyword} active={index === 0} />
                        </Suspense>
                        <span>{section.label}</span>
                      </m.li>
                    )
                  })}
                </ul>
              )}
            </div>

            {/* BlueprintPhone complet, chargé en avance sous l'écran assemblé, révélé au relais */}
            {blueprint && blueprintRef && (
              <m.div
                className="gb-asm-layer is-real"
                initial={false}
                animate={{ opacity: reveal.handoff ? 1 : 0 }}
                transition={{ duration: reduce ? 0 : 0.4, ease: 'easeInOut' }}
                aria-hidden={reveal.handoff ? undefined : true}
                inert={!reveal.handoff || undefined}
                data-testid="real-phone"
              >
                <DesignedPreview variant="bare" blueprint={blueprint} blueprintRef={blueprintRef} latestArtifacts={latestArtifacts} fallback={<span />} imageSrc={imageSrc} />
              </m.div>
            )}
          </div>
          <div className="gb-asm-home-indicator" style={{ background: tabs ? navbarBg : (theme?.roles.background ?? '#ffffff') }} aria-hidden="true">
            <span />
          </div>
        </div>}
      </DeviceIphone>
    </m.div>
  )
}

function AssemblyLogo({ src, alt }: { src: string; alt: string | null }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <m.img
      src={src}
      alt={alt ?? ''}
      className="gb-asm-logo"
      data-testid="assembly-logo"
      onError={() => setFailed(true)}
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 200, damping: 18 }}
    />
  )
}

/** Image posée dans l'écran assemblé, là où le BlueprintPhone l'affiche ; arrive de son vol (aucun fondu), ou en fondu (mouvement réduit). */
function AssemblyImageView({ image, place, radius, reduce }: { image: AssemblyImage; place: Box; radius: string; reduce: boolean }) {
  return (
    <m.img
      src={image.src}
      alt={image.alt ?? ''}
      className="gb-asm-img"
      style={{ left: place.left, top: place.top, width: place.width, height: place.height, borderRadius: radius }}
      data-testid="assembly-image"
      data-slot={image.slot}
      data-asset={image.assetId}
      initial={reduce ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    />
  )
}

function SectionCard({ label }: { label: string }) {
  return (
    <m.li className="gb-asm-card is-placed" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 22 }}>
      {label}
    </m.li>
  )
}

/** Indicateur discret des opérations GoodBarber réelles (barre d'état ; le détail est dans la ligne secondaire). */
function SyncIndicator({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span className="gb-asm-sync" data-testid="sync-indicator" data-count={count}>
      <span className="gb-asm-sync-dot" />
      {count}
    </span>
  )
}
