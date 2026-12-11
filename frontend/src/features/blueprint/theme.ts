/**
 * Thème du blueprint → variables CSS limitées au cadre du téléphone (fonctions pures).
 * Seules les valeurs du blueprint sont utilisées ; les rôles absents reprennent un rôle présent
 * (surface → fond, barre de navigation → fond / texte), jamais une couleur inventée.
 */
import type { AppBlueprint, BrandDesign } from '../../types/generated'
import { checkContrast, isHexColor, type ContrastCheck } from './contrast'
import { ProblemList, type AppProblem } from './problems'

export type BlueprintTheme = AppBlueprint['theme']

export interface ThemeFontInfo {
  /** Nom de la police prévue par le blueprint (affiché dans le Studio). */
  family: string
  /** Famille générique de secours. */
  fallback: string
  /** D'où vient le secours : la charte (mobile_theme.fonts.*.fallback) ou le défaut du Studio. */
  fallbackSource: 'brand_design' | 'default'
}

export interface ResolvedTheme {
  /** Couleurs valides du blueprint, par rôle (primary, background, text, + rôles supplémentaires). */
  colors: Record<string, string>
  /** Couleurs effectivement utilisées par l'aperçu. */
  roles: {
    primary: string
    background: string
    text: string
    onPrimary: string
    surface: string
    navbarBg: string
    navbarText: string
    accent: string
  }
  fonts: { heading: ThemeFontInfo; body: ThemeFontInfo }
  cornerStyle: string | null
  radius: { card: string; control: string }
  contrast: ContrastCheck[]
  problems: AppProblem[]
}

/** Familles génériques CSS acceptées comme police de secours. */
const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-rounded'])
const DEFAULT_FALLBACK = 'sans-serif'

/** Rayons par `corner_style` (valeurs de brand-design : square, slightly_rounded, rounded, pill). */
const CORNERS: Record<string, { card: string; control: string }> = {
  square: { card: '0px', control: '0px' },
  slightly_rounded: { card: '6px', control: '6px' },
  rounded: { card: '14px', control: '14px' },
  pill: { card: '18px', control: '9999px' },
}
const DEFAULT_CORNER = CORNERS.slightly_rounded

/** Nom de police sûr dans une valeur CSS : lettres, chiffres, espaces, tirets, points. */
export function sanitizeFontFamily(name: string): string {
  return name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim()
}

/** Pile CSS : police chargée (si présente), police prévue, puis secours générique. */
export function fontStack(font: ThemeFontInfo, loadedFamily?: string | null): string {
  const names = [loadedFamily, font.family].map((name) => (name ? sanitizeFontFamily(name) : '')).filter(Boolean)
  return [...names.map((name) => `"${name}"`), font.fallback].join(', ')
}

function brandFallback(family: string, brandFont: { family: string; fallback?: string | null } | undefined): ThemeFontInfo {
  const fallback = brandFont?.fallback?.trim().toLowerCase()
  if (brandFont && brandFont.family.trim().toLowerCase() === family.trim().toLowerCase() && fallback && GENERIC_FAMILIES.has(fallback)) {
    return { family, fallback, fallbackSource: 'brand_design' }
  }
  return { family, fallback: DEFAULT_FALLBACK, fallbackSource: 'default' }
}

/** Nom de rôle utilisable dans un nom de variable CSS. */
function roleKey(role: string): string {
  return role.replace(/[^a-z0-9_-]/gi, '').replace(/_/g, '-').toLowerCase()
}

export function resolveTheme(theme: BlueprintTheme, brand?: BrandDesign | null): ResolvedTheme {
  const problems = new ProblemList()
  const colors: Record<string, string> = {}
  for (const [role, value] of Object.entries(theme.colors)) {
    if (isHexColor(value) && roleKey(role)) colors[role] = value
    else problems.add({ code: 'invalid_color', severity: 'warning', ref: `theme.colors.${role}`, message: `Couleur « ${role} » ignorée : valeur non hexadécimale.` })
  }
  // primary, background et text sont requis par le schéma ; une valeur invalide est remplacée par un rôle présent.
  const background = colors.background ?? colors.surface ?? '#FFFFFF'
  const text = colors.text ?? '#000000'
  const primary = colors.primary ?? text
  const roles = {
    primary,
    background,
    text,
    onPrimary: colors.text_on_primary ?? text,
    surface: colors.surface ?? background,
    navbarBg: colors.navbar_bg ?? background,
    navbarText: colors.navbar_text ?? text,
    accent: colors.accent ?? primary,
  }

  const contrast: ContrastCheck[] = [
    checkContrast('texte / fond', ['text', roles.text], ['background', roles.background]),
    checkContrast(colors.text_on_primary ? 'texte sur primaire / primaire' : 'texte / primaire', [colors.text_on_primary ? 'text_on_primary' : 'text', roles.onPrimary], ['primary', roles.primary]),
  ]
  if (colors.navbar_bg || colors.navbar_text) {
    contrast.push(checkContrast('barre de navigation', [colors.navbar_text ? 'navbar_text' : 'text', roles.navbarText], [colors.navbar_bg ? 'navbar_bg' : 'background', roles.navbarBg]))
  }

  const cornerStyle = theme.corner_style ?? null
  let radius = DEFAULT_CORNER
  if (cornerStyle && cornerStyle !== 'unknown') {
    if (CORNERS[cornerStyle]) radius = CORNERS[cornerStyle]
    else problems.add({ code: 'unknown_corner_style', severity: 'info', ref: 'theme.corner_style', message: `Style d’angle « ${cornerStyle} » inconnu : angles légèrement arrondis par défaut.` })
  }

  const brandFonts = brand?.mobile_theme?.fonts
  return {
    colors,
    roles,
    fonts: { heading: brandFallback(theme.fonts.heading, brandFonts?.heading), body: brandFallback(theme.fonts.body, brandFonts?.body) },
    cornerStyle,
    radius,
    contrast,
    problems: problems.toArray(),
  }
}

/** Polices réellement chargées (essai A3), par rôle. */
export interface LoadedFonts {
  heading?: string | null
  body?: string | null
}

/**
 * Variables CSS posées sur le cadre du téléphone UNIQUEMENT (attribut style) : elles ne s'appliquent
 * qu'à ses descendants, rien ne déborde sur le Studio.
 */
export function themeCssVars(theme: ResolvedTheme, loaded: LoadedFonts = {}): Record<string, string> {
  const vars: Record<string, string> = {
    '--bp-primary': theme.roles.primary,
    '--bp-background': theme.roles.background,
    '--bp-text': theme.roles.text,
    '--bp-on-primary': theme.roles.onPrimary,
    '--bp-surface': theme.roles.surface,
    '--bp-navbar-bg': theme.roles.navbarBg,
    '--bp-navbar-text': theme.roles.navbarText,
    '--bp-accent': theme.roles.accent,
    '--bp-font-heading': fontStack(theme.fonts.heading, loaded.heading),
    '--bp-font-body': fontStack(theme.fonts.body, loaded.body),
    '--bp-radius': theme.radius.card,
    '--bp-radius-control': theme.radius.control,
  }
  // rôles supplémentaires présents dans le blueprint (secondary, accent…), exposés tels quels
  for (const [role, value] of Object.entries(theme.colors)) vars[`--bp-color-${roleKey(role)}`] = value
  return vars
}
