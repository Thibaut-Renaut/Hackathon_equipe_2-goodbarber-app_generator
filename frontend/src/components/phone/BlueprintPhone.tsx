import { QuestionIcon, TextAaIcon } from '@phosphor-icons/react'
import { createElement, useCallback, useMemo, useState } from 'react'
import { endpoints } from '../../api/endpoints'
import { useDataSource } from '../../data/DataSourceContext'
import { useRunContext } from '../../data/runContext'
import { findFontAsset, resolveBlueprint, type InventoryAsset, type ResolvedNavItem, type ResolvedSection } from '../../features/blueprint/resolve'
import { resolveTheme, type ThemeFontInfo } from '../../features/blueprint/theme'
import type { AppBlueprint, AssetInventory, BrandDesign, ContentPackage, SourceRegistry } from '../../types/generated'
import { Button } from '../ui/Button'
import { cn } from '../ui/cn'
import { ContrastIndicator } from './ContrastIndicator'
import { HomeScreen } from './home/HomeScreen'
import { NAVIGATION_COMPONENTS } from './navigation'
import { navIcon } from './navigation/icons'
import { PhoneDisplayContext, type PhoneDisplay, type PhoneScreen } from './phoneContext'
import { PhoneFrame } from './PhoneFrame'
import { PhoneProblems } from './PhoneProblems'
import { PhoneThemeScope } from './PhoneThemeScope'
import { SectionRationale } from './SectionRationale'
import { SectionScreen } from './sections/SectionScreen'
import { useScopedFont } from './useScopedFont'

export interface BlueprintPhoneProps {
  blueprint: AppBlueprint
  /** null : non disponible (les références de contenu restent visibles comme manquantes). */
  contentPackage: ContentPackage | null
  assetInventory: AssetInventory | null
  /** Charte : police de secours de chaque police du thème (`mobile_theme.fonts.*.fallback`). */
  brandDesign?: BrandDesign | null
  /** Registre des sources : nom de la source open data d'une rubrique. */
  sourceRegistry?: SourceRegistry | null
  /**
   * studio (défaut) : cadre du Studio, interrupteur des origines, « Pourquoi cette rubrique ? », polices, contrastes, écarts.
   * bare (parcours client, P10D) : l'écran seul, qui remplit le cadre fourni par la page ; origines masquées, aucune note technique.
   */
  variant?: 'studio' | 'bare'
  /** Adresse d'une image (P10G, /generate) ; par défaut : route d'assets en mode API, sinon aucune image. */
  imageSrc?: (asset: InventoryAsset) => string | null
}

/**
 * Aperçu mobile du blueprint (maquette d'intention, ADR-022) : cadre, thème limité au cadre, navigation
 * interactive selon `navigation.pattern`, accueil, rubriques avec contenus et origines.
 * Au-dessus : interrupteur des origines et « Pourquoi cette rubrique ? » ; en dessous : contrastes et écarts.
 * Chargé à la demande (React.lazy) par AppColumn.
 */
export default function BlueprintPhone({ blueprint, contentPackage, assetInventory, brandDesign, sourceRegistry, variant = 'studio', imageSrc: imageSrcOverride }: BlueprintPhoneProps) {
  const { source } = useDataSource()
  const { projectId } = useRunContext()
  const [screen, setScreen] = useState<PhoneScreen>({ kind: 'home' })
  const [showOrigins, setShowOrigins] = useState(variant === 'studio')
  const [rationaleFor, setRationaleFor] = useState<ResolvedSection | null>(null)

  const app = useMemo(
    () => resolveBlueprint({ blueprint, contentPackage, assetInventory, sourceRegistry }),
    [blueprint, contentPackage, assetInventory, sourceRegistry],
  )
  const theme = useMemo(() => resolveTheme(blueprint.theme, brandDesign), [blueprint.theme, brandDesign])
  const problems = useMemo(() => [...app.problems, ...theme.problems], [app.problems, theme.problems])

  // essai A3 : police servie par le backend, sinon pile de secours (A1)
  const headingFont = useScopedFont(useMemo(() => findFontAsset(theme.fonts.heading.family, assetInventory), [theme.fonts.heading.family, assetInventory]))
  const bodyFont = useScopedFont(useMemo(() => findFontAsset(theme.fonts.body.family, assetInventory), [theme.fonts.body.family, assetInventory]))

  const defaultImageSrc = useCallback(
    (asset: InventoryAsset) => (source === 'api' && projectId ? endpoints.asset(projectId, asset.asset_id) : null),
    [source, projectId],
  )
  const imageSrc = imageSrcOverride ?? defaultImageSrc
  const display = useMemo<PhoneDisplay>(
    () => ({ showOrigins, imageSrc, navigate: setScreen, locale: app.identity.language || 'fr', audience: variant === 'bare' ? 'client' : 'studio' }),
    [showOrigins, imageSrc, app.identity.language, variant],
  )

  const homeId = app.home.homeSection?.section.section_id ?? null
  const select = (item: ResolvedNavItem) => setScreen(item.sectionId === homeId ? { kind: 'home' } : { kind: 'section', sectionId: item.sectionId })
  const Navigation = NAVIGATION_COMPONENTS[app.navigation.pattern]

  const currentSection = screen.kind === 'home' ? app.home.homeSection : screen.kind === 'section' ? (app.sectionsById.get(screen.sectionId) ?? null) : null

  let content
  if (screen.kind === 'home') {
    content = <HomeScreen app={app} gridItems={app.navigation.pattern === 'grid_home' ? app.navigation.items : undefined} onOpenItem={select} />
  } else if (screen.kind === 'section') {
    content = currentSection ? (
      <SectionScreen section={currentSection} />
    ) : (
      <p className="px-4 py-6 text-sm">
        rubrique manquante : <span className="font-mono">{screen.sectionId}</span>
      </p>
    )
  }

  const screenContent = (
    <PhoneThemeScope theme={theme} loadedFonts={{ heading: headingFont, body: bodyFont }}>
      <Navigation app={app} screen={screen} items={app.navigation.items} onSelect={select} onHome={() => setScreen({ kind: 'home' })}>
        <div key={screen.kind === 'section' ? screen.sectionId : screen.kind}>{content}</div>
      </Navigation>
    </PhoneThemeScope>
  )

  if (variant === 'bare') {
    return (
      <PhoneDisplayContext value={display}>
        <div role="region" aria-label={`Aperçu de votre app «\u00A0${app.identity.name}\u00A0»`} className="flex h-full w-full flex-col overflow-hidden">
          {screenContent}
        </div>
      </PhoneDisplayContext>
    )
  }

  return (
    <PhoneDisplayContext value={display}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={showOrigins}
            onClick={() => setShowOrigins((value) => !value)}
            className="inline-flex items-center gap-2 text-sm text-ink"
          >
            <span aria-hidden="true" className={cn('relative h-5 w-9 rounded-full border transition-colors', showOrigins ? 'border-accent-strong bg-accent' : 'border-line-strong bg-sunken')}>
              <span className={cn('absolute top-0.5 size-3.5 rounded-full bg-surface shadow transition-all', showOrigins ? 'left-[1.1rem]' : 'left-0.5')} />
            </span>
            Afficher les origines
          </button>
          <Button
            size="sm"
            variant="secondary"
            icon={<QuestionIcon size={16} weight="bold" />}
            disabled={!currentSection}
            onClick={() => currentSection && setRationaleFor(currentSection)}
          >
            Pourquoi cette rubrique ?
          </Button>
        </div>

        <PhoneFrame label={`Aperçu conçu de l’app « ${app.identity.name} »`}>{screenContent}</PhoneFrame>

        <FontNote heading={theme.fonts.heading} body={theme.fonts.body} headingLoaded={headingFont !== null} bodyLoaded={bodyFont !== null} />
        <ContrastIndicator checks={theme.contrast} />
        <PhoneProblems problems={problems} />
      </div>
      {rationaleFor && <SectionRationale section={rationaleFor} onClose={() => setRationaleFor(null)} />}
    </PhoneDisplayContext>
  )
}

/**
 * Icône d'une entrée de navigation, comme dans les barres du téléphone (`navIcon`). Exportée pour le téléphone
 * assemblé de /generate (P10F), qui la charge avec ce module : le registre d'icônes reste dans ce chunk.
 */
export function NavItemIcon({ keyword, active }: { keyword: string | null; active: boolean }) {
  return createElement(navIcon(keyword), { 'aria-hidden': true, size: 20, weight: active ? 'fill' : 'regular' })
}

/** Nom des polices prévues et police réellement utilisée (secours ou fichier servi par le backend). */
function FontNote({ heading, body, headingLoaded, bodyLoaded }: { heading: ThemeFontInfo; body: ThemeFontInfo; headingLoaded: boolean; bodyLoaded: boolean }) {
  const describe = (font: ThemeFontInfo, loaded: boolean) =>
    loaded ? 'chargée depuis le projet' : `non chargée, secours ${font.fallback}${font.fallbackSource === 'brand_design' ? ' (charte)' : ''}`
  return (
    <p data-testid="font-note" className="flex items-start gap-1.5 text-2xs text-ink-muted">
      <TextAaIcon aria-hidden="true" size={14} className="mt-px shrink-0" />
      <span>
        Polices prévues : titres <span className="font-medium text-ink">{heading.family}</span> ({describe(heading, headingLoaded)}), texte{' '}
        <span className="font-medium text-ink">{body.family}</span> ({describe(body, bodyLoaded)}).
      </span>
    </p>
  )
}
