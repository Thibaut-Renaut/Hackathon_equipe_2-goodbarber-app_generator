import { useEffect, useRef, useState } from 'react'
import { beatsBetween, SCENE_PACING, type SceneBeat } from './scene'

/**
 * File d'attente d'affichage de la scène : le beat montré ne change jamais plus vite que toutes les
 * `SCENE_PACING.minBeatMs` (1,5 s), même en rejeu instantané. Les étapes sautées par un lot d'événements sont
 * rejouées dans l'ordre ; un échec remplace ce qui reste en file. Purement visuel : le run n'est jamais ralenti.
 */
export function usePacedBeats(target: SceneBeat, initial: SceneBeat = 'info'): SceneBeat {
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
    if (target === lastQueued.current) return
    const added = beatsBetween(lastQueued.current, target)
    queue.current = target === 'failed' ? added : [...queue.current, ...added]
    lastQueued.current = target
    setVersion((value) => value + 1)
  }, [target])

  useEffect(() => {
    if (queue.current.length === 0) return
    const wait = Math.max(0, shownAt.current + SCENE_PACING.minBeatMs - Date.now())
    const timer = setTimeout(() => {
      const next = queue.current.shift()
      if (!next) return
      shownAt.current = Date.now()
      setShown(next)
      setVersion((value) => value + 1)
    }, wait)
    return () => clearTimeout(timer)
  }, [version])

  return shown
}
