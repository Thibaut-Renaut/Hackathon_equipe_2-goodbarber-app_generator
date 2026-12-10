import { ArtifactPanel, Field, UpcomingNote } from '../components/ArtifactPanel'
import { PageHeader } from '../components/PageHeader'

export default function NewProjectPage() {
  return (
    <>
      <PageHeader title="Nouveau projet" description="Décrire l’organisation et lancer un run de génération." />
      <ArtifactPanel kind="project_intake">
        {(intake) => (
          <dl className="grid gap-4 sm:grid-cols-2">
            <Field label="Organisation">{intake.entity_name ?? '—'}</Field>
            <Field label="Type d’organisation">{intake.organization_type_hint ?? '—'}</Field>
            <Field label="URL">{intake.urls?.join(', ') || '—'}</Field>
            <Field label="Mode · profil">
              {intake.run_settings.mode} · {intake.run_settings.limits_profile}
            </Field>
          </dl>
        )}
      </ArtifactPanel>
      <UpcomingNote>Formulaire de saisie (nom, description, URL, références, autonomie, profil, mode) : à venir dans P10.</UpcomingNote>
    </>
  )
}
