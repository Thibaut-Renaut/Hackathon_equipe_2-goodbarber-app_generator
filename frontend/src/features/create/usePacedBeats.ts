import { useEffect, useRef, useState } from 'react'
import { beatsBetween, SCENE_PACING, type SceneBeat } from './scene'

/**
 * File d'attente d'affichage de la scène : le beat montré ne change jamais plus vite que toutes les `minMs`
 * (mode Exemples : `SCENE_PACING.minBeatMs`, 0,6 s depuis P10I, même en rejeu instantané ; mode API, P10F :
 * `SCENE_PACING.liveMinBeatMs`, 600 ms, simple délai de lisibilité de la phrase). Les étapes sautées par un lot d'événements sont
 * rejouées dans l'ordre ; un échec remplace ce qui reste en file. Purement visuel : le run n'est jamais ralenti.
 */
export function usePacedBeats(target: SceneBeat, initial: SceneBeat = 'info', minMs: number = SCENE_PACING.minBeatMs, instant = false): SceneBeat {
  const [shown, setShown] = useState<SceneBeat>(initial)
  const queue = useRef<SceneBeat[]>([])
  const lastQueued = useRef<SceneBeat>(initial)
  const shownAt = useRef(0)
  const [version, setVersion] = useState(0)

  // le premier beat est montré au montage : il compte aussi pour la durée minimale
  useEffect(() => {
    shownAt.current = Date.now()
  }, [])

  useEffect(() => {
    if (instant || target === lastQueued.current) return
    const added = beatsBetween(lastQueued.current, target)
    queue.current = target === 'failed' ? added : [...queue.current, ...added]
    lastQueued.current = target
    setVersion((value) => value + 1)
  }, [target, instant])

  useEffect(() => {
    if (queue.current.length === 0) return
    const wait = Math.max(0, shownAt.current + minMs - Date.now())
    const timer = setTimeout(() => {
      const next = queue.current.shift()
      if (!next) return
      shownAt.current = Date.now()
      setShown(next)
      setVersion((value) => value + 1)
    }, wait)
    return () => clearTimeout(timer)
  }, [version, minMs])

  return instant ? target : shown
}
