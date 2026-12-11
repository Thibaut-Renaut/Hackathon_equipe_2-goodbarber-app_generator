/**
 * Scène animée de /generate (P10E) : ce que la scène montre, en fonctions pures (testées).
 *
 * La table node → étape client reste dans clientSteps.ts (seule source de l'avancement). Ici, on ne fait que
 * traduire l'avancement en « temps » (beats) de la scène : une phrase principale, une ligne secondaire, et
 * l'ordre dans lequel les beats s'enchaînent quand les événements arrivent plus vite que l'affichage.
 *
 * Règle des chiffres (même que P10D) : la ligne secondaire ne reprend que des phrases de `clientProgress`,
 * calculées à partir des événements ; sinon une phrase générale, sans chiffre.
 */
import type { LiveSource } from '../run/derive'
import { CLIENT_STEPS, type ClientProgress, type ClientStepId } from './clientSteps'

/** Un temps de la scène : les 5 étapes client, plus la pause de validation et l'échec. */
export type SceneBeat = ClientStepId | 'review' | 'failed'

/**
 * Durée minimale d'affichage d'une phrase (ms). Modifiable par les tests de page (0 = sans attente).
 * minBeatMs : mode Exemples (file de P10E, ramenée de 1,5 s à 0,6 s en P10I pour un enchaînement vivant) ;
 * liveMinBeatMs : mode API (P10F, délai de lisibilité seulement).
 */
export const SCENE_PACING = { minBeatMs: 600, liveMinBeatMs: 600 }

/** Rang d'un beat dans l'ordre des étapes (la validation fait partie de « Building »). */
export function beatStepIndex(beat: SceneBeat): number {
  if (beat === 'review') return CLIENT_STEPS.findIndex((step) => step.id === 'building')
  if (beat === 'failed') return -1
  return CLIENT_STEPS.findIndex((step) => step.id === beat)
}

/** Beat visé par l'avancement réel du run. */
export function targetBeat(progress: ClientProgress): SceneBeat {
  if (progress.failed) return 'failed'
  if (progress.completed) return 'ready'
  if (progress.waitingReview) return 'review'
  const step = CLIENT_STEPS[progress.currentIndex]?.id ?? 'info'
  // « ready » n'est atteint qu'avec run_completed (traité plus haut)
  return step === 'ready' ? 'building' : step
}

/**
 * Beats à mettre en file pour passer de `from` à `to` : les étapes sautées sont rejouées dans l'ordre
 * (un lot d'événements peut faire passer l'avancement de « Your info » à « Building » d'un coup).
 * L'échec remplace tout ce qui reste à montrer.
 */
export function beatsBetween(from: SceneBeat, to: SceneBeat): SceneBeat[] {
  if (from === to) return []
  if (to === 'failed') return ['failed']
  const start = beatStepIndex(from)
  const end = beatStepIndex(to)
  const skipped = CLIENT_STEPS.slice(Math.max(0, start + 1), Math.max(0, end)).map((step) => step.id as SceneBeat)
  // après la validation, « Building » (opérations réelles) est toujours montré avant la suite
  if (from === 'review' && to !== 'building') skipped.unshift('building')
  return [...skipped, to]
}

export interface SceneCopy {
  headline: string
  secondary: string
}

export interface SceneCopyContext {
  /** Mode Exemples : aucune app réelle n'est créée. */
  demo: boolean
  /** Lien d'aperçu GoodBarber disponible (mode API seulement). */
  previewAvailable: boolean
}

const HEADLINES: Record<SceneBeat, string> = {
  info: 'Nous faisons connaissance',
  research: 'Nous vous cherchons en ligne',
  design: 'Nous concevons votre app',
  building: 'Nous la construisons dans GoodBarber',
  review: 'Découvrez votre app',
  ready: 'Votre app est prête',
  failed: 'Un problème est survenu',
}

const detailsOf = (progress: ClientProgress, id: ClientStepId) => progress.steps.find((step) => step.id === id)?.details ?? []

/** Phrase principale et ligne secondaire d'un beat (chiffres : seulement ceux des événements). */
export function sceneCopy(beat: SceneBeat, progress: ClientProgress, context: SceneCopyContext): SceneCopy {
  const headline = HEADLINES[beat]
  switch (beat) {
    case 'info':
      return { headline, secondary: 'Nous lisons vos réponses' }
    case 'research': {
      // la découverte la plus avancée (faits > pages > sources), hors sources écartées
      const details = detailsOf(progress, 'research').filter((detail) => !detail.startsWith('Nous avons écarté'))
      return { headline, secondary: details.at(-1) ?? 'Nous cherchons votre activité sur le web' }
    }
    case 'design':
      return { headline, secondary: detailsOf(progress, 'design').at(-1) ?? 'Nous choisissons vos couleurs, polices et rubriques' }
    case 'building': {
      const changes = detailsOf(progress, 'building').find((detail) => detail.startsWith('Nous avons fait'))
      return { headline, secondary: changes ?? 'Nous préparons vos rubriques' }
    }
    case 'review':
      return { headline, secondary: 'Rien n’est créé dans GoodBarber sans votre accord' }
    case 'ready':
      return {
        headline,
        secondary: context.demo
          ? 'Ceci est un exemple : aucune app réelle n’a été créée'
          : context.previewAvailable
            ? 'Elle a été créée dans GoodBarber'
            : 'Elle a été créée dans GoodBarber. Le lien d’aperçu n’est pas encore disponible',
      }
    case 'failed':
      return { headline, secondary: 'Nous n’avons pas pu terminer votre app. Rien n’a été publié' }
  }
}

const SOURCE_TYPE_LABELS: Record<string, string> = {
  official_website: 'Votre site web',
  open_data: 'Données ouvertes',
  social: 'Réseaux sociaux',
  social_media: 'Réseaux sociaux',
  directory: 'Annuaire',
  press: 'Presse',
  review_site: 'Avis',
}

export interface SourceChip {
  key: string
  label: string
}

/** Pastilles de l'étape Research : domaines des sources retenues (ou leur type), dans l'ordre de découverte. */
export function sourceChips(sources: readonly LiveSource[], max = 6): SourceChip[] {
  const chips: SourceChip[] = []
  const seen = new Set<string>()
  for (const source of sources) {
    if (source.status === 'rejected') continue
    const label = source.domain?.replace(/^www\./, '') || SOURCE_TYPE_LABELS[source.sourceType ?? ''] || 'Une source à votre sujet'
    if (seen.has(label)) continue
    seen.add(label)
    chips.push({ key: source.key, label })
    if (chips.length >= max) break
  }
  return chips
}

/** Ce que l'on montre en grand à l'étape « Your info » : le nom saisi, sinon le domaine du site. */
export function introName(name: string, website: string | null): string | null {
  const trimmed = name.trim()
  if (trimmed) return trimmed
  if (!website) return null
  try {
    return new URL(website).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}
