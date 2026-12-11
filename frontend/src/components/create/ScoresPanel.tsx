import { m, useReducedMotion } from 'motion/react'
import { useArtifactRef } from '../../api/hooks'
import { AXIS_LABELS, useRunScores } from '../../api/scores'
import { useRecordedRun } from '../../data/recordedRun'
import { useRunContext } from '../../data/runContext'
import type { BrandDesign, QaReport, SourceRegistry } from '../../types/generated'
import { contrastSummary } from '../../features/create/finalSummary'
import { SourceGrid } from './SourceGrid'
import { DURATION_MS, tween } from '../../features/create/motionTokens'

export function ScoresPanel({ refs, immediate }: { refs: Record<string, string>; immediate?: boolean }) {
  const { runId } = useRunContext()
  const recording = useRecordedRun()
  const reduced = useReducedMotion()
  const qa = useArtifactRef<QaReport>(refs.qa_report)
  const scoreQuery = useRunScores(runId, recording ? null : refs.qa_report)
  const scores = recording?.scores ?? scoreQuery.data
  const readiness = scores?.readiness_score ?? qa.data?.readiness_score
  const axes = scores?.axes ?? qa.data?.axis_scores ?? []
  const brand = useArtifactRef<BrandDesign>(refs.brand_design)
  const contrast = brand.data?.mobile_theme?.contrast_checks ?? []
  const contrastQA = qa.data?.checks?.find(check => check.check_id === 'brand.contrast_aa')
  const contrastAxis = contrastQA && axes.find(axis => axis.check_ids?.includes(contrastQA.check_id))
  const navigationQA = qa.data?.checks?.find(check => check.check_id === 'nav.sections_reachable')
  const statement = recording?.websiteAccessibilityStatement
  const registry = useArtifactRef<SourceRegistry>(refs.source_registry)
  const { text: accessibility, failed: contrastFailed } = contrastSummary(contrast, contrastQA)

  return <m.section className="gb-scores" aria-label="Score de préparation" data-testid="scores-panel"
    initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={immediate || reduced ? { duration: 0 } : tween('base', false, DURATION_MS.base)}>
    <h2>Score de préparation</h2>
    <p className="gb-readiness-value" data-testid="readiness-score">
      {readiness == null ? <small>{qa.isLoading || scoreQuery.isLoading ? 'Chargement…' : 'Pas encore calculé'}</small> : <>{readiness}<small>/100</small></>}
    </p>
    <p className="gb-score-caption">Moyenne pondérée des contrôles qualité automatiques.</p>
    {axes.length > 0 && <details>
      <summary>Détail par domaine</summary>
      <ul className="gb-score-list">{axes.map(axis => <li key={axis.axis_id} data-testid="axis-score" data-axis={axis.axis_id}>
        <span>{AXIS_LABELS[axis.axis_id] ?? axis.label}</span>
        <strong>{axis.score == null ? 'Pas encore calculé' : `${axis.score}/100`}</strong>
      </li>)}</ul>
      {navigationQA && <p className="gb-check-note"><b>Navigation</b> · {navigationQA.message}</p>}
    </details>}
    <div className="gb-accessibility">
      <h2>Accessibilité</h2>
      <p className={['gb-accessibility-value', accessibility && contrastFailed ? 'is-failed' : ''].filter(Boolean).join(' ')} data-testid="accessibility-result">
        {accessibility ?? 'Pas encore calculé'}
      </p>
      {accessibility && <p className="gb-score-caption">Couleurs du texte et des fonds du thème de l’app.</p>}
      {/* P10J : la liste des paires détaille le résultat ci-dessus (même chiffre) : repliée avec les autres détails */}
      {(contrast.length > 0 || contrastQA || statement) && <details>
        <summary>Détails de l’accessibilité</summary>
        {contrast.length > 0 && <ul className="gb-score-list gb-contrast-list" aria-label="Contrôles de contraste">{contrast.map((pair, i) => <li key={i} className={pair.passes_aa ? undefined : 'is-failed'} data-testid="contrast-check">
        <span>{pair.foreground.replaceAll('_', ' ')} / {pair.background.replaceAll('_', ' ')}</span>
        <strong>{pair.ratio}:1 · {pair.passes_aa ? 'conforme AA' : 'non conforme AA'}</strong>
      </li>)}</ul>}
        {contrastQA && <p className={['gb-check-note', contrastQA.status === 'failed' ? 'is-failed' : ''].filter(Boolean).join(' ')}>
          {contrastAxis && <><b>Contrôle {AXIS_LABELS[contrastAxis.axis_id] ?? contrastAxis.label}</b> · </>}{contrastQA.status === 'failed' && <b>Échec · </b>}{contrastQA.message}
        </p>}
        {statement && <p className="gb-check-note">Déclaration du site ({statement.sourceDomain}) · <span lang="fr">{statement.value}</span></p>}
      </details>}
    </div>
    <SourceGrid registry={registry.data} />
  </m.section>
}
