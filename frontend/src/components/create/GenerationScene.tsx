import { AnimatePresence, LayoutGroup, m, useReducedMotion, type Transition } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useArtifactRef } from '../../api/hooks'
import { approveReview } from '../../api/runs'
import { useRecordedRun } from '../../data/recordedRun'
import { useDataSource } from '../../data/DataSourceContext'
import { useRunContext } from '../../data/runContext'
import { findFontAsset, resolveBlueprint, type InventoryAsset } from '../../features/blueprint/resolve'
import { ASSEMBLY_PACING, assemblyData, assemblyImageSlots, MAX_SOURCE_CARDS, type AssemblyImage, nextRevealStep, sourcesSummary, themeSummary, type AssemblyData } from '../../features/create/assembly'
import { CLIENT_STEPS, type ClientProgress } from '../../features/create/clientSteps'
import { clientAssetSrc } from '../../features/create/demoAssets'
import { beatStepIndex, SCENE_PACING, sceneCopy, targetBeat } from '../../features/create/scene'
import { LAYOUT_IDS } from '../../features/create/stage'
import { FlightLayer } from './ImageFlights'
import { useImageFates, type ImageFate } from '../../features/create/imageFlights'
import { useAssemblyReveal } from '../../features/create/useAssemblyReveal'
import { useImageLoads } from '../../features/create/useImageLoads'
import { useLongWait } from '../../features/create/useLongWait'
import { currentStage, liveLogLines, logGapMs } from '../../features/create/liveLog'
import { useLiveLog, useStageTimer } from '../../features/create/useLiveLog'
import { CLIENT_CAPABILITIES, notifyEmailMode, safeHttpsUrl, type DevPreviews } from '../../features/create/capabilities'
import type { ReplaySpeed } from '../../api/events'
import type { WorkflowEvent } from '../../types/generated'
import { AppQrCode } from './AppQrCode'
import { LiveLog } from './LiveLog'
import { NotifyEmail } from './NotifyEmail'
import { usePacedBeats } from '../../features/create/usePacedBeats'
import { DURATION_MS, tween } from '../../features/create/motionTokens'
import type { LiveSource } from '../../features/run/derive'
import type { AppBlueprint, AssetInventory, BrandDesign, ContentPackage, SourceRegistry } from '../../types/generated'
import { useScopedFont } from '../phone/useScopedFont'
import { AssemblyPhone } from './AssemblyPhone'
import { ScoresPanel } from './ScoresPanel'
import { ReviewPanel } from './ReviewPanel'
import { RunDetails } from './RunDetails'

export interface GenerationSceneProps {
  progress: ClientProgress
  sources: readonly LiveSource[]
  blueprint: AppBlueprint | null
  blueprintRef: string | null
  latestArtifacts: Record<string, string>
  /** Nom saisi (ou domaine du site) : nom de l'app dans le header tant que le blueprint n'en donne pas. */
  introName: string | null
  demo: boolean
  runId: string | null
  onRelease: () => void
  previewUrl: string | null
  studioLink: string
  onTryAgain: () => void
  skipAssembly?: boolean
  partialSummary?: boolean
  captureCount?: number
  openReviews?: string[]
  /** Événements du run (P10I : logs simplifiés et chronomètre d'étape). */
  events?: readonly WorkflowEvent[]
  /** Vitesse du rejeu (mode Exemples) : rythme des logs. */
  replaySpeed?: ReplaySpeed
  /** Vérifications de rendu en développement (?capabilities=email, ?qr=…). */
  devPreviews?: DevPreviews
}

const NO_EVENTS: readonly WorkflowEvent[] = []


/** Le BlueprintPhone est chargé une fois (même module que DesignedPreview) : le relais attend son code. */
let blueprintPhoneChunk: Promise<unknown> | null = null
type ChunkState = 'idle' | 'loading' | 'ready' | 'failed'
function useBlueprintPhoneChunk(wanted: boolean): ChunkState {
  const [state, setState] = useState<ChunkState>('idle')
  useEffect(() => {
    if (!wanted || state === 'ready' || state === 'failed') return
    let alive = true
    blueprintPhoneChunk ??= import('../phone/BlueprintPhone')
    blueprintPhoneChunk.then(
      () => alive && setState('ready'),
      () => alive && setState('failed'),
    )
    return () => {
      alive = false
    }
  }, [wanted, state])
  return wanted && state === 'idle' ? 'loading' : state
}

/**
 * Scène de génération (P10E, refondue en P10F « assemblage en direct ») : le téléphone est au centre dès le
 * lancement et l'app s'y assemble avec les vraies données, à chaque événement (sources autour, charte qui glisse
 * dans le téléphone, police, logo, phrase d'accueil, rubriques), puis le BlueprintPhone complet prend le relais.
 * La phrase principale (plus discrète, à gauche) et les 5 points suivent l'avancement réel.
 * Rythme : mode API, aucun ralentissement (600 ms de lisibilité pour la phrase) ; mode Exemples, file de P10E.
 */
export function GenerationScene(props: GenerationSceneProps) {
  const { progress, sources, blueprint, blueprintRef, latestArtifacts, introName, demo, runId, onRelease, previewUrl, studioLink, onTryAgain } = props
  const recording = useRecordedRun()
  const beat = usePacedBeats(targetBeat(progress), 'info', demo ? SCENE_PACING.minBeatMs : SCENE_PACING.liveMinBeatMs, props.skipAssembly)
  const reduce = useReducedMotion() ?? false
  const { source } = useDataSource()
  const { projectId } = useRunContext()

  const failed = beat === 'failed'
  const ready = beat === 'ready'
  const stepIndex = failed ? -1 : beatStepIndex(beat)
  const shownStep = failed ? progress.currentIndex : stepIndex
  const link = demo ? null : previewUrl
  const showSummary = ready || props.partialSummary
  const copy = props.partialSummary
    ? { headline: 'Résumé partiel', secondary: 'Cet enregistrement s’arrête avant la construction de l’app' }
    : ready && recording
      ? { headline: 'Votre app est prête', secondary: 'Génération enregistrée pour ' + (blueprint?.app_identity.name ?? 'cette app') }
      : sceneCopy(beat, progress, { demo, previewAvailable: Boolean(link) })

  // artefacts annoncés (lus seulement après leur artifact_created, à la version annoncée)
  const brand = useArtifactRef<BrandDesign>(latestArtifacts.brand_design ?? null)
  const inventory = useArtifactRef<AssetInventory>(latestArtifacts.asset_inventory ?? null)
  const registry = useArtifactRef<SourceRegistry>(latestArtifacts.source_registry ?? null)
  const content = useArtifactRef<ContentPackage>(latestArtifacts.content_package ?? null)

  // images de l'accueil (P10G) : mêmes emplacements que le BlueprintPhone, résolus comme lui
  const app = useMemo(
    () =>
      blueprint && content.data && inventory.data
        ? resolveBlueprint({ blueprint, contentPackage: content.data, assetInventory: inventory.data, sourceRegistry: registry.data ?? null })
        : null,
    [blueprint, content.data, inventory.data, registry.data],
  )
  const srcOf = useCallback((asset: InventoryAsset) => clientAssetSrc(source, projectId, asset.asset_id), [source, projectId])
  const slots = useMemo(() => {
    const found = assemblyImageSlots(app)
    return found.flatMap((slot) => {
      const src = clientAssetSrc(source, projectId, slot.assetId)
      return src ? [{ ...slot, src }] : []
    })
  }, [app, source, projectId])
  const loads = useImageLoads(useMemo(() => slots.map((slot) => slot.src), [slots]))
  const images: AssemblyImage[] = slots.filter((slot) => loads[slot.src] === 'loaded')
  const imagesKey = images.map((image) => image.key).join('|')
  const imagesSettled = slots.every((slot) => loads[slot.src] !== 'pending')

  const raw = useMemo(
    () =>
      assemblyData({
        sources,
        registry: registry.data ?? null,
        brand: brand.data ?? null,
        blueprint,
        inventory: inventory.data ?? null,
        introName,
        images,
      }),
    // images : relues seulement quand la liste des images chargées change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sources, registry.data, brand.data, blueprint, inventory.data, introName, imagesKey],
  )
  // logo : seulement s'il peut être affiché (servi par le backend) ; sinon le nom reste seul, sans emplacement vide
  // (mode Exemples : logo de démonstration de la fixture, P10G)
  const logoSrc = raw.logo ? clientAssetSrc(source, projectId, raw.logo.asset.asset_id) : null
  const data: AssemblyData = useMemo(() => (logoSrc ? raw : { ...raw, logo: null }), [raw, logoSrc])

  // relais : le BlueprintPhone a tout ce qu'il lit (mêmes requêtes que DesignedPreview, en cache) et son code
  const chunk = useBlueprintPhoneChunk(Boolean(blueprint))
  const loading = [content, brand, inventory, registry].some((resource) => resource.isLoading)
  const phoneReady = Boolean(blueprint && blueprintRef) && chunk === 'ready' && !loading
  // images (P10G) : chacune vole de sa vignette vers la place exacte qu'elle a dans le BlueprintPhone
  const sceneRef = useRef<HTMLElement>(null)
  const fatesState = useState<Record<string, ImageFate>>({})
  const fates = fatesState[0]
  const landed = data.images.findIndex((image) => fates[image.key]?.kind !== 'placed' && fates[image.key]?.kind !== 'skipped')
  const imagesLanded = landed === -1 ? data.images.length : landed
  const gates = { stepIndex, phoneReady, imagesSettled, imagesLanded }
  const reveal = useAssemblyReveal(data, gates, demo ? ASSEMBLY_PACING.demoGapMs : ASSEMBLY_PACING.liveGapMs, props.skipAssembly)
  useImageFates(sceneRef, data.images, reveal.imagesPlaced, reduce, fatesState)
  // la carte de validation (à côté du téléphone) attend la fin de l'assemblage
  // (relais fait, ou plus rien à montrer ni à charger : données absentes, code du BlueprintPhone indisponible)
  const assembling =
    !reveal.handoff &&
    (reveal.imagesPlaced > imagesLanded ||
      nextRevealStep(reveal, data, gates, 'phone') !== null ||
      nextRevealStep(reveal, data, gates, 'dock') !== null ||
      (data.sections.length > 0 && Boolean(blueprint) && (loading || chunk === 'loading')))

  // polices du thème servies par le backend (essai A3), comme le BlueprintPhone : même rendu au relais
  const headingFont = useScopedFont(useMemo(() => (data.theme ? findFontAsset(data.theme.fonts.heading.family, inventory.data) : null), [data.theme, inventory.data]))
  const bodyFont = useScopedFont(useMemo(() => (data.theme ? findFontAsset(data.theme.fonts.body.family, inventory.data) : null), [data.theme, inventory.data]))

  const longWait = useLongWait(!ready && !failed && beat !== 'review')

  // logs simplifiés (P10I) : une ligne par événement réel, canal indépendant de l'assemblage
  const events = props.events ?? NO_EVENTS
  const logLines = useMemo(() => {
    const names = new Map((blueprint?.sections ?? []).map((section) => [section.section_id, section.title]))
    return liveLogLines(events, { sectionName: (id) => names.get(id) ?? null, fontName: blueprint?.theme.fonts.heading ?? null, sectionCount: blueprint?.sections.length ?? null })
  }, [events, blueprint])
  const shownLines = useLiveLog(logLines, props.skipAssembly ? 0 : logGapMs(demo, props.replaySpeed))
  const stage = useMemo(() => currentStage(events), [events])
  const elapsedMs = useStageTimer(ready || failed || beat === 'review' ? null : stage, !demo)
  const email = notifyEmailMode({ demo, enabled: CLIENT_CAPABILITIES.emailWhenReady, devPreview: Boolean(props.devPreviews?.email) })
  // pendant la validation, la carte seule (une seule chose importante à la fois)
  const showEmail = email !== 'hidden' && !showSummary && !failed && beat !== 'review'
  // QR code : un lien réel seulement (aperçu de l'API), ou le lien de vérification en développement
  const qrUrl = props.devPreviews?.qrUrl ?? safeHttpsUrl(link)

  const showSources = !failed && (stepIndex === 1 || stepIndex === 2)
  const visibleSources = data.sources.slice(0, reveal.sources).slice(-MAX_SOURCE_CARDS)
  const summaries = [sourcesSummary(reveal.sources), themeSummary(reveal)].filter(Boolean).join('. ')

  // P10J : durées et courbe des tokens (motionTokens.ts) ; texte en « base », scène et téléphone en « slow »
  const fade: Transition = tween('base', reduce)
  const slow: Transition = tween('slow', reduce)

  return (
    <section ref={sceneRef} className={['gb-scene', ready ? 'is-ready' : '', failed ? 'is-failed' : ''].filter(Boolean).join(' ')} aria-label="Création de votre app" data-beat={beat}>
      <FlightLayer images={data.images} fates={fates} />
      <LayoutGroup>
        <div className={['gb-scene-stage', showSummary ? 'has-scores' : ''].filter(Boolean).join(' ')}>
          <m.div layout="position" transition={slow} className="gb-scene-copy">
            <ProgressDots index={Math.max(0, shownStep)} failed={failed} transition={slow} hidden={showSummary} />
            <div aria-live="polite" aria-atomic="true">
              <div className="gb-scene-stack">
                <AnimatePresence initial={false}>
                  <m.h1
                    key={copy.headline}
                    className="gb-scene-headline"
                    data-testid="scene-headline"
                    // l'ancienne phrase sort vite, la nouvelle entre ensuite : jamais deux phrases lisibles l'une sur l'autre
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0, transition: tween('base', reduce, DURATION_MS.fast) }}
                    exit={{ opacity: 0, y: -8, transition: tween('fast', reduce) }}
                  >
                    {copy.headline}
                  </m.h1>
                </AnimatePresence>
              </div>
              <m.p key={beat} className="gb-scene-secondary" data-testid="scene-secondary"
                initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={tween('base', reduce, DURATION_MS.fast)}>
                {copy.secondary}
              </m.p>
            </div>

            {!showSummary && <LiveLog lines={shownLines} stage={stage} elapsedMs={elapsedMs} />}

            <p className="sr-only" data-testid="assembly-summary">
              {summaries}
            </p>

            {/* sous le texte, posé en absolu (la phrase et les logs ne bougent pas) ; une seule chose à la fois :
                attente longue, ou carte de validation (jamais sur le téléphone que le client valide), et l'e-mail hors validation.
                Sur petit écran, ce bloc passe sous le téléphone (ordre CSS). */}
            {!showSummary && !failed && (
              <div className="gb-scene-below">
                <AnimatePresence>
                  {longWait && (
                    <m.p key="wait" className="gb-scene-wait" data-testid="long-wait" role="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
                      Cela peut prendre quelques minutes. La construction continue, vous pouvez laisser cet onglet ouvert.
                    </m.p>
                  )}
                  {beat === 'review' && progress.waitingReview && !assembling && (
                    <ReviewCard key="review" runId={runId} reviewId={progress.waitingReview.reviewId} demo={demo} onRelease={onRelease} transition={slow} />
                  )}
                </AnimatePresence>
                {/* « prévenez-moi » : mode Exemples, toujours (envoi simulé) ; mode API, derrière CLIENT_CAPABILITIES.emailWhenReady */}
                {showEmail && <NotifyEmail runId={runId} simulated={email === 'simulated'} />}
              </div>
            )}

            <AnimatePresence>
              {showSummary && (
                <m.div key="ready" className="gb-scene-actions" initial={props.skipAssembly ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={tween('base', reduce, DURATION_MS.base)}>
                  {link ? (
                    <a className="gb-next" href={link} target="_blank" rel="noopener noreferrer">
                      Ouvrir mon app dans GoodBarber
                    </a>
                  ) : (
                    <button type="button" className="gb-next" disabled aria-describedby="gb-open-why">
                      Ouvrir mon app dans GoodBarber
                    </button>
                  )}
                  {!link && (
                    <span id="gb-open-why" className="gb-preview-note" hidden={!recording}>
                      {recording ? 'Lien d’aperçu absent de cet enregistrement' : demo ? 'Ceci est un exemple : aucune app réelle n’a été créée' : 'Le lien d’aperçu n’est pas encore disponible'}
                    </span>
                  )}
                  {!props.partialSummary && (recording
                    ? <a className="gb-link" href="?examples=corsica-ferries-final&amp;replay=x4">Revoir l’assemblage</a>
                    : <Link className="gb-link" to={studioLink}>Voir comment elle a été construite</Link>)}
                  {qrUrl && !props.partialSummary && <AppQrCode url={qrUrl} />}
                </m.div>
              )}
              {failed && !props.partialSummary && (
                <m.div key="failed" className="gb-scene-actions" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={fade}>
                  <button type="button" className="gb-next" onClick={onTryAgain}>
                    Réessayer
                  </button>
                  <Link className="gb-link" to={studioLink}>
                    Voir ce qui s’est passé
                  </Link>
                </m.div>
              )}
            </AnimatePresence>
            {showSummary && <ReviewPanel refs={latestArtifacts} blueprint={blueprint} openReviews={props.openReviews} />}
            {/* détails du run dans la colonne de gauche : en s'ouvrant, c'est elle qui défile, jamais le téléphone qui rétrécit */}
            {showSummary && <RunDetails refs={latestArtifacts} blueprint={blueprint} openReviews={props.openReviews} sectionCount={blueprint?.sections.length} captureCount={props.captureCount} />}
          </m.div>

          <m.div layout="position" transition={slow} className="gb-scene-center">
            <AssemblyPhone
              data={data}
              reveal={reveal}
              logoSrc={logoSrc}
              loadedFonts={{ heading: headingFont, body: bodyFont }}
              blueprint={blueprint}
              blueprintRef={blueprintRef}
              latestArtifacts={latestArtifacts}
              highlighted={ready}
              imageSrc={srcOf}
              imageFates={fates}
              unavailable={props.partialSummary}
            />
          </m.div>

          {showSummary ? <ScoresPanel refs={latestArtifacts} immediate={props.skipAssembly} /> : <div className="gb-scene-side" aria-hidden="true">
            <m.ul layout className="gb-scene-sources" data-testid="source-cards">
              <AnimatePresence initial={false} mode="popLayout">
                {showSources &&
                  visibleSources.map((card) => (
                    <m.li
                      key={card.key}
                      layout
                      className="gb-scene-chip"
                      data-testid="source-chip"
                      initial={{ opacity: 0, x: -40, scale: 0.9 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9, transition: tween('base', reduce) }}
                      transition={slow}
                    >
                      <span className="gb-scene-chip-domain">{card.domain}</span>
                      {card.typeLabel && <span className="gb-scene-chip-type">{card.typeLabel}</span>}
                    </m.li>
                  ))}
              </AnimatePresence>
            </m.ul>

            <AnimatePresence>
              {reveal.palette === 'shown' && (
                <m.div key="palette" className="gb-scene-palette" data-testid="palette" exit={{ opacity: 0, transition: tween('base', reduce) }}>
                  {data.swatches.map((swatch, index) => (
                    <m.span
                      key={swatch.role}
                      layoutId={swatch.role === 'background' || swatch.role === 'primary' ? LAYOUT_IDS.swatch(swatch.role) : undefined}
                      className="gb-scene-swatch"
                      data-testid="swatch"
                      data-color={swatch.value}
                      style={{ background: swatch.value, borderRadius: 999 }}
                      initial={{ opacity: 0, scale: 0.4 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, x: -80, scale: 0.3 }}
                      transition={tween('slow', reduce, index * 80)}
                    />
                  ))}
                </m.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {reveal.font === 'shown' && data.fontName && (
                <m.p key="font" className="gb-scene-font" data-testid="font-name" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -60 }} transition={fade}>
                  <span className="gb-scene-font-label">Police</span>
                  <span style={{ fontFamily: data.theme ? `"${data.fontName}", ${data.theme.fonts.heading.fallback}` : undefined }}>{data.fontName}</span>
                </m.p>
              )}
            </AnimatePresence>

            {/* images (P10G) : vignettes à côté du téléphone ; une vignette qui s'envole laisse sa place vide (rien ne bouge) ;
                celles sans place visible dans le téléphone restent jusqu'au relais, puis s'effacent */}
            <AnimatePresence>
              {reveal.imagesShown && !reveal.handoff && (
                <m.ul key="images" className="gb-scene-images" data-testid="image-thumbs" exit={{ opacity: 0, transition: tween('base', reduce) }}>
                  {data.images.map((image, index) => {
                    const gone = fates[image.key] && fates[image.key].kind !== 'skipped'
                    return (
                      <li key={image.key} className="gb-scene-image" style={gone ? { visibility: 'hidden' } : undefined}>
                        <m.img
                          src={image.src}
                          alt=""
                          data-testid="image-thumb"
                          data-image-thumb={image.key}
                          data-asset={image.assetId}
                          data-fate={fates[image.key]?.kind ?? 'waiting'}
                          initial={{ opacity: 0, scale: reduce ? 1 : 0.85 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={tween('slow', reduce, index * 60)}
                        />
                      </li>
                    )
                  })}
                </m.ul>
              )}
            </AnimatePresence>

            {reveal.headline === 'big' && data.headline && (
              <m.p
                layoutId={LAYOUT_IDS.headline}
                className="gb-scene-quote"
                data-testid="big-headline"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={slow}
              >
                {data.headline.quoted ? `“${data.headline.text}”` : data.headline.text}
              </m.p>
            )}
          </div>}
        </div>
      </LayoutGroup>
    </section>
  )
}

/**
 * 5 points au-dessus du titre ; le point courant (allongé, corail) glisse d'un point à l'autre (transform seulement).
 * Vue finale (P10J) : l'étape reste annoncée aux lecteurs d'écran, les points ne sont plus dessinés (doublon de « ready »).
 */
function ProgressDots({ index, failed, transition, hidden = false }: { index: number; failed: boolean; transition: Transition; hidden?: boolean }) {
  const step = CLIENT_STEPS[index] ?? CLIENT_STEPS[0]
  return (
    <div className={hidden ? undefined : 'gb-scene-dots-wrap'}>
      <p className="sr-only" data-testid="scene-step">
        Étape {index + 1} sur {CLIENT_STEPS.length} : {step.label}
        {failed ? ' (arrêtée)' : ''}
      </p>
      {!hidden && <div className={['gb-scene-dots', failed ? 'is-failed' : ''].filter(Boolean).join(' ')} aria-hidden="true">
        {CLIENT_STEPS.map((item, i) => (
          <span key={item.id} className={['gb-scene-dot', i < index ? 'is-done' : ''].filter(Boolean).join(' ')} />
        ))}
        <m.span className="gb-scene-dot-current" initial={false} animate={{ x: index * 20 }} transition={transition} />
      </div>}
    </div>
  )
}

/** Carte de validation (verre dépoli), sous le texte de la scène ; elle reçoit le focus à son apparition. */
function ReviewCard({ runId, reviewId, demo, onRelease, transition }: { runId: string | null; reviewId: string | null; demo: boolean; onRelease: () => void; transition: Transition }) {
  const ref = useRef<HTMLElement>(null)
  const reduce = useReducedMotion() ?? false
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // sans défilement (sur mobile, la carte est sous le téléphone) : l'annonce aria-live suffit aux lecteurs d'écran
    ref.current?.focus({ preventScroll: true })
  }, [])

  const approve = async () => {
    if (demo) {
      onRelease()
      return
    }
    if (!runId) return
    setSending(true)
    setError(null)
    try {
      await approveReview(runId, reviewId)
    } catch {
      setError('Votre réponse n’a pas pu être envoyée. Réessayez.')
    } finally {
      setSending(false)
    }
  }

  return (
    <m.section
      ref={ref}
      tabIndex={-1}
      className="gb-review-card"
      aria-labelledby="gb-review-title"
      aria-describedby="gb-review-text"
      initial={{ opacity: 0, y: -12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, transition: tween('fast', reduce) }}
      transition={transition}
    >
      <h2 className="gb-review-title" id="gb-review-title">
        Votre app est prête à être vérifiée
      </h2>
      <p className="gb-review-text" id="gb-review-text">
        Regardez le téléphone, puis dites-nous si elle vous convient.
      </p>
      {error && (
        <p className="gb-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="gb-next" onClick={() => void approve()} disabled={sending}>
        {sending ? 'Envoi…' : 'C’est bon'}
      </button>
    </m.section>
  )
}
