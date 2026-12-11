/**
 * Logs simplifiés en direct de /generate (P10I) : traduction des événements réels du run en lignes courtes
 * (1 à 4 mots, anglais simple), en fonctions pures (testées).
 *
 * Règles :
 * - chaque ligne vient d'un événement réel (jamais de ligne inventée, jamais de fausse progression) ;
 * - les événements répétitifs qui se suivent sont regroupés sur une même ligne, mise à jour (« 12 sources found ») ;
 * - les événements techniques sont ignorés (node_started / node_completed servent au chronomètre d'étape) ;
 * - les données du site (domaines, noms de rubriques, polices) gardent leur langue d'origine ;
 * - faits : des mots sans chiffre pendant l'extraction, un seul nombre à la fin (consolidation).
 */
import type { WorkflowEvent } from '../../types/generated'

export interface LiveLogLine {
  /** Clé stable (seq du premier événement de la ligne). */
  key: string
  text: string
  /** seq du dernier événement porté par la ligne. */
  seq: number
  /** Ligne marquante : seule sorte de ligne annoncée aux lecteurs d'écran. */
  notable: boolean
}

export interface LiveLogContext {
  /** Nom de la rubrique d'un `section_id` (app_blueprint), null si inconnu. */
  sectionName?: (sectionId: string) => string | null
  /** Police principale retenue (app_blueprint.theme.fonts.heading). */
  fontName?: string | null
  /** Nombre de rubriques du blueprint. */
  sectionCount?: number | null
}

interface Entry {
  /** Groupe : deux entrées consécutives du même groupe partagent une ligne. */
  group: string
  text: string
  notable?: boolean
}

const data = (event: WorkflowEvent): Record<string, unknown> => (event.data && typeof event.data === 'object' ? (event.data as Record<string, unknown>) : {})
const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null)
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const plural = (count: number, one: string, many: string) => `${count.toLocaleString('fr-FR')} ${count === 1 ? one : many}`

/** Domaine lisible d'une URL (sans www.), null si l'URL est invalide. */
export function domainOf(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, '') || null
  } catch {
    return null
  }
}

/** Artefacts dont l'annonce dit quelque chose au client ; les autres sont techniques. */
const ARTIFACT_LINES: Record<string, string> = {
  brand_design: 'Choix de vos couleurs',
  business_dna: 'Compréhension de votre activité',
  mobile_strategy: 'Plan de votre app',
  content_package: 'Rédaction de vos contenus',
}

/** État cumulé pendant la lecture des événements (compteurs des regroupements). */
interface Counters {
  sources: number
  pages: number
  contents: number
}

function syncEntry(event: WorkflowEvent, context: LiveLogContext, counters: Counters): Entry | null {
  const d = data(event)
  const status = str(d.status)
  // seules les opérations faites et vérifiées sont racontées
  if (status && status !== 'verified' && status !== 'applied') return null
  const tool = str(d.tool) ?? ''
  if (tool.startsWith('colors.')) return { group: 'sync-colors', text: 'Couleurs appliquées' }
  if (tool.startsWith('fonts.')) return { group: 'sync-fonts', text: context.fontName ? `Police : ${context.fontName}` : 'Polices appliquées' }
  if (tool.startsWith('navigation.')) return { group: 'sync-menu', text: 'Menu en place' }
  if (tool.startsWith('preview_icon.')) return { group: 'sync-name', text: 'Nom de votre app' }
  if (tool === 'content.add_section') {
    const target = str(d.target)
    const name = target ? context.sectionName?.(target) : null
    return { group: `sync-section-${event.seq}`, text: name ? `Rubrique ${name} créée` : 'Rubrique créée', notable: true }
  }
  if (tool === 'content_add') {
    counters.contents += 1
    return { group: 'sync-content', text: plural(counters.contents, 'page ajoutée', 'pages ajoutées') }
  }
  if (tool.startsWith('design_') || tool.startsWith('general.') || tool.endsWith('.change_template')) return { group: 'sync-design', text: 'Réglage du design' }
  return { group: 'sync-other', text: 'Mise à jour GoodBarber' }
}

function entryOf(event: WorkflowEvent, context: LiveLogContext, counters: Counters): Entry | null {
  const d = data(event)
  switch (event.type) {
    case 'run_started':
      return { group: 'start', text: 'Démarrage', notable: true }
    case 'source_discovered': {
      if (str(d.status) === 'rejected') return null
      counters.sources += 1
      const domain = str(d.domain)?.replace(/^www\./, '') ?? domainOf(str(d.url))
      if (counters.sources === 1) return { group: 'source-first', text: domain ? `${domain} trouvé` : 'Première source trouvée', notable: true }
      return { group: 'sources', text: plural(counters.sources, 'source trouvée', 'sources trouvées') }
    }
    case 'document_stored': {
      counters.pages += 1
      if (counters.pages === 1) {
        const domain = domainOf(str(d.url) ?? event.message.match(/https?:\/\/\S+/)?.[0])
        return { group: 'page-first', text: domain ? `Lecture de ${domain}` : 'Lecture de vos pages', notable: true }
      }
      return { group: 'pages', text: plural(counters.pages, 'page lue', 'pages lues') }
    }
    case 'facts_extracted': {
      if (event.node === 'consolidation') {
        const unique = num(d.unique_facts) ?? num(d.facts)
        return unique !== null ? { group: 'facts-total', text: plural(unique, 'information relevée', 'informations relevées'), notable: true } : null
      }
      if (event.node === 'gap_filler') return { group: 'facts-gaps', text: 'Comblement des manques' }
      return { group: 'facts', text: 'Lecture des détails' }
    }
    case 'artifact_created': {
      const type = str(d.type) ?? event.artifact_ref?.split(':')[0] ?? ''
      if (type === 'app_blueprint') {
        const count = context.sectionCount
        return { group: 'blueprint', text: count ? plural(count, 'rubrique prévue', 'rubriques prévues') : 'Rubriques prévues', notable: true }
      }
      const text = ARTIFACT_LINES[type]
      return text ? { group: `artifact-${type}`, text, notable: true } : null
    }
    case 'decision_explained': {
      const score = num(d.readiness_score)
      if (score !== null) return { group: 'quality', text: `Score qualité : ${score}/100`, notable: true }
      if (event.node === 'sync_planner') {
        const changes = (num(d.create) ?? 0) + (num(d.update) ?? 0) + (num(d.manual) ?? 0)
        return changes > 0 ? { group: 'plan', text: plural(changes, 'modification préparée', 'modifications préparées'), notable: true } : null
      }
      return null
    }
    case 'review_required':
      return { group: 'review', text: 'En attente de validation', notable: true }
    case 'review_resolved':
      return { group: 'review-done', text: str(d.decision) === 'approved' ? 'Validé' : 'Vérifié', notable: true }
    case 'sync_operation':
      return syncEntry(event, context, counters)
    case 'preview_updated':
      return { group: 'preview', text: 'Aperçu capturé' }
    case 'run_completed':
      return { group: 'end', text: 'Terminé', notable: true }
    case 'run_failed':
      return { group: 'end', text: 'Arrêté', notable: true }
    default:
      return null
  }
}

/**
 * Lignes de log d'une suite d'événements (ordre de seq). Une ligne par événement retenu, sauf regroupement :
 * une entrée du même groupe que la ligne précédente la met à jour ; un texte identique à l'une des 3 dernières
 * lignes n'est pas répété.
 */
export function liveLogLines(events: readonly WorkflowEvent[], context: LiveLogContext = {}): LiveLogLine[] {
  const lines: (LiveLogLine & { group: string })[] = []
  const counters: Counters = { sources: 0, pages: 0, contents: 0 }
  const seen = new Set<number>()
  for (const event of events) {
    // rejeu après coupure : un même événement peut arriver deux fois
    if (seen.has(event.seq)) continue
    seen.add(event.seq)
    const entry = entryOf(event, context, counters)
    if (!entry) continue
    const last = lines.at(-1)
    if (last && last.group === entry.group) {
      last.text = entry.text
      last.seq = event.seq
      continue
    }
    if (lines.slice(-3).some((line) => line.text === entry.text)) continue
    lines.push({ key: `log-${event.seq}`, text: entry.text, seq: event.seq, notable: entry.notable ?? false, group: entry.group })
  }
  return lines.map(({ group: _group, ...line }) => line)
}

/** Nom compréhensible de chaque étape longue (jamais le nom technique du nœud). Absent : pas de chronomètre. */
export const STAGE_LABELS: Record<string, string> = {
  intake: 'Lecture de vos réponses',
  goodbarber_capabilities: 'Vérification de GoodBarber',
  source_discovery: 'Recherche en ligne',
  crawl_plan: 'Choix des pages à lire',
  crawl: 'Lecture de vos pages',
  mechanical_extraction: 'Extraction des détails',
  brand_extraction: 'Choix de vos couleurs',
  semantic_extraction: 'Extraction des détails',
  consolidation: 'Tri des détails',
  gap_filler: 'Comblement des manques',
  business_dna: 'Compréhension de votre activité',
  mobile_strategy: 'Plan de votre app',
  content_architecture: 'Organisation de vos contenus',
  app_architect: 'Conception de votre app',
  sync_planner: 'Préparation des modifications',
  goodbarber_sync: 'Construction dans GoodBarber',
  qa: 'Contrôle qualité',
  report: 'Finalisation',
}

export interface CurrentStage {
  node: string
  label: string
  /** seq du node_started (clé du chronomètre). */
  seq: number
  /** Heure du node_started (ISO, horloge du backend). */
  startedAt: string
}

/**
 * Étape en cours : le node_started le plus récent encore ouvert (sans node_completed / node_failed ensuite) et
 * doté d'un nom client. Aucune étape une fois le run terminé, ni pendant une validation (attente du client).
 */
export function currentStage(events: readonly WorkflowEvent[]): CurrentStage | null {
  const open = new Map<string, WorkflowEvent>()
  for (const event of events) {
    if (event.type === 'run_completed' || event.type === 'run_failed') return null
    if (event.type === 'node_started') open.set(event.node, event)
    else if (event.type === 'node_completed' || event.type === 'node_failed' || event.type === 'review_required') open.delete(event.node)
  }
  let latest: WorkflowEvent | null = null
  for (const event of open.values()) {
    if (!STAGE_LABELS[event.node]) continue
    if (!latest || event.seq > latest.seq) latest = event
  }
  return latest ? { node: latest.node, label: STAGE_LABELS[latest.node], seq: latest.seq, startedAt: latest.ts } : null
}

/** Durée écoulée « m:ss » (heures : « h:mm:ss »), jamais négative. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const s = String(total % 60).padStart(2, '0')
  const minutes = Math.floor(total / 60)
  if (minutes < 60) return `${minutes}:${s}`
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${s}`
}

/**
 * Rythme d'affichage des lignes (ms entre deux lignes). Mode API : 0 (chaque ligne dès son événement, règle de
 * P10F). Mode Exemples : `demoGapMs` divisé par la vitesse de rejeu ; instantané : 0.
 * Modifiable par les tests.
 */
export const LIVE_LOG_PACING = {
  demoGapMs: 600,
  /** Délai minimal entre deux annonces aux lecteurs d'écran. */
  announceEveryMs: 5000,
  /** Le chronomètre n'apparaît qu'après ce délai (pas de clignotement des étapes très courtes). */
  timerAfterMs: 1000,
}

export function logGapMs(demo: boolean, speed: 1 | 4 | 'instant' | undefined): number {
  if (!demo || speed === 'instant') return 0
  return LIVE_LOG_PACING.demoGapMs / (speed === 4 ? 4 : 1)
}
