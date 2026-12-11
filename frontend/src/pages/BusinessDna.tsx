import { ArtifactPanel, Field, UpcomingNote } from '../components/ArtifactPanel'
import { OriginBadge } from '../components/OriginBadge'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/ui/EmptyState'

export default function BusinessDnaPage() {
  return (
    <>
      <PageHeader title="ADN de l’activité" description="Ce que les sources disent de l’organisation : observé, inféré, lacunes." />
      <ArtifactPanel kind="business_dna">
        {(dna) => (
          <div className="flex flex-col gap-5">
            <dl className="grid gap-4 sm:grid-cols-3">
              <Field label="Entité">{dna.entity.primary_name}</Field>
              <Field label="Version">v{dna.version}</Field>
              <Field label="Faits utilisés">
                {dna.coverage.facts_used} / {dna.coverage.fact_count}
              </Field>
            </dl>
            <div>
              <h3 className="mb-2 text-lg">Publics</h3>
              {dna.audiences.length === 0 ? (
                <EmptyState title="Aucun public identifié" />
              ) : (
                <ul className="flex flex-col gap-2">
                  {dna.audiences.map((audience) => (
                    <li key={audience.audience_id} className="flex items-center gap-3">
                      <OriginBadge origin={audience.origin} />
                      <span>{audience.label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </ArtifactPanel>
      <UpcomingNote>Modules, contradictions, lacunes et preuves (citation, URL, date) : à venir dans P10.</UpcomingNote>
    </>
  )
}
