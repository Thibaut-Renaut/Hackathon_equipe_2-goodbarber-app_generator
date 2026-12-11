import { useEffect } from 'react'

/** Neutralise l'échelle rem du Studio (agrandie sur écran de projection) et son fond papier, le temps de la page. */
export function useGbRootClass() {
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('gb-create-html')
    return () => root.classList.remove('gb-create-html')
  }, [])
}
