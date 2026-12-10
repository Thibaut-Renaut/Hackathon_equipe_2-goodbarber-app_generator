import {
  EyeIcon,
  LightbulbIcon,
  PencilSimpleLineIcon,
  QuotesIcon,
  SparkleIcon,
  UserCircleIcon,
  type Icon,
} from '@phosphor-icons/react'
import type { ContentOrigin, Origin } from '../types/generated'

/**
 * Toutes les origines possibles d'une information, d'après les schémas :
 * - common.Origin        : observed | inferred | user_provided | generated_proposal
 * - common.ContentOrigin : existing | adapted | generated_proposal
 * - brand-design (couleurs/polices du thème mobile) : observed | adapted | generated_proposal
 * - business-dna (audiences, valeurs)               : observed | inferred
 * Les deux dernières sont des sous-ensembles de l'union : le type les accepte sans redéfinition.
 */
export type OriginValue = Origin | ContentOrigin

export interface OriginMeta {
  /** Libellé court affiché dans le badge. */
  label: string
  /** Explication affichée au survol/focus. */
  description: string
  icon: Icon
  /** Classes Tailwind (texte, fond, bordure) — jamais seul porteur de l'information. */
  className: string
}

/** Record exhaustif : TypeScript échoue si une valeur des schémas n'a pas de présentation. */
export const ORIGIN_META: Record<OriginValue, OriginMeta> = {
  observed: {
    label: 'Observé',
    description: 'Lu dans une source, avec une preuve traçable.',
    icon: EyeIcon,
    className: 'text-origin-observed bg-origin-observed-soft border-origin-observed/35',
  },
  inferred: {
    label: 'Inféré',
    description: 'Déduit par raisonnement à partir de faits observés.',
    icon: LightbulbIcon,
    className: 'text-origin-inferred bg-origin-inferred-soft border-origin-inferred/35',
  },
  user_provided: {
    label: 'Fourni',
    description: 'Information fournie par vous.',
    icon: UserCircleIcon,
    className: 'text-origin-user bg-origin-user-soft border-origin-user/35',
  },
  generated_proposal: {
    label: 'Généré',
    description: 'Contenu nouveau : proposition à valider avant publication.',
    icon: SparkleIcon,
    className: 'text-origin-generated bg-origin-generated-soft border-origin-generated/50 border-dashed',
  },
  existing: {
    label: 'Existant',
    description: 'Contenu repris tel quel depuis les sources.',
    icon: QuotesIcon,
    className: 'text-origin-existing bg-origin-existing-soft border-origin-existing/35',
  },
  adapted: {
    label: 'Adapté',
    description: 'Reformulé à partir des sources.',
    icon: PencilSimpleLineIcon,
    className: 'text-origin-adapted bg-origin-adapted-soft border-origin-adapted/35',
  },
}

export const ORIGIN_VALUES = Object.keys(ORIGIN_META) as OriginValue[]
