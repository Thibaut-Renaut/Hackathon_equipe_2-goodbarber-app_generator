/** Mises en forme des contenus structurés du content-package (fonctions pures). */
import type { Money, OpeningHoursSpec } from '../../types/generated'
import type { ContentItem } from './resolve'

/** Texte brut d'un corps : le HTML n'est jamais interprété (balises retirées), le Markdown est montré tel quel. */
export function plainBody(body: string | null | undefined, format: ContentItem['body_format']): string | null {
  if (!body) return null
  if (format === 'html') return body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() || null
  return body
}

export function formatMoney(price: Money | null | undefined, locale: string): string | null {
  if (!price) return null
  try {
    return price.amount.toLocaleString(locale, { style: 'currency', currency: price.currency, maximumFractionDigits: 2 })
  } catch {
    return `${price.amount} ${price.currency}`
  }
}

/** Prix affiché : libellé fourni d'abord, sinon montant mis en forme (+ conditions). */
export function priceText(offer: ContentItem['offer'], locale: string): string | null {
  if (!offer) return null
  if (offer.price_label) return offer.price_label
  const money = formatMoney(offer.price ?? null, locale)
  if (!money) return null
  return offer.price?.conditions ? `${money} (${offer.price.conditions})` : money
}

export function formatEventDate(event: NonNullable<ContentItem['event']>, locale: string): string {
  const start = new Date(event.start)
  if (Number.isNaN(start.getTime())) return event.start
  const day: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }
  const time: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
  const startText = event.all_day ? start.toLocaleDateString(locale, day) : `${start.toLocaleDateString(locale, day)}, ${start.toLocaleTimeString(locale, time)}`
  if (!event.end) return startText
  const end = new Date(event.end)
  if (Number.isNaN(end.getTime())) return startText
  const sameDay = end.toDateString() === start.toDateString()
  const endText = sameDay && !event.all_day ? end.toLocaleTimeString(locale, time) : end.toLocaleDateString(locale, day)
  return `${startText} → ${endText}`
}

const DAYS: Record<OpeningHoursSpec['days'][number], string> = { mo: 'lun.', tu: 'mar.', we: 'mer.', th: 'jeu.', fr: 'ven.', sa: 'sam.', su: 'dim.', ph: 'jours fériés' }

export function formatOpeningHours(spec: OpeningHoursSpec): string {
  return `${spec.days.map((day) => DAYS[day] ?? day).join(', ')} : ${spec.opens}–${spec.closes}${spec.note ? ` (${spec.note})` : ''}`
}

export function formatAddress(address: NonNullable<NonNullable<ContentItem['place']>['address']> | null | undefined): string | null {
  if (!address) return null
  if (address.formatted) return address.formatted
  const parts = [address.street, [address.postal_code, address.city].filter(Boolean).join(' '), address.region, address.country].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : null
}

export type ContactKind = NonNullable<ContentItem['contact_points']>[number]['kind']

export const CONTACT_KIND_LABELS: Record<ContactKind, string> = {
  phone: 'Téléphone',
  email: 'E-mail',
  website: 'Site web',
  facebook: 'Facebook',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  x: 'X',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  whatsapp: 'WhatsApp',
  other: 'Autre',
}

export const SOCIAL_KINDS: ReadonlySet<string> = new Set(['facebook', 'instagram', 'linkedin', 'x', 'tiktok', 'youtube', 'whatsapp'])
