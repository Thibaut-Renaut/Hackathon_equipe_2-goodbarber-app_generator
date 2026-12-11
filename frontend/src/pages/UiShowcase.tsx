import { ArrowsClockwiseIcon, InfoIcon, TrayIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { ApiError } from '../api/client'
import { OriginBadge } from '../components/OriginBadge'
import { ORIGIN_META, ORIGIN_VALUES } from '../components/origin'
import { PageHeader } from '../components/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card, CardBody, CardHeader } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Skeleton } from '../components/ui/Skeleton'
import { Tabs } from '../components/ui/Tabs'
import { Tooltip } from '../components/ui/Tooltip'

const SWATCHES = [
  'paper', 'surface', 'sunken', 'line', 'line-strong', 'ink', 'ink-muted', 'ink-faint', 'accent', 'accent-strong', 'accent-soft', 'danger', 'danger-soft', 'ok',
]

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody className="flex flex-col gap-4">{children}</CardBody>
    </Card>
  )
}

/** Page interne de revue visuelle (/_ui), non liée dans la navigation. Aucune donnée métier. */
export default function UiShowcasePage() {
  const [tab, setTab] = useState('a')
  return (
    <>
      <PageHeader title="Design system" description="Revue visuelle interne : tokens, composants de base et origines." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Origines (OriginBadge)">
          <ul className="flex flex-col gap-3">
            {ORIGIN_VALUES.map((origin) => (
              <li key={origin} className="flex flex-wrap items-center gap-3">
                <OriginBadge origin={origin} />
                <code className="font-mono text-2xs text-ink-faint">{origin}</code>
                <span className="text-sm text-ink-muted">{ORIGIN_META[origin].description}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Typographie">
          <p className="font-display text-display">Titre Source Serif 4</p>
          <p className="font-display text-2xl">Sous-titre éditorial — Face au golfe</p>
          <p className="text-base">Texte courant en IBM Plex Sans : lisible à trois mètres sur un projecteur 1920×1080.</p>
          <p className="text-sm text-ink-muted">Texte secondaire, plus discret.</p>
          <p className="font-mono text-sm">doc_home · fact_name · business_dna:v3</p>
        </Section>

        <Section title="Couleurs">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SWATCHES.map((name) => (
              <li key={name} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-6 rounded-sm border border-line-strong"
                  style={{ backgroundColor: `var(--color-${name})` }}
                />
                <code className="font-mono text-2xs">{name}</code>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Boutons">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">Valider et synchroniser</Button>
            <Button variant="secondary" icon={<ArrowsClockwiseIcon />}>
              Relancer
            </Button>
            <Button variant="ghost">Annuler</Button>
            <Button variant="primary" disabled>
              Désactivé
            </Button>
            <Button size="sm">Petit</Button>
          </div>
        </Section>

        <Section title="Badges">
          <div className="flex flex-wrap gap-2">
            <Badge>neutre</Badge>
            <Badge tone="accent">draft</Badge>
            <Badge tone="ok">qualified</Badge>
            <Badge tone="danger">rejected</Badge>
            <Badge icon={<InfoIcon />}>avec icône</Badge>
          </div>
        </Section>

        <Section title="Onglets">
          <Tabs
            label="Exemple d’onglets"
            value={tab}
            onValueChange={setTab}
            items={[
              { id: 'a', label: 'Sources', content: <p>Contenu de l’onglet Sources.</p> },
              { id: 'b', label: 'Décisions', content: <p>Contenu de l’onglet Décisions.</p> },
              { id: 'c', label: 'App', content: <p>Contenu de l’onglet App.</p> },
            ]}
          />
        </Section>

        <Section title="Info-bulle">
          <Tooltip content="Explication courte, au survol et au focus clavier.">
            <Button variant="secondary" icon={<InfoIcon />}>
              Survoler ou tabuler
            </Button>
          </Tooltip>
        </Section>

        <Section title="Chargement">
          <Skeleton lines={4} />
        </Section>

        <Section title="État vide">
          <EmptyState icon={<TrayIcon />} title="Aucune source pour l’instant" description="Les sources apparaissent ici au fil de la découverte." />
        </Section>

        <Section title="Erreur">
          <ErrorState error={new ApiError('timeout', 'Pas de réponse de l’API après 10 s', { retryable: true })} onRetry={() => {}} />
        </Section>
      </div>
    </>
  )
}
