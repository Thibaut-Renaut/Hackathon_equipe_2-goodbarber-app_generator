import { ArtifactPanel, Field, UpcomingNote } from '../components/ArtifactPanel'
import { OriginBadge } from '../components/OriginBadge'
import { PageHeader } from '../components/PageHeader'

export default function BrandPage() {
  return (
    <>
      <PageHeader title="Charte" description="Logos, couleurs et polices mesurés sur les sources, avec leur provenance." />
      <ArtifactPanel kind="brand_design">
        {(brand) => (
          <div className="flex flex-col gap-5">
            <dl className="grid gap-4 sm:grid-cols-3">
              <Field label="Logo">{brand.logos.status}</Field>
              <Field label="Police des titres">{brand.mobile_theme.fonts.heading.family}</Field>
              <Field label="Police du texte">{brand.mobile_theme.fonts.body.family}</Field>
            </dl>
            <ul className="flex flex-wrap gap-4">
              {Object.entries(brand.mobile_theme.colors).map(([role, color]) =>
                color ? (
                  <li key={role} className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-6 rounded-sm border border-line-strong"
                      style={{ backgroundColor: color.value }}
                    />
                    <span className="font-mono text-sm">{role}</span>
                    <span className="font-mono text-sm text-ink-muted">{color.value}</span>
                    <OriginBadge origin={color.origin} />
                  </li>
                ) : null,
              )}
            </ul>
          </div>
        )}
      </ArtifactPanel>
      <UpcomingNote>Captures, rôles détaillés, contrastes et preuves : à venir dans P10.</UpcomingNote>
    </>
  )
}
