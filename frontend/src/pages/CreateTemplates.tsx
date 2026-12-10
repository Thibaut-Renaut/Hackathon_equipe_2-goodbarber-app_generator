import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { GbFooter, GbPage, GbPhone, GbPhonePlaceholder, type GbStep } from '../components/create/GbLayout'
import { cn } from '../components/ui/cn'
import {
  APP_TEMPLATES,
  GOODBARBER_CREATE_URL,
  matchesFilter,
  shuffled,
  TEMPLATE_FILTERS,
  templateAssets,
  type AppTemplate,
  type TemplateFilter,
} from '../features/create/templates'

const STEPS: GbStep[] = [
  { label: 'Start', state: 'active' },
  { label: 'Look', state: 'pending' },
  { label: 'Navigation', state: 'pending' },
  { label: 'Name', state: 'pending' },
  { label: 'Account', state: 'pending' },
]

/**
 * Page 1 (`/`) : reproduction de https://www.goodbarber.com/create/templates/ (autorisée pour le hackathon).
 * Seul ajout : le bouton « Already online? Generate your app automatically → » vers /generate.
 * Les cartes sont mélangées à chaque chargement, comme sur la référence ; `?order=fixed` garde l'ordre du fichier
 * de données (tests) et `?order=<id,id,…>` impose un ordre précis (captures côte à côte avec la référence).
 */
export default function CreateTemplatesPage() {
  const [params] = useSearchParams()
  // mélange calculé une fois par affichage de la page
  const [templates] = useState(() => orderedTemplates(params.get('order')))
  const [filter, setFilter] = useState<TemplateFilter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = useMemo(() => templates.find((template) => template.id === selectedId) ?? null, [templates, selectedId])

  return (
    <GbPage
      steps={STEPS}
      phone={
        <GbPhone>
          {selected ? (
            <img
              className="gb-preview-img"
              src={templateAssets(selected.id).preview}
              alt={`Preview of the ${selected.title} app template`}
              data-testid="template-preview"
            />
          ) : (
            <GbPhonePlaceholder label="Choose an app type to start" />
          )}
        </GbPhone>
      }
      footer={
        selected && (
          <GbFooter>
            <a className="gb-next" href={GOODBARBER_CREATE_URL}>
              Next
            </a>
          </GbFooter>
        )
      }
    >
      <section className="gb-intro">
        <h1 className="gb-title">
          What kind of app are you <b>building</b>?
        </h1>
        <p className="gb-description">Pick the closest match. We'll set up the right screens and a starting look for you. You can change everything next.</p>
        <Link className="gb-generate-link" to="/generate">
          Already online? Generate your app automatically
          <span className="gb-arrow" aria-hidden="true" />
        </Link>
        <div className="gb-platforms">
          <img src="/gb-create/platform-android.svg" alt="Android" width={41} height={23} />
          <img src="/gb-create/platform-ios.svg" alt="iOS" width={47} height={23} />
          <img src="/gb-create/platform-pwa.svg" alt="PWA" width={62} height={23} />
        </div>
      </section>

      <div className="gb-filters" role="group" aria-label="Filter app types">
        {TEMPLATE_FILTERS.map(({ id, label }) => (
          <button key={id} type="button" className={cn('gb-filter', filter === id && 'is-active')} aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>

      <ul className="gb-grid" aria-label="App types">
        {templates
          .filter((template) => matchesFilter(template, filter))
          .map((template) => (
            <li key={template.id}>
              <TemplateCard template={template} selected={template.id === selectedId} onSelect={() => setSelectedId(template.id)} />
            </li>
          ))}
      </ul>
    </GbPage>
  )
}

/** Ordre des cartes : `fixed`, liste d'identifiants (modèles absents de la liste ajoutés à la fin), sinon mélange. */
function orderedTemplates(order: string | null): AppTemplate[] {
  if (order === 'fixed') return APP_TEMPLATES
  if (order) {
    const ids = order.split(',')
    const rank = (template: AppTemplate) => (ids.includes(template.id) ? ids.indexOf(template.id) : ids.length)
    return [...APP_TEMPLATES].sort((a, b) => rank(a) - rank(b))
  }
  return shuffled(APP_TEMPLATES)
}

function TemplateCard({ template, selected, onSelect }: { template: AppTemplate; selected: boolean; onSelect: () => void }) {
  const assets = templateAssets(template.id)
  const tooltipId = `tpl-desc-${template.id}`
  return (
    <button type="button" className={cn('gb-card', selected && 'is-selected')} aria-pressed={selected} aria-describedby={tooltipId} onClick={onSelect}>
      <span className="gb-card-title">
        <img src={assets.icon} alt="" />
        <span className="gb-card-label">{template.title}</span>
      </span>
      <span className="gb-card-img">
        <picture>
          <source type="image/webp" srcSet={`${assets.webp1x} 1x, ${assets.webp2x} 2x`} />
          <img src={assets.png} alt="" width={205} height={224} loading="lazy" decoding="async" />
        </picture>
      </span>
      <span className="gb-tooltip" role="tooltip" id={tooltipId}>
        <span className="gb-tooltip-text">{template.description}</span>
        <span className="gb-tooltip-arrow" />
      </span>
    </button>
  )
}
