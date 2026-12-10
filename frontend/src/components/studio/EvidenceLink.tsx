import { FileTextIcon, QuotesIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { useArtifactRef, useFact } from '../../api/hooks'
import { formatClock } from '../../features/run/format'
import type { KnowledgeFact } from '../../types/generated'
import { ResourceView } from '../ResourceView'
import { Drawer } from '../ui/Drawer'

export type EvidenceLinkProps = { label?: string } & ({ artifactRef: string; factId?: never } | { factId: string; artifactRef?: never })

/**
 * Lien vers une preuve : un artefact versionné (`business_dna:v1`, panneau avec le JSON lisible) ou un fait
 * (`fact_*` : valeur, citations, URL, date). Les pages dédiées (DNA, Charte…) remplaceront le JSON brut.
 */
export function EvidenceLink(props: EvidenceLinkProps) {
  const [open, setOpen] = useState(false)
  const target = props.factId ?? props.artifactRef
  const Icon = props.factId ? QuotesIcon : FileTextIcon
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-sm font-mono text-2xs text-accent underline underline-offset-2 hover:text-accent-strong"
      >
        <Icon aria-hidden="true" size={14} weight="bold" />
        {props.label ?? target}
        <span className="sr-only"> ({props.factId ? 'ouvrir la preuve' : 'ouvrir l’artefact'})</span>
      </button>
      {open &&
        (props.factId ? (
          <FactDrawer factId={props.factId} onClose={() => setOpen(false)} />
        ) : (
          <EvidenceDrawer artifactRef={props.artifactRef!} onClose={() => setOpen(false)} />
        ))}
    </>
  )
}

function EvidenceDrawer({ artifactRef, onClose }: { artifactRef: string; onClose: () => void }) {
  const artifact = useArtifactRef(artifactRef)
  return (
    <Drawer
      open
      onClose={onClose}
      title={<span className="font-mono text-lg">{artifactRef}</span>}
      description="Artefact versionné, tel qu’enregistré (JSON)."
    >
      <ResourceView resource={artifact} skeletonLines={8}>
        {(data) => (
          <pre className="overflow-x-auto rounded-md border border-line bg-sunken p-4 font-mono text-2xs leading-relaxed whitespace-pre text-ink">
            {JSON.stringify(data, null, 2)}
          </pre>
        )}
      </ResourceView>
    </Drawer>
  )
}

function FactDrawer({ factId, onClose }: { factId: string; onClose: () => void }) {
  const fact = useFact(factId)
  return (
    <Drawer open onClose={onClose} title={<span className="font-mono text-lg">{factId}</span>} description="Fait extrait, avec ses preuves (citation, source, date).">
      <ResourceView resource={fact} skeletonLines={6}>
        {(data) => <FactDetail fact={data} />}
      </ResourceView>
    </Drawer>
  )
}

function FactDetail({ fact }: { fact: KnowledgeFact }) {
  const urls = new Map((fact.provenance ?? []).map((item) => [item.document_id, item]))
  return (
    <div className="flex flex-col gap-4 text-sm">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5">
        <dt className="text-ink-faint">Sujet</dt>
        <dd>{fact.subject.label}</dd>
        <dt className="text-ink-faint">Propriété</dt>
        <dd className="font-mono text-2xs">{fact.predicate}</dd>
        <dt className="text-ink-faint">Valeur</dt>
        <dd className="font-medium">{typeof fact.value === 'string' ? fact.value : JSON.stringify(fact.value)}</dd>
        <dt className="text-ink-faint">Nature</dt>
        <dd>
          {fact.fact_kind} · {fact.verification_status}
        </dd>
      </dl>
      <div>
        <p className="mb-2 text-2xs font-medium tracking-wide text-ink-faint uppercase">Citations</p>
        {fact.evidence && fact.evidence.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {fact.evidence.map((evidence, index) => {
              const provenance = evidence.document_id ? urls.get(evidence.document_id) : undefined
              return (
                <li key={index} className="rounded-md border border-line bg-paper px-4 py-3">
                  <blockquote className="font-display text-base text-ink">« {evidence.quote} »</blockquote>
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-ink-muted">
                    {provenance?.canonical_url && <span className="font-mono break-all">{provenance.canonical_url}</span>}
                    {provenance?.collected_at && <span>collecté le {new Date(provenance.collected_at).toLocaleDateString('fr-FR')} à {formatClock(provenance.collected_at)}</span>}
                    <span>{evidence.quote_verified ? 'citation vérifiée mot pour mot' : 'citation non vérifiée'}</span>
                  </p>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-ink-muted">Aucune citation (fait non observé directement).</p>
        )}
      </div>
    </div>
  )
}
