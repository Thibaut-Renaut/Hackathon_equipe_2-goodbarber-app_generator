import { m, useReducedMotion, type Transition } from 'motion/react'
import { AXIS_LABELS, type AxisScore, type RunScores } from '../../api/scores'

const EASE_OUT: Transition['ease'] = [0.22, 1, 0.36, 1]

/** Score affiché : entier (le détail au dixième n'apporte rien à l'écran). */
function shown(score: number | null | undefined): string {
  return score === null || score === undefined ? '—' : String(Math.round(score))
}

/** Une phrase courte sous les scores : ce qui reste à faire, compté sur les contrôles des 5 axes. */
function summary(scores: RunScores): string {
  const checks = (scores.axes ?? []).flatMap((axis) => axis.checks)
  const blocking = (scores.blocking_issues ?? []).length
  const toReview = checks.filter((check) => check.status === 'warning' || check.status === 'failed').length
  if (blocking > 0) return `${blocking} blocking ${blocking > 1 ? 'issues' : 'issue'} to fix before publishing.`
  if (toReview > 0) return `${toReview} ${toReview > 1 ? 'points' : 'point'} to review before publishing.`
  return 'All automatic checks passed.'
}

/**
 * Métriques de l'app générée (ADR-090), à gauche du téléphone une fois l'app prête : Application Readiness
 * Score puis les 5 axes (barre fine + valeur). Verre dépoli comme la carte de validation ; les barres se
 * remplissent l'une après l'autre (transform seulement).
 */
export function ScoresPanel({ scores, delay = 0 }: { scores: RunScores; delay?: number }) {
  const reduce = useReducedMotion() ?? false
  const axes = scores.axes ?? []
  const enter: Transition = reduce ? { duration: 0.2 } : { duration: 0.6, ease: EASE_OUT, delay }

  return (
    <m.section
      className="gb-scores"
      aria-labelledby="gb-scores-title"
      data-testid="scores-panel"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8, transition: { duration: 0.25 } }}
      transition={enter}
    >
      <div className="gb-scores-head">
        <h2 className="gb-scores-title" id="gb-scores-title">
          App readiness
        </h2>
        <p className="gb-scores-total" data-testid="readiness-score">
          <span className="gb-scores-total-value">{shown(scores.readiness_score)}</span>
          <span className="gb-scores-total-max">/100</span>
        </p>
      </div>

      <ul className="gb-scores-axes">
        {axes.map((axis, index) => (
          <AxisRow key={axis.axis_id} axis={axis} delay={reduce ? 0 : delay + 0.25 + index * 0.08} reduce={reduce} />
        ))}
      </ul>

      <p className="gb-scores-note">{summary(scores)}</p>
    </m.section>
  )
}

function AxisRow({ axis, delay, reduce }: { axis: AxisScore; delay: number; reduce: boolean }) {
  const label = AXIS_LABELS[axis.axis_id] ?? axis.label
  const ratio = axis.score === null ? 0 : Math.max(0, Math.min(1, axis.score / 100))
  return (
    <li className="gb-scores-axis" data-testid="axis-score" data-axis={axis.axis_id}>
      <span className="gb-scores-axis-label">{label}</span>
      <span className="gb-scores-bar" aria-hidden="true">
        <m.span
          className="gb-scores-bar-fill"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: ratio }}
          transition={reduce ? { duration: 0 } : { duration: 0.9, ease: EASE_OUT, delay }}
        />
      </span>
      <span className="gb-scores-axis-value" aria-label={axis.score === null ? `${label}: not measured` : `${label}: ${shown(axis.score)} out of 100`}>
        {shown(axis.score)}
      </span>
    </li>
  )
}
