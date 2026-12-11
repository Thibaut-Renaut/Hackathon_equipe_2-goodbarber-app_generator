import { describe, expect, it } from 'vitest'
import { AXIS_LABELS, scoresFromReport } from '../api/scores'
import { endpoints } from '../api/endpoints'
import { fixtures } from '../fixtures'

describe('scores QA (ADR-090)', () => {
  it('vue compacte identique à celle du backend : score global, 5 axes et leurs contrôles', () => {
    const view = scoresFromReport(fixtures.qaReport, 'run_demo1', 'prj_demo', 'qa_report:v1')
    expect(view.available).toBe(true)
    expect(view.readiness_score).toBe(fixtures.qaReport.readiness_score)
    expect(view.axes!.map((axis) => axis.axis_id)).toEqual(Object.keys(AXIS_LABELS))
    for (const axis of view.axes!) expect(axis.checks.map((check) => check.check_id)).toEqual(axis.check_ids)
    const inAxes = view.axes!.flatMap((axis) => axis.check_ids)
    expect(view.other_checks!.every((check) => !inAxes.includes(check.check_id))).toBe(true)
  })

  it('route du backend', () => {
    expect(endpoints.runScores('run 1')).toBe('/api/runs/run%201/scores')
  })
})
