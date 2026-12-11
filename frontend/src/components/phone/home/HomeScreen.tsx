import { ArrowSquareOutIcon, CaretRightIcon } from '@phosphor-icons/react'
import type { ResolvedApp, ResolvedNavItem } from '../../../features/blueprint/resolve'
import { navIcon } from '../navigation/icons'
import { OriginMark } from '../OriginMark'
import { PhoneImage } from '../PhoneImage'
import { usePhoneDisplay } from '../phoneContext'
import { ContentBlock, UrlText } from '../sections/items'
import { GeneratedNotice } from '../sections/SectionScreen'

export interface HomeScreenProps {
  app: ResolvedApp
  /** Motif `grid_home` : l'accueil présente toutes les entrées de navigation en grille. */
  gridItems?: ResolvedNavItem[]
  onOpenItem?: (item: ResolvedNavItem) => void
}

/** Accueil : image d'en-tête, titre (avec son origine), sous-titre, bouton d'action, rubriques mises en avant. */
export function HomeScreen({ app, gridItems, onOpenItem }: HomeScreenProps) {
  const { navigate, audience } = usePhoneDisplay()
  const { home } = app
  const homeSection = home.homeSection
  const cta = home.cta
  return (
    <div data-screen="home" className="flex flex-col gap-4 pb-4">
      {home.hero && <PhoneImage asset={home.hero} aspect="aspect-[4/3]" className="rounded-none" />}
      <div className="flex flex-col gap-2 px-4">
        <h2 className="flex items-start gap-2 font-(family-name:--bp-font-heading) text-2xl leading-tight font-semibold">
          <span>{home.headline}</span>
          <OriginMark origin={home.headlineOrigin} className="mt-1" />
        </h2>
        {home.subheadline && <p className="text-sm opacity-85">{home.subheadline}</p>}
        {cta && (
          <div className="flex flex-col items-start gap-1">
            {cta.kind === 'section' ? (
              <button
                type="button"
                disabled={!cta.exists}
                onClick={() => navigate({ kind: 'section', sectionId: cta.sectionId })}
                className="rounded-(--bp-radius-control) bg-(--bp-primary) px-4 py-2 text-sm font-semibold text-(--bp-on-primary) disabled:opacity-50"
              >
                {cta.label}
              </button>
            ) : (
              <>
                {/* une URL ne quitte jamais le Studio : bouton inerte, adresse affichée comme lien */}
                <span
                  data-testid="cta-url"
                  className="inline-flex items-center gap-1.5 rounded-(--bp-radius-control) bg-(--bp-primary) px-4 py-2 text-sm font-semibold text-(--bp-on-primary)"
                >
                  {cta.label}
                  <ArrowSquareOutIcon aria-hidden="true" size={14} />
                </span>
                <UrlText url={cta.url} />
              </>
            )}
          </div>
        )}
      </div>

      {homeSection && (homeSection.contents.length > 0 || homeSection.containsGenerated) && (
        <div className="flex flex-col gap-3 px-4">
          {homeSection.containsGenerated && <GeneratedNotice />}
          {homeSection.contents.map((content) => (
            <ContentBlock key={content.ref} content={content} renderer={homeSection.spec.item} variant="full" excludeAssetRef={home.hero?.ref} />
          ))}
        </div>
      )}

      {gridItems && gridItems.length > 0 && (
        <nav aria-label="Rubriques" className="grid grid-cols-3 gap-2 px-4">
          {gridItems.map((item) => {
            const Icon = navIcon(item.iconKeyword)
            return (
              <button
                key={`${item.order}-${item.sectionId}`}
                type="button"
                disabled={!item.exists}
                onClick={() => onOpenItem?.(item)}
                className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-(--bp-radius) bg-(--bp-surface) p-2 text-center text-xs font-medium shadow-sm disabled:opacity-50"
              >
                <Icon aria-hidden="true" size={24} className="text-(--bp-primary)" />
                {item.label}
              </button>
            )
          })}
        </nav>
      )}

      {home.highlights.length > 0 && (
        <section aria-label="À la une" className="flex flex-col gap-2 px-4">
          {home.highlights.map(({ sectionId, section }) =>
            section ? (
              <button
                key={sectionId}
                type="button"
                onClick={() => navigate({ kind: 'section', sectionId })}
                className="flex items-center justify-between gap-2 rounded-(--bp-radius) bg-(--bp-surface) px-3 py-3 text-left shadow-sm"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-(family-name:--bp-font-heading) text-base font-semibold">{section.section.title}</span>
                  {section.contents[0]?.status === 'found' && (
                    <span className="truncate text-xs opacity-75">{section.contents[0].item.title}</span>
                  )}
                </span>
                <CaretRightIcon aria-hidden="true" size={16} className="shrink-0 text-(--bp-primary)" />
              </button>
            ) : audience === 'client' ? null : (
              <p key={sectionId} className="rounded-(--bp-radius) border border-dashed border-current/40 px-3 py-2 text-xs">
                rubrique manquante : <span className="font-mono">{sectionId}</span>
              </p>
            ),
          )}
        </section>
      )}
    </div>
  )
}
