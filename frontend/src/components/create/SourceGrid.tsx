import { useState } from 'react'
import type { SourceRegistry } from '../../types/generated'
import { sourceTypeLabel } from '../../features/create/assembly'
import { COPY } from '../../features/create/copy'

/** Carrés affichés au plus ; au-delà, un dernier carré « +N ». */
export const MAX_SOURCE_TILES = 12

type Source = SourceRegistry['sources'][number]

/** Adresse http(s) de la source, ou null (contenu web non fiable : aucun autre protocole). */
function safeUrl(raw: string | undefined): URL | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null
  } catch {
    return null
  }
}

const typeLabel = (type: Source['source_type'] | undefined) => sourceTypeLabel(type)?.toLowerCase() ?? null

/**
 * Sources retenues du run (P10H+) : un carré par source non rejetée, avec le favicon du site source lui-même
 * (jamais un service tiers, qui recevrait la liste des sources). Si l'icône ne charge pas : initiale du domaine.
 */
export function SourceGrid({ registry }: { registry: Pick<SourceRegistry, 'sources'> | null | undefined }) {
  const sources = (registry?.sources ?? []).filter(source => source.status !== 'rejected')
  if (sources.length === 0) return null
  const shown = sources.length > MAX_SOURCE_TILES ? sources.slice(0, MAX_SOURCE_TILES - 1) : sources
  const more = sources.length - shown.length
  return (
    <section className="gb-source-grid" aria-labelledby="gb-source-grid-title" data-testid="source-grid">
      <h2 id="gb-source-grid-title">{COPY.final.sourcesTitle}</h2>
      <ul>
        {shown.map(source => <SourceTile key={source.source_id} source={source} />)}
        {more > 0 && (
          <li className="gb-source-tile is-more" data-testid="source-more" title={COPY.final.moreSources(more)}>
            <span aria-hidden="true">+{more}</span>
            <span className="gb-sr-only">{COPY.final.moreSources(more)}</span>
          </li>
        )}
      </ul>
    </section>
  )
}

function SourceTile({ source }: { source: Source }) {
  const [failed, setFailed] = useState(false)
  const url = safeUrl(source.url)
  const kind = typeLabel(source.source_type)
  const label = kind ? `${source.domain} · ${kind}` : source.domain
  const initial = source.domain.replace(/^www\./, '').charAt(0).toUpperCase() || '?'
  const icon = url && !failed
    ? <img src={`${url.origin}/favicon.ico`} alt="" width={20} height={20} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : <span className="gb-source-initial" aria-hidden="true">{initial}</span>
  return (
    <li data-testid="source-tile" data-domain={source.domain}>
      {url ? (
        <a className="gb-source-tile" href={url.href} target="_blank" rel="noopener noreferrer" title={label} aria-label={COPY.final.sourceLink(label)}>
          {icon}
        </a>
      ) : (
        <span className="gb-source-tile" title={label} role="img" aria-label={label}>{icon}</span>
      )}
    </li>
  )
}
