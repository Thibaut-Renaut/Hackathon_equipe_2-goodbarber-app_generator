import { ArtifactPanel, Field, UpcomingNote } from '../components/ArtifactPanel'
import { PageHeader } from '../components/PageHeader'

export default function ReviewSyncPage() {
  return (
    <>
      <PageHeader title="Validation et synchronisation" description="Relire le plan de synchronisation GoodBarber et le valider en une fois." />
      <ArtifactPanel kind="goodbarber_sync_plan">
        {(plan) => (
          <dl className="grid gap-4 sm:grid-cols-4">
            <Field label="Statut">{plan.status}</Field>
            <Field label="Opérations">{plan.operations.length}</Field>
            <Field label="Correspondances">{plan.mappings.length}</Field>
            <Field label="Actions manuelles">{plan.manual_checklist.length}</Field>
          </dl>
        )}
      </ArtifactPanel>
      <UpcomingNote>Diff, approbation humaine et suivi de la synchronisation : mission P11.</UpcomingNote>
    </>
  )
}
