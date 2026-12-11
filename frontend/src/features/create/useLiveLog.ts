import { useEffect, useRef, useState } from 'react'
import { LIVE_LOG_PACING, type CurrentStage, type LiveLogLine } from './liveLog'

/**
 * File d'affichage des lignes de log (P10I) : avec `gapMs` = 0 (mode API, rejeu instantané), chaque ligne est
 * montrée dès qu'elle existe ; sinon (mode Exemples), une nouvelle ligne au plus toutes les `gapMs`.
 * Une ligne déjà montrée suit les mises à jour de son groupe (« 3 sources found » → « 12 sources found »).
 * Canal indépendant de l'assemblage : rien ici n'attend ni ne retarde le téléphone.
 */
export function useLiveLog(lines: readonly LiveLogLine[], gapMs: number): LiveLogLine[] {
  const [count, setCount] = useState(gapMs > 0 ? Math.min(1, lines.length) : lines.length)
  const shownAt = useRef(0)
  const target = lines.length

  // la première ligne est montrée au montage : elle compte aussi pour l'écart minimal
  useEffect(() => {
    shownAt.current = Date.now()
  }, [])

  useEffect(() => {
    // gapMs = 0 : tout est montré directement (voir le retour), sans file
    if (count >= target || gapMs <= 0) return
    const wait = Math.max(0, shownAt.current + gapMs - Date.now())
    const timer = setTimeout(() => {
      shownAt.current = Date.now()
      setCount((value) => Math.min(target, value + 1))
    }, wait)
    return () => clearTimeout(timer)
  }, [count, target, gapMs])

  return lines.slice(0, gapMs > 0 ? count : target)
}

/**
 * Chronomètre de l'étape en cours : ms écoulées depuis son node_started, null sans étape ouverte.
 * `useEventTime` (mode API) : l'heure du node_started émise par le backend ; sinon (rejeu d'exemple, dont les
 * horodatages sont anciens) : l'heure à laquelle la page a reçu cet événement.
 */
export function useStageTimer(stage: CurrentStage | null, useEventTime: boolean): number | null {
  const seq = stage?.seq ?? null
  // horloge de l'étape : heure de réception (mode Exemples) et heure courante, relevées par minuteur
  const [clock, setClock] = useState<{ seq: number | null; receivedAt: number; now: number }>({ seq: null, receivedAt: 0, now: 0 })

  useEffect(() => {
    if (seq === null) return
    const receivedAt = Date.now()
    const tick = () => setClock({ seq, receivedAt, now: Date.now() })
    const first = setTimeout(tick, 0)
    const timer = setInterval(tick, 1000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [seq])

  if (!stage) return null
  // première mesure pas encore faite : rien d'écoulé à montrer
  if (clock.seq !== seq) return 0
  const eventTime = Date.parse(stage.startedAt)
  const start = useEventTime && Number.isFinite(eventTime) ? eventTime : clock.receivedAt
  return Math.max(0, clock.now - start)
}

/**
 * Texte annoncé aux lecteurs d'écran : la dernière ligne marquante, au plus une fois toutes les
 * `LIVE_LOG_PACING.announceEveryMs` (la plus récente l'emporte à la fin de l'intervalle).
 */
export function useThrottledAnnouncement(text: string | null): string {
  const [announced, setAnnounced] = useState('')
  const lastAt = useRef(0)

  useEffect(() => {
    if (!text || text === announced) return
    const wait = Math.max(0, lastAt.current + LIVE_LOG_PACING.announceEveryMs - Date.now())
    const timer = setTimeout(() => {
      lastAt.current = Date.now()
      setAnnounced(text)
    }, wait)
    return () => clearTimeout(timer)
  }, [text, announced])

  return announced
}
