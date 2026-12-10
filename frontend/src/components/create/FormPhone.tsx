import { AnimatePresence, m, useMotionValue, useReducedMotion, useSpring } from 'motion/react'
import { useEffect, useState, type PointerEvent } from 'react'
import { FORM_PHONE } from '../../features/create/stage'
import { SHOWCASE_IDS, showcaseShot } from '../../features/create/showcase'
import { DeviceIphone, IphoneStatusBar } from './DeviceIphone'

/** Captures des aperçus GoodBarber (public/gb-create/previews, ordre fixe de templates.ts). */
const SHOTS = SHOWCASE_IDS.map(showcaseShot)


/** Vrai tant que l'onglet est affiché (le carrousel ne tourne pas en arrière-plan). */
function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden')
  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  return visible
}

/** Pointeur fin avec survol (souris) : seule condition où l'inclinaison est proposée. */
function useFinePointer(): boolean {
  const [fine] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches)
  return fine
}

export interface FormPhoneProps {
  /** Nom saisi (non nettoyé : affiché tel quel, espaces de bord retirés). */
  name: string
  /** Domaine du site saisi, s'il est lisible. */
  domain: string | null
}

/**
 * Téléphone du formulaire (P10F) : un iPhone qui présente les apps GoodBarber (carrousel des captures), puis
 * l'app du client dès qu'un nom est saisi (header GoodBarber avec le nom et le domaine, cartes en squelette).
 * Inclinaison discrète qui suit la souris. Avec `prefers-reduced-motion` : capture fixe, pas d'inclinaison.
 */
export function FormPhone({ name, domain }: FormPhoneProps) {
  const reduce = useReducedMotion() ?? false
  const visible = useDocumentVisible()
  const finePointer = useFinePointer()
  const trimmed = name.trim()
  const personal = trimmed.length > 0
  const [index, setIndex] = useState(0)

  const turning = !personal && !reduce && visible
  useEffect(() => {
    if (!turning) return
    const timer = setInterval(() => setIndex((value) => (value + 1) % SHOTS.length), FORM_PHONE.intervalMs)
    return () => clearInterval(timer)
  }, [turning])

  // inclinaison : ressort sur deux valeurs (transform seulement), retour à plat quand la souris sort
  const tiltEnabled = finePointer && !reduce
  const rotateX = useMotionValue(0)
  const rotateY = useMotionValue(0)
  const springX = useSpring(rotateX, { stiffness: 140, damping: 18, mass: 0.6 })
  const springY = useSpring(rotateY, { stiffness: 140, damping: 18, mass: 0.6 })
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!tiltEnabled || event.pointerType !== 'mouse') return
    const box = event.currentTarget.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) - 0.5
    const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)) - 0.5
    rotateY.set(x * 2 * FORM_PHONE.maxTiltDeg)
    rotateX.set(-y * 2 * FORM_PHONE.maxTiltDeg)
  }
  const onPointerLeave = () => {
    rotateX.set(0)
    rotateY.set(0)
  }

  const prev = (index - 1 + SHOTS.length) % SHOTS.length
  const next = (index + 1) % SHOTS.length
  const fade = reduce ? { duration: 0 } : { duration: 0.8, ease: [0.4, 0, 0.2, 1] as const }

  return (
    <div className="gb-form-phone" data-testid="form-phone" data-mode={personal ? 'name' : 'carousel'} data-tilt={tiltEnabled ? 'on' : 'off'}>
      {/* captures en perspective derrière le téléphone : suggèrent le carrousel, décoratives */}
      <div className="gb-form-phone-side" aria-hidden="true">
        <AnimatePresence initial={false}>
          <SideShot key={`l-${prev}`} src={SHOTS[prev]} side="left" fade={fade} />
        </AnimatePresence>
        <AnimatePresence initial={false}>
          <SideShot key={`r-${next}`} src={SHOTS[next]} side="right" fade={fade} />
        </AnimatePresence>
      </div>

      <div className="gb-form-phone-tilt" onPointerMove={onPointerMove} onPointerLeave={onPointerLeave}>
        <m.div className="gb-form-phone-device" style={tiltEnabled ? { rotateX: springX, rotateY: springY, transformPerspective: 1100 } : undefined}>
          <DeviceIphone>
            <AnimatePresence initial={false}>
              {personal ? (
                <m.div key="name" className="gb-form-phone-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.35 }}>
                  <NameScreen name={trimmed} domain={domain} reduce={reduce} />
                </m.div>
              ) : (
                <m.div key="carousel" className="gb-form-phone-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.35 }}>
                  <IphoneStatusBar background="#fff" />
                  <div className="gb-form-phone-shots">
                    <AnimatePresence initial={false}>
                      <m.img
                        key={index}
                        src={SHOTS[index]}
                        alt=""
                        data-testid="carousel-shot"
                        data-index={index}
                        className="gb-form-phone-shot"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={fade}
                        draggable={false}
                      />
                    </AnimatePresence>
                  </div>
                </m.div>
              )}
            </AnimatePresence>
          </DeviceIphone>
        </m.div>
      </div>
      <p className="sr-only" data-testid="form-phone-summary">
        {personal ? `Your app: ${trimmed}${domain ? `, ${domain}` : ''}` : 'Examples of apps made with GoodBarber'}
      </p>
    </div>
  )
}

function SideShot({ src, side, fade }: { src: string; side: 'left' | 'right'; fade: object }) {
  return (
    <m.img
      src={src}
      alt=""
      className={`gb-form-phone-side-shot is-${side}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={fade}
      draggable={false}
    />
  )
}

/**
 * Écran générique de l'app du client : header aux couleurs GoodBarber avec le nom saisi (chaque nouvelle lettre
 * apparaît en fondu, les autres ne bougent pas : rien ne clignote à la frappe, au collage ou à l'effacement),
 * domaine du site en petit, cartes en squelette neutres (aucun contenu inventé).
 */
function NameScreen({ name, domain, reduce }: { name: string; domain: string | null; reduce: boolean }) {
  // lettres indexées par leur position : seules les positions nouvelles s'animent ; effacer retire sans animation
  const letters = Array.from(name)
  return (
    <div className="gb-name-screen">
      <IphoneStatusBar background="var(--gb-coral)" color="#fff" />
      <div className="gb-name-header">
        <p className="gb-name-title" data-testid="phone-app-name">
          {reduce
            ? name
            : letters.map((letter, i) => (
                <m.span key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
                  {letter}
                </m.span>
              ))}
        </p>
        {domain && (
          <p className="gb-name-domain" data-testid="phone-app-domain">
            {domain}
          </p>
        )}
      </div>
      <div className="gb-name-body" aria-hidden="true">
        <div className="gb-skel gb-skel-hero" />
        <div className="gb-skel gb-skel-line" />
        <div className="gb-skel gb-skel-line is-short" />
        <div className="gb-name-cards">
          <div className="gb-skel gb-skel-card" />
          <div className="gb-skel gb-skel-card" />
        </div>
        <div className="gb-skel gb-skel-card is-wide" />
      </div>
      <div className="gb-name-tabs" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={['gb-name-tab', i === 0 ? 'is-on' : ''].filter(Boolean).join(' ')} />
        ))}
      </div>
    </div>
  )
}
