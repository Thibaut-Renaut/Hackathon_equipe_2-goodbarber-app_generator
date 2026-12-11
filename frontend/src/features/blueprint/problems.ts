/**
 * Écarts trouvés en assemblant l'aperçu du blueprint. Ils sont affichés sous le téléphone :
 * rien n'est inventé pour les combler.
 */
export type ProblemSeverity = 'error' | 'warning' | 'info'

export type ProblemCode =
  | 'content_package_unavailable'
  | 'asset_inventory_unavailable'
  | 'missing_content'
  | 'content_not_ready'
  | 'missing_asset'
  | 'asset_not_reusable'
  | 'asset_not_downloaded'
  | 'missing_section'
  | 'cta_target_missing'
  | 'unknown_navigation_pattern'
  | 'fallback_renderer'
  | 'open_data_source_missing'
  | 'invalid_color'
  | 'unknown_corner_style'

export interface AppProblem {
  code: ProblemCode
  severity: ProblemSeverity
  message: string
  /** Référence concernée (cnt_*, asset_*, sec_*, rôle de couleur…). */
  ref?: string
  /** Rubrique où l'écart apparaît. */
  sectionId?: string
}

/** Codes propres à un asset : signalés une seule fois, quelle que soit la rubrique qui le référence. */
const PER_REF_ONLY: ReadonlySet<ProblemCode> = new Set(['missing_asset', 'asset_not_reusable', 'asset_not_downloaded'])

/** Collecteur sans doublon (même code, même référence, même rubrique ; pour un asset : même code et même référence). */
export class ProblemList {
  private readonly items: AppProblem[] = []
  private readonly keys = new Set<string>()

  add(problem: AppProblem): void {
    const key = `${problem.code}|${problem.ref ?? ''}|${PER_REF_ONLY.has(problem.code) ? '' : (problem.sectionId ?? '')}`
    if (this.keys.has(key)) return
    this.keys.add(key)
    this.items.push(problem)
  }

  toArray(): AppProblem[] {
    const order: Record<ProblemSeverity, number> = { error: 0, warning: 1, info: 2 }
    return [...this.items].sort((a, b) => order[a.severity] - order[b.severity])
  }
}
