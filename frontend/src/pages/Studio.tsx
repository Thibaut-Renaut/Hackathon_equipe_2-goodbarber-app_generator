import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { parseReplaySpeed, useRunEvents } from '../api/events'
import { useArtifactRef } from '../api/hooks'
import { CostTimeCard } from '../components/studio/CostTimeCard'
import { DecisionsFeed } from '../components/studio/DecisionsFeed'
import { RunControls } from '../components/studio/RunControls'
import { RunTimeline } from '../components/studio/RunTimeline'
import { SourcesPanel } from '../components/studio/SourcesPanel'
import { EmptyState } from '../components/ui/EmptyState'
import { useRunContext } from '../data/runContext'
import { applyRunMetrics } from '../features/run/derive'
import type { RunMetrics, SourceRegistry } from '../types/generated'
import { PageHeader } from '../components/PageHeader'
import { AppColumn } from '../components/studio/AppColumn'
import { RunSummaryBar } from '../components/studio/RunSummaryBar'
import { PROJECTOR_QUERY, STUDIO_COLUMNS_QUERY, StudioLayout, type StudioColumn } from '../components/StudioLayout'
import { useMediaQuery } from '../hooks/useMediaQuery'

export default function StudioPage() {
  const { runId } = useRunContext()
  const [params] = useSearchParams()
  // ?replay=instant|x4|x1 : vitesse de départ du rejeu en mode Exemples (démo, captures, tests)
  const live = useRunEvents(runId, { initialSpeed: parseReplaySpeed(params.get('replay')) })
  // Les artefacts ne sont lus qu'une fois annoncés par un événement artifact_created (version exacte).
  const registry = useArtifactRef<SourceRegistry>(live.derived.latestArtifacts.source_registry ?? null)
  const metrics = useArtifactRef<RunMetrics>(live.derived.latestArtifacts.run_metrics ?? null)
  const run = useMemo(() => applyRunMetrics(live.derived, metrics.data), [live.derived, metrics.data])
  // Frise et carte temps/coût repliées sur une ligne (dépliable) sur tablette (< 1024 px) et sur écran de projection
  // (≥ 1600 px, P10D) : en 1920 × 1080, les colonnes commencent ainsi dans la moitié haute de l'écran.
  const wide = useMediaQuery(STUDIO_COLUMNS_QUERY)
  const projector = useMediaQuery(PROJECTOR_QUERY)
  const fullSummary = wide && !projector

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
      description: 'Flux des événements de la génération, avec liens vers les preuves.',
      content: <DecisionsFeed events={live.events} status={live.status} error={live.error} />,
    },
    {
      id: 'app',
      title: 'App',
      description: 'Aperçu du blueprint, puis prévisualisation GoodBarber réelle.',
      content: <AppColumn events={live.events} latestArtifacts={live.derived.latestArtifacts} />,
    },
  ]

  return (
    <>
      <PageHeader title="Studio" description="Suivre la génération : sources, décisions, et l’app qui se construit." />
      <div className="flex flex-col gap-5 projector:gap-8">
        {live.missingContext ? (
          <EmptyState
            title="Aucune génération sélectionnée"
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
            {fullSummary ? (
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] projector:grid-cols-[minmax(0,1fr)_28rem] projector:gap-8">
                <RunTimeline run={run} status={live.status} />
                <CostTimeCard run={run} metrics={metrics.data} />
              </div>
            ) : (
              <RunSummaryBar run={run} metrics={metrics.data}>
                <RunTimeline run={run} status={live.status} />
                <CostTimeCard run={run} metrics={metrics.data} />
              </RunSummaryBar>
            )}
          </>
        )}
        <StudioLayout columns={columns} />
      </div>
    </>
  )
}
