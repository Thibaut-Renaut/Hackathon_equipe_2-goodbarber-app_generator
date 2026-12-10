import { useArtifact, useRunEventsHistory } from '../api/hooks'
import { OriginBadge } from '../components/OriginBadge'
import { PageHeader } from '../components/PageHeader'
import { ResourceView } from '../components/ResourceView'
import { StudioLayout, type StudioColumn } from '../components/StudioLayout'
import { Badge } from '../components/ui/Badge'

function SourcesColumn() {
  const registry = useArtifact('source_registry')
  return (
    <ResourceView
      resource={registry}
      isEmpty={(data) => data.sources.length === 0}
      emptyTitle="Aucune source pour l’instant"
      emptyDescription="Les sources apparaissent ici au fil de la découverte."
    >
      {(data) => (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-ink-muted">
            {data.coverage.discovered} découvertes · {data.coverage.qualified} qualifiées · {data.coverage.rejected} rejetées
          </p>
          <ul className="flex flex-col divide-y divide-line">
            {data.sources.map((source) => (
              <li key={source.source_id} className="flex flex-col gap-1 py-2.5">
                <span className="font-medium text-ink">{source.display_name ?? source.domain}</span>
                <span className="flex flex-wrap items-center gap-2 text-2xs text-ink-muted">
                  <Badge tone={source.status === 'rejected' ? 'danger' : 'neutral'}>{source.status}</Badge>
                  <span className="font-mono">{source.source_type}</span>
                  <span>via {source.discovery_method}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ResourceView>
  )
}

function DecisionsColumn() {
  const events = useRunEventsHistory()
  return (
    <ResourceView
      resource={events}
      isEmpty={(data) => data.length === 0}
      emptyTitle="Aucun événement"
      emptyDescription="Le flux des décisions du run s’affichera ici."
    >
      {(data) => (
        <ol className="flex flex-col divide-y divide-line">
          {data.map((event) => (
            <li key={`${event.run_id}-${event.seq}`} className="flex flex-col gap-1 py-2.5">
              <span className="text-ink">{event.message}</span>
              <span className="flex flex-wrap gap-2 font-mono text-2xs text-ink-faint">
                <span>#{event.seq}</span>
                <span>{event.node}</span>
                <span>{event.type}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </ResourceView>
  )
}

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

const COLUMNS: StudioColumn[] = [
  {
    id: 'sources',
    title: 'Sources & couverture',
    description: 'Sources trouvées et rejetées, pages collectées, couverture.',
    content: <SourcesColumn />,
  },
  {
    id: 'decisions',
    title: 'Décisions',
    description: 'Flux des événements du run, avec liens vers les preuves.',
    content: <DecisionsColumn />,
  },
  {
    id: 'app',
    title: 'App',
    description: 'Aperçu du blueprint, puis prévisualisation GoodBarber réelle.',
    content: <AppColumn />,
  },
]

export default function StudioPage() {
  return (
    <>
      <PageHeader title="Studio" description="Suivre le run : sources, décisions, et l’app qui se construit." />
      <StudioLayout columns={COLUMNS} />
    </>
  )
}
