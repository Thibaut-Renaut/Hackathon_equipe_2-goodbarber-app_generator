import { useId, useState } from 'react'
import type { ReviewItem } from '../../features/create/finalSummary'
import type { AppBlueprint } from '../../types/generated'
import { useReviewItems } from './useReviewItems'
import { COPY } from '../../features/create/copy'

const TEXT = COPY.final

/** Bloquants montrés d'emblée (au plus 2, puis « +N de plus » : la colonne tient à l'écran repliée) ; les suggestions sont dans les détails du run. */
const BLOCKING_VISIBLE = 2

export function ReviewPanel({ refs, blueprint, openReviews }: { refs: Record<string, string>; blueprint: AppBlueprint | null; openReviews?: string[] }) {
  const items = useReviewItems(refs, blueprint, openReviews)
  const blocking = items.filter(item => item.group === 'blocking')
  const information = items.filter(item => item.group === 'information')
  if (!blocking.length && !information.length) return null
  return <section className="gb-to-review" aria-label={TEXT.beforePublishing}>
    <h2>{TEXT.beforePublishing}</h2>
    {blocking.length > 0 && <BlockingSection rows={blocking} />}
    {information.length > 0 && <details className="gb-review-group" data-group="information">
      <summary><h3>{TEXT.toProvide} <span className="gb-review-count">({information.length})</span></h3></summary>
      <ReviewList rows={information} />
    </details>}
  </section>
}

function BlockingSection({ rows }: { rows: ReviewItem[] }) {
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const label = TEXT.toFix
  return <section aria-labelledby={id} className="gb-review-group" data-group="blocking">
    <div className="gb-review-group-head">
      <h3 id={id}>{label}</h3>
      {rows.length > BLOCKING_VISIBLE && <button type="button" className="gb-text-button" aria-expanded={expanded} aria-controls={id + '-list'}
        aria-label={`${expanded ? TEXT.showLess : TEXT.showMore} · ${label}`} onClick={() => setExpanded(!expanded)}>
        {expanded ? TEXT.showLess : TEXT.moreRows(rows.length - BLOCKING_VISIBLE)}
      </button>}
    </div>
    <ReviewList id={id + '-list'} rows={expanded ? rows : rows.slice(0, BLOCKING_VISIBLE)} />
  </section>
}

export function ReviewList({ rows, id }: { rows: ReviewItem[]; id?: string }) {
  return <ul id={id}>
    {rows.map(row => <li key={JSON.stringify([row.text, row.location])}>
      {row.location && <strong>{row.location} · </strong>}{row.text}
    </li>)}
  </ul>
}
