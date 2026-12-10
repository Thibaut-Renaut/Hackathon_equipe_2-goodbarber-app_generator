import { ListChecksIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { AppBlueprint, GoodbarberSyncPlan } from '../../types/generated'
import { Badge, type BadgeTone } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Drawer } from '../ui/Drawer'
import { SYNC_STATUS_LABELS } from '../../features/run/labels'
import { EvidenceLink } from './EvidenceLink'

const BLUEPRINT_STATUS: Record<AppBlueprint['status'], { label: string; tone: BadgeTone }> = {
  draft: { label: 'brouillon', tone: 'neutral' },
  in_review: { label: 'en revue', tone: 'accent' },
  approved: { label: 'approuvé', tone: 'ok' },
  superseded: { label: 'remplacé', tone: 'neutral' },
}

const DECIDED_BY: Record<NonNullable<AppBlueprint['decision_log'][number]['decided_by']>, string> = {
  agent: 'agent',
  human: 'humain',
  rule: 'règle',
}

/** En tête de la colonne App : archétype, pitch, statut et version du blueprint, journal des décisions. */
export function BlueprintSummary({ blueprint, syncStatus }: { blueprint: AppBlueprint; syncStatus?: GoodbarberSyncPlan['status'] | null }) {
  const [logOpen, setLogOpen] = useState(false)
  const status = BLUEPRINT_STATUS[blueprint.status]
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-xl font-semibold">{blueprint.app_identity.name}</span>
        <Badge tone={status.tone}>blueprint {status.label}</Badge>
        <Badge>v{blueprint.version}</Badge>
        {syncStatus && <Badge tone={syncStatus === 'verified' || syncStatus === 'synced' ? 'ok' : 'neutral'}>{SYNC_STATUS_LABELS[syncStatus]}</Badge>}
      </div>
      <p className="text-sm text-ink-muted">
        Archétype : <span className="font-mono text-ink">{blueprint.strategy.archetype}</span>
      </p>
      {blueprint.strategy.pitch && <p className="text-sm text-ink">{blueprint.strategy.pitch}</p>}
      <div>
        <Button size="sm" variant="ghost" icon={<ListChecksIcon size={16} weight="bold" />} onClick={() => setLogOpen(true)}>
          Journal des décisions ({blueprint.decision_log.length})
        </Button>
      </div>
      {logOpen && (
        <Drawer open onClose={() => setLogOpen(false)} title="Journal des décisions" description={`Blueprint v${blueprint.version} : choix d’architecture et alternatives écartées.`}>
          <ol className="flex flex-col gap-4">
            {blueprint.decision_log.map((entry, index) => (
              <li key={index} className="rounded-md border border-line bg-paper px-4 py-3">
                <p className="font-display text-lg font-semibold text-ink">{entry.decision}</p>
                <p className="mt-1 text-sm text-ink">{entry.rationale}</p>
                {entry.alternatives_considered && entry.alternatives_considered.length > 0 && (
                  <div className="mt-2">
                    <p className="text-2xs font-medium tracking-wide text-ink-faint uppercase">Alternatives écartées</p>
                    <ul className="mt-1 list-disc pl-5 text-sm text-ink-muted">
                      {entry.alternatives_considered.map((alternative) => (
                        <li key={alternative}>{alternative}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-ink-muted">
                  <span>Décidé par : {entry.decided_by ? DECIDED_BY[entry.decided_by] : 'non communiqué'}</span>
                  {(entry.fact_refs ?? []).map((factId) => (
                    <EvidenceLink key={factId} factId={factId} />
                  ))}
                </p>
              </li>
            ))}
          </ol>
        </Drawer>
      )}
    </div>
  )
}
