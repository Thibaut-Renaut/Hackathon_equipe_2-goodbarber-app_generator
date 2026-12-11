import { useEffect, useRef, useState } from 'react'

/** Chargement des images de l'assemblage (P10G). Modifiable par les tests. */
export const IMAGE_LOAD = {
  /** Au-delà, une image encore en chargement compte comme absente (l'assemblage ne l'attend plus). */
  timeoutMs: 6000,
}

export type ImageLoadState = 'pending' | 'loaded' | 'failed'

/**
 * Précharge des images et dit lesquelles se sont chargées. Une image en erreur (ou trop lente) est « failed » :
 * elle n'est pas montrée, sans erreur ; l'emplacement garde son cadre avec le texte alternatif.
 */
export function useImageLoads(srcs: readonly string[]): Record<string, ImageLoadState> {
  const [states, setStates] = useState<Record<string, ImageLoadState>>({})
  const started = useRef(new Set<string>())
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  const key = srcs.join('\n')

  useEffect(() => {
    for (const src of key ? key.split('\n') : []) {
      if (started.current.has(src)) continue
      started.current.add(src)
      let settled = false
      const settle = (state: ImageLoadState) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        timers.current.delete(timer)
        setStates((current) => ({ ...current, [src]: state }))
      }
      const timer = setTimeout(() => settle('failed'), IMAGE_LOAD.timeoutMs)
      timers.current.add(timer)
      const image = new Image()
      image.onload = () => settle('loaded')
      image.onerror = () => settle('failed')
      image.src = src
    }
  }, [key])

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

  return Object.fromEntries(srcs.map((src) => [src, states[src] ?? 'pending']))
}
