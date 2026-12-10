import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { parseReplaySpeed, useRunEvents } from '../api/events'
import { useArtifact, useArtifactRef } from '../api/hooks'
import { CostTimeCard } from '../components/studio/CostTimeCard'
import { DecisionsFeed } from '../components/studio/DecisionsFeed'
import { RunControls } from '../components/studio/RunControls'
import { RunTimeline } from '../components/studio/RunTimeline'
import { SourcesPanel } from '../components/studio/SourcesPanel'
import { EmptyState } from '../components/ui/EmptyState'
import { useRunContext } from '../data/runContext'
import { applyRunMetrics } from '../features/run/derive'
import type { RunMetrics, SourceRegistry } from '../types/generated'
import { OriginBadge } from '../components/OriginBadge'
import { PageHeader } from '../components/PageHeader'
import { ResourceView } from '../components/ResourceView'
import { StudioLayout, type StudioColumn } from '../components/StudioLayout'
import { Badge } from '../components/ui/Badge'

function AppColumn() {
  const blueprint = useArtifact('app_blueprint')
  return (
    <ResourceView resource={blueprint}>
      {(data) => (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-xl font-semibold">{data.app_identity.name}</span>
            <Badge tone="accent">{data.status}</Badge>
          </div>
          {data.home.headline && (
            <p className="flex flex-wrap items-center gap-2">
              <span>« {data.home.headline} »</span>
              {data.home.headline_origin && <OriginBadge origin={data.home.headline_origin} />}
            </p>
          )}
          <div>
            <p className="mb-1 text-2xs font-medium tracking-wide text-ink-faint uppercase">Navigation</p>
            <ol className="flex flex-wrap gap-2">
              {data.navigation.items.map((item) => (
                <li key={item.order} className="rounded-sm border border-line px-2 py-1 text-sm">
                  {item.label}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </ResourceView>
  )
}

export default function StudioPage() {
  const { runId } = useRunContext()
  const [params] = useSearchParams()
  // ?replay=instant|x4|x1 : vitesse de départ du rejeu en mode Exemples (démo, captures, tests)
  const live = useRunEvents(runId, { initialSpeed: parseReplaySpeed(params.get('replay')) })
  // Les artefacts ne sont lus qu'une fois annoncés par un événement artifact_created (version exacte).
  const registry = useArtifactRef<SourceRegistry>(live.derived.latestArtifacts.source_registry ?? null)
  const metrics = useArtifactRef<RunMetrics>(live.derived.latestArtifacts.run_metrics ?? null)
  const run = useMemo(() => applyRunMetrics(live.derived, metrics.data), [live.derived, metrics.data])

  const columns: StudioColumn[] = [
    {
      id: 'sources',
      title: 'Sources & couverture',
      description: 'Sources trouvées et rejetées, pages collectées, couverture.',
      content: (
        <SourcesPanel
          registry={registry.data}
          loading={registry.isFetching || live.status === 'connecting'}
          error={registry.isError ? registry.error : undefined}
          onRetry={() => void registry.refetch()}
          liveSources={run.liveSources}
        />
      ),
    },
    {
      id: 'decisions',
      title: 'Décisions',
      description: 'Flux des événements du run, avec liens vers les preuves.',
      content: <DecisionsFeed events={live.events} status={live.status} error={live.error} />,
    },
    {
      id: 'app',
      title: 'App',
      description: 'Aperçu du blueprint, puis prévisualisation GoodBarber réelle.',
      content: <AppColumn />,
    },
  ]

  return (
    <>
      <PageHeader title="Studio" description="Suivre le run : sources, décisions, et l’app qui se construit." />
      <div className="flex flex-col gap-5 projector:gap-8">
        {live.missingContext ? (
          <EmptyState
            title="Aucun run sélectionné"
            description={
              <>
                En mode API, indiquez-le dans l'adresse (<code className="font-mono whitespace-nowrap">?run=run_…</code>) ou repassez sur
                « Exemples ».
              </>
            }
          />
        ) : (
          <>
            <RunControls
              status={live.status}
              ended={live.ended}
              eventCount={live.events.length}
              lastSeq={live.lastSeq}
              ignored={live.ignored}
              replay={live.replay}
            />
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] projector:grid-cols-[minmax(0,1fr)_28rem] projector:gap-8">
              <RunTimeline run={run} status={live.status} />
              <CostTimeCard run={run} metrics={metrics.data} />
            </div>
          </>
        )}
        <StudioLayout columns={columns} />
      </div>
    </>
  )
}
