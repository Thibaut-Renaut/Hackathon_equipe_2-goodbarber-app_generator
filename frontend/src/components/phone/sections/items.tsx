import { CalendarBlankIcon, ClockIcon, MapPinIcon, QuotesIcon, TagIcon, WarningIcon } from '@phosphor-icons/react'
import type { ComponentType, ReactNode } from 'react'
import { CONTACT_KIND_LABELS, formatAddress, formatEventDate, formatOpeningHours, plainBody, priceText, SOCIAL_KINDS } from '../../../features/blueprint/format'
import type { ContentItem, ResolvedContent } from '../../../features/blueprint/resolve'
import type { ItemRenderer } from '../../../features/blueprint/sectionSpecs'
import { cn } from '../../ui/cn'
import { OriginMark } from '../OriginMark'
import { PhoneImage } from '../PhoneImage'
import { usePhoneDisplay } from '../phoneContext'

/** Présentation d'un contenu selon la mise en page : ligne, carte, vignette ou page complète. */
export type ItemVariant = 'row' | 'card' | 'tile' | 'full'

interface DetailProps {
  item: ContentItem
  full: boolean
}

/** Emplacement explicite d'une référence de contenu introuvable (jamais comblée). */
export function MissingContent({ contentRef }: { contentRef: string }) {
  const { audience } = usePhoneDisplay()
  if (audience === 'client') return null
  return (
    <div
      data-missing-content={contentRef}
      className="flex items-center gap-2 rounded-(--bp-radius) border border-dashed border-current/40 px-3 py-2 text-xs opacity-80"
    >
      <WarningIcon aria-hidden="true" size={16} />
      <span>
        contenu manquant : <span className="font-mono">{contentRef}</span>
      </span>
    </div>
  )
}

function Line({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs">
      {icon && <span aria-hidden="true" className="mt-0.5 shrink-0 opacity-70">{icon}</span>}
      <span className="min-w-0 break-words">{children}</span>
    </p>
  )
}

/** Une URL ne quitte jamais le Studio : elle s'affiche comme un lien, sans navigation. */
export function UrlText({ url }: { url: string }) {
  const { audience } = usePhoneDisplay()
  if (audience === 'client') return null
  return <span className="font-mono text-[11px] break-all underline decoration-dotted underline-offset-2 opacity-80">{url}</span>
}

function EventDetail({ item }: DetailProps) {
  const { locale } = usePhoneDisplay()
  if (!item.event) return null
  return (
    <>
      <Line icon={<CalendarBlankIcon size={14} />}>{formatEventDate(item.event, locale)}</Line>
      {item.event.registration_url && (
        <Line>
          Inscription : <UrlText url={item.event.registration_url} />
        </Line>
      )}
    </>
  )
}

function PlaceDetail({ item, full }: DetailProps) {
  const address = formatAddress(item.place?.address)
  const hours = item.place?.opening_hours ?? []
  return (
    <>
      {address && <Line icon={<MapPinIcon size={14} />}>{address}</Line>}
      {full && hours.map((spec, index) => <Line key={index} icon={<ClockIcon size={14} />}>{formatOpeningHours(spec)}</Line>)}
    </>
  )
}

function OfferDetail({ item, full }: DetailProps) {
  const { locale } = usePhoneDisplay()
  const price = priceText(item.offer, locale)
  return (
    <>
      {price && (
        <p className="flex items-center gap-1.5 text-sm font-semibold text-(--bp-primary)">
          <TagIcon aria-hidden="true" size={14} />
          {price}
        </p>
      )}
      {full && item.offer?.availability && <Line>{item.offer.availability}</Line>}
      {full && item.offer?.booking_url && (
        <Line>
          Réservation : <UrlText url={item.offer.booking_url} />
        </Line>
      )}
    </>
  )
}

function ContactPoints({ item, social }: { item: ContentItem; social?: boolean }) {
  const points = (item.contact_points ?? []).filter((point) => (social ? SOCIAL_KINDS.has(point.kind) : true))
  if (points.length === 0) return null
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-xs">
      {points.map((point, index) => (
        <div key={index} className="contents">
          <dt className="opacity-70">{point.label ?? CONTACT_KIND_LABELS[point.kind]}</dt>
          <dd className="break-all">{point.value}</dd>
        </div>
      ))}
    </dl>
  )
}

const ContactDetail = ({ item, full }: DetailProps) => (
  <>
    <ContactPoints item={item} />
    <PlaceDetail item={item} full={full} />
  </>
)

const OpeningHoursDetail = ({ item }: DetailProps) => <PlaceDetail item={item} full />

const SocialDetail = ({ item }: DetailProps) => (
  <>
    <ContactPoints item={item} social />
    {(item.links ?? []).map((link) => (
      <Line key={link}>
        <UrlText url={link} />
      </Line>
    ))}
  </>
)

const GenericDetail = ({ item, full }: DetailProps) => (
  <>
    <EventDetail item={item} full={full} />
    <PlaceDetail item={item} full={full} />
    {item.offer && <OfferDetail item={item} full={full} />}
  </>
)

/** Rendus spécifiques des contenus (exhaustif sur `ItemRenderer`). FAQ et témoignage changent la forme entière. */
const ITEM_DETAILS: Record<ItemRenderer, ComponentType<DetailProps>> = {
  generic: GenericDetail,
  opening_hours: OpeningHoursDetail,
  contact: ContactDetail,
  offer: ({ item, full }) => (
    <>
      <OfferDetail item={item} full={full} />
      <PlaceDetail item={item} full={full} />
    </>
  ),
  faq: GenericDetail,
  testimonial: GenericDetail,
  social_links: SocialDetail,
}

function Disclosure({ item }: { item: ContentItem }) {
  if (item.origin_type !== 'generated_proposal' || !item.generation_disclosure) return null
  return <p className="text-[11px] italic opacity-75">{item.generation_disclosure}</p>
}

function Title({ item, as: Heading = 'h3', className }: { item: ContentItem; as?: 'h3' | 'h4'; className?: string }) {
  return (
    <Heading className={cn('flex items-start justify-between gap-2 font-(family-name:--bp-font-heading) leading-snug font-semibold', className)}>
      <span className="min-w-0">{item.title}</span>
      <OriginMark origin={item.origin_type} className="shrink-0" />
    </Heading>
  )
}

export interface ContentBlockProps {
  content: ResolvedContent
  renderer: ItemRenderer
  variant: ItemVariant
  /** Asset déjà affiché ailleurs sur l'écran (ex. image d'en-tête de l'accueil) : pas répété. */
  excludeAssetRef?: string | null
}

/** Un contenu du content-package, avec son origine ; une référence manquante reste visible. */
export function ContentBlock({ content, renderer, variant, excludeAssetRef }: ContentBlockProps) {
  if (content.status === 'missing') return <MissingContent contentRef={content.ref} />
  const { item } = content
  const full = variant === 'full'
  const Detail = ITEM_DETAILS[renderer]
  const images = content.images.filter((asset) => asset.ref !== excludeAssetRef)
  const image = images[0] ?? null
  const body = plainBody(item.body, item.body_format)

  if (renderer === 'faq') {
    return (
      <details data-content={item.content_id} className="rounded-(--bp-radius) bg-(--bp-surface) px-3 py-2 shadow-sm" open={full}>
        <summary className="cursor-pointer">
          <Title item={item} as="h4" className="inline-flex w-[calc(100%-1rem)] text-sm" />
        </summary>
        <div className="mt-1.5 flex flex-col gap-1 text-sm">
          {(body ?? item.summary) && <p className="whitespace-pre-line">{body ?? item.summary}</p>}
          <Disclosure item={item} />
        </div>
      </details>
    )
  }

  if (renderer === 'testimonial') {
    return (
      <figure data-content={item.content_id} className="flex h-full flex-col gap-2 rounded-(--bp-radius) bg-(--bp-surface) p-3 shadow-sm">
        <QuotesIcon aria-hidden="true" size={18} className="text-(--bp-primary)" />
        <blockquote className="text-sm whitespace-pre-line italic">{body ?? item.summary ?? item.title}</blockquote>
        <figcaption className="flex items-center justify-between gap-2 text-xs font-semibold">
          {item.title}
          <OriginMark origin={item.origin_type} />
        </figcaption>
        <Disclosure item={item} />
      </figure>
    )
  }

  if (variant === 'tile') {
    return (
      <article data-content={item.content_id} className="flex flex-col gap-1.5">
        {image && <PhoneImage asset={image} aspect="aspect-square" />}
        <Title item={item} as="h4" className="text-xs" />
      </article>
    )
  }

  if (variant === 'row') {
    return (
      <article data-content={item.content_id} className="flex gap-3 border-b border-current/10 py-2.5 last:border-b-0">
        {image && <PhoneImage asset={image} aspect="aspect-square" className="w-16 shrink-0" />}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Title item={item} as="h4" className="text-sm" />
          {item.summary && <p className="line-clamp-2 text-xs opacity-80">{item.summary}</p>}
          <Detail item={item} full={false} />
          <Disclosure item={item} />
        </div>
      </article>
    )
  }

  // card | full
  return (
    <article data-content={item.content_id} className={cn('flex flex-col gap-2', variant === 'card' && 'rounded-(--bp-radius) bg-(--bp-surface) p-3 shadow-sm')}>
      {image && <PhoneImage asset={image} />}
      <Title item={item} className={full ? 'text-lg' : 'text-base'} />
      {item.summary && <p className="text-sm opacity-85">{item.summary}</p>}
      {full && body && body !== item.summary && <p className="text-sm whitespace-pre-line">{body}</p>}
      <Detail item={item} full={full} />
      {full && images.slice(1).map((asset) => <PhoneImage key={asset.ref} asset={asset} />)}
      <Disclosure item={item} />
    </article>
  )
}
