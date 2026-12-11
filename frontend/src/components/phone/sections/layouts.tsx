import { BrowserIcon, ClipboardTextIcon, MapPinIcon } from '@phosphor-icons/react'
import type { ResolvedContent, ResolvedSection } from '../../../features/blueprint/resolve'
import { ContentBlock, UrlText } from './items'

export interface LayoutProps {
  section: ResolvedSection
}

const renderer = (section: ResolvedSection) => section.spec.item

export function List({ section }: LayoutProps) {
  return (
    <div className="flex flex-col">
      {section.contents.map((content) => (
        <ContentBlock key={content.ref} content={content} renderer={renderer(section)} variant="row" />
      ))}
    </div>
  )
}

export function Cards({ section }: LayoutProps) {
  return (
    <div className="flex flex-col gap-3">
      {section.contents.map((content) => (
        <ContentBlock key={content.ref} content={content} renderer={renderer(section)} variant="card" />
      ))}
    </div>
  )
}

export function Grid({ section }: LayoutProps) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {section.contents.map((content) => (
        <ContentBlock key={content.ref} content={content} renderer={renderer(section)} variant="tile" />
      ))}
    </div>
  )
}

export function Carousel({ section }: LayoutProps) {
  return (
    <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2" tabIndex={0} aria-label={`${section.section.title} (défilement horizontal)`}>
      {section.contents.map((content) => (
        <div key={content.ref} className="w-[80%] shrink-0 snap-start">
          <ContentBlock content={content} renderer={renderer(section)} variant="card" />
        </div>
      ))}
    </div>
  )
}

/** Liste de lieux avec adresse, sans carte interactive (ni dépendance de cartographie). */
export function Places({ section }: LayoutProps) {
  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-1.5 text-[11px] opacity-70">
        <MapPinIcon aria-hidden="true" size={12} />
        Lieux (aperçu sans carte)
      </p>
      <List section={section} />
    </div>
  )
}

function eventTime(content: ResolvedContent): number {
  if (content.status !== 'found' || !content.item.event) return Number.POSITIVE_INFINITY
  const time = new Date(content.item.event.start).getTime()
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time
}

/** Liste chronologique (date de début) ; les contenus sans date viennent à la fin. */
export function Calendar({ section }: LayoutProps) {
  const sorted = [...section.contents].sort((a, b) => eventTime(a) - eventTime(b))
  return (
    <div className="flex flex-col">
      {sorted.map((content) => (
        <ContentBlock key={content.ref} content={content} renderer={renderer(section)} variant="row" />
      ))}
    </div>
  )
}

export function DetailPage({ section }: LayoutProps) {
  return (
    <div className="flex flex-col gap-5">
      {section.contents.map((content) => (
        <ContentBlock key={content.ref} content={content} renderer={renderer(section)} variant="full" />
      ))}
    </div>
  )
}

/** Aperçu non fonctionnel : le blueprint ne décrit pas les champs, aucun n'est inventé. */
export function Form({ section }: LayoutProps) {
  const url = section.section.data_source.url
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-(--bp-radius) border border-dashed border-current/40 p-3 text-xs">
        <p className="flex items-center gap-1.5 font-semibold">
          <ClipboardTextIcon aria-hidden="true" size={16} />
          Formulaire (aperçu non fonctionnel)
        </p>
        <p className="opacity-80">Les champs du formulaire ne sont pas décrits dans le blueprint.</p>
        {url && (
          <p>
            Formulaire : <UrlText url={url} />
          </p>
        )}
      </div>
      <DetailPage section={section} />
    </div>
  )
}

/** Cadre avec l'URL, sans iframe externe. */
export function Webview({ section }: LayoutProps) {
  const url = section.section.data_source.url
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-(--bp-radius) border border-current/25 p-3 text-xs">
        <p className="flex items-center gap-1.5 font-semibold">
          <BrowserIcon aria-hidden="true" size={16} />
          Page web intégrée à l’app
        </p>
        {url ? <UrlText url={url} /> : <p className="opacity-80">URL non fournie par le blueprint.</p>}
        <p className="opacity-70">Aperçu sans chargement de la page.</p>
      </div>
      <DetailPage section={section} />
    </div>
  )
}
