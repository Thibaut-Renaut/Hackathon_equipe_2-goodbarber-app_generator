import { DatabaseIcon, SparkleIcon } from '@phosphor-icons/react'
import type { ResolvedSection } from '../../../features/blueprint/resolve'
import { usePhoneDisplay } from '../phoneContext'
import { PhoneImage } from '../PhoneImage'
import { UrlText } from './items'
import { SECTION_LAYOUTS } from './registry'

/** Mention visible des rubriques qui contiennent du contenu généré. */
export function GeneratedNotice() {
  const { audience } = usePhoneDisplay()
  // client (P10D) : pas de marque d'origine dans le téléphone
  if (audience === 'client') return null
  return (
    <p
      data-testid="generated-notice"
      className="flex items-center gap-1.5 rounded-(--bp-radius) border border-dashed border-origin-generated/60 bg-origin-generated-soft px-2.5 py-1.5 text-[11px] font-semibold text-origin-generated"
    >
      <SparkleIcon aria-hidden="true" size={14} weight="bold" />
      Contient du contenu généré à valider
    </p>
  )
}

/** Mention de la source open data (obligatoire pour une rubrique alimentée par l'open data). */
function OpenDataNotice({ section }: { section: ResolvedSection }) {
  const source = section.openDataSource
  if (!source) return null
  return (
    <div data-testid="open-data-source" className="flex flex-col gap-1 rounded-(--bp-radius) bg-(--bp-surface) p-3 text-xs shadow-sm">
      <p className="flex items-center gap-1.5 font-semibold">
        <DatabaseIcon aria-hidden="true" size={14} />
        Données ouvertes
      </p>
      <p>
        Source : {source.displayName ?? <span className="font-mono">{source.sourceId}</span>}
        {source.domain && <span className="opacity-75"> ({source.domain})</span>}
      </p>
      {source.url && <UrlText url={source.url} />}
    </div>
  )
}

/** Écran d'une rubrique : en-tête, mentions, images, puis rendu choisi par le registre. */
export function SectionScreen({ section }: { section: ResolvedSection }) {
  const Layout = SECTION_LAYOUTS[section.layout]
  const noContent = section.contents.length === 0
  return (
    <div data-section={section.section.section_id} data-layout={section.layout} className="flex flex-col gap-3 px-4 py-4">
      <h2 className="font-(family-name:--bp-font-heading) text-xl leading-tight font-semibold">{section.section.title}</h2>
      {section.containsGenerated && <GeneratedNotice />}
      {section.images.map((asset) => (
        <PhoneImage key={asset.ref} asset={asset} />
      ))}
      <OpenDataNotice section={section} />
      {noContent ? (
        <p className="rounded-(--bp-radius) border border-dashed border-current/30 px-3 py-4 text-center text-xs opacity-75">
          {section.openDataSource
            ? 'Les enregistrements open data ne sont pas inclus dans le blueprint : ils seront chargés depuis la source.'
            : 'Aucun contenu référencé par cette rubrique.'}
        </p>
      ) : (
        <Layout section={section} />
      )}
    </div>
  )
}
