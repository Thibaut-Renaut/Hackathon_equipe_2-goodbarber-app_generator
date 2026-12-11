import type { ReactNode } from 'react'
import type { ResolvedSection } from '../../features/blueprint/resolve'
import { LAYOUT_LABELS, SECTION_SPECS } from '../../features/blueprint/sectionSpecs'
import { EvidenceLink } from '../studio/EvidenceLink'
import { Badge } from '../ui/Badge'
import { Drawer } from '../ui/Drawer'

const DATA_SOURCE_LABELS: Record<ResolvedSection['section']['data_source']['kind'], string> = {
  static_content: 'contenu statique',
  content_items: 'contenus du content-package',
  open_data: 'open data',
  external_url: 'URL externe',
  rss_feed: 'flux RSS',
  form: 'formulaire',
  none: 'aucune',
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-line py-3 last:border-b-0">
      <dt className="text-2xs font-medium tracking-wide text-ink-faint uppercase">{label}</dt>
      <dd className="text-sm text-ink">{children}</dd>
    </div>
  )
}

/** « Pourquoi cette rubrique ? » : but, justification, source des données, preuves, alternatives. */
export function SectionRationale({ section, onClose }: { section: ResolvedSection; onClose: () => void }) {
  const { section: data } = section
  const facts = data.fact_refs ?? []
  const fallbacks = data.fallback_section_types ?? []
  return (
    <Drawer
      open
      onClose={onClose}
      title={<>Pourquoi « {data.title} » ?</>}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono">{data.section_id}</span>
          <Badge>{SECTION_SPECS[data.section_type]?.label ?? data.section_type}</Badge>
          <Badge>mise en page : {LAYOUT_LABELS[section.layout]}</Badge>
          <Badge>priorité {data.priority}</Badge>
        </span>
      }
    >
      <dl>
        <Row label="But">{data.purpose}</Row>
        <Row label="Justification">{data.rationale}</Row>
        <Row label="Source des données">
          <span className="flex flex-col gap-1">
            <span>{DATA_SOURCE_LABELS[data.data_source.kind]}</span>
            {data.data_source.url && <span className="font-mono text-2xs break-all text-ink-muted">{data.data_source.url}</span>}
            {section.openDataSource && (
              <span className="text-ink-muted">
                Source open data : {section.openDataSource.displayName ?? section.openDataSource.sourceId}{' '}
                <span className="font-mono text-2xs">({section.openDataSource.sourceId})</span>
              </span>
            )}
          </span>
        </Row>
        <Row label="Preuves">
          {facts.length > 0 ? (
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {facts.map((factId) => (
                <li key={factId}>
                  <EvidenceLink factId={factId} />
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-ink-muted">Aucun fait cité par cette rubrique.</span>
          )}
        </Row>
        <Row label="Alternatives si le type n’est pas disponible">
          {fallbacks.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {fallbacks.map((type) => (
                <li key={type}>
                  <Badge>{SECTION_SPECS[type]?.label ?? type}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-ink-muted">Aucune alternative prévue.</span>
          )}
        </Row>
        {section.fallback && (
          <Row label="Aperçu">Ce type de rubrique n’a pas de rendu dédié : il est affiché comme une page de détail.</Row>
        )}
      </dl>
    </Drawer>
  )
}
