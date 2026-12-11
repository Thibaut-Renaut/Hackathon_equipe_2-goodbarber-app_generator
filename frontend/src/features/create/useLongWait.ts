import { useEffect, useState } from 'react'
import { LONG_WAIT } from './stage'

/**
 * Attente longue (P10F) : vrai après `LONG_WAIT.afterMs` (60 s) d'attente active, faux dès que l'attente s'arrête
 * (validation demandée, app prête, échec) ; une nouvelle attente repart de zéro.
 */
export function useLongWait(active: boolean): boolean {
  const [long, setLong] = useState(false)
  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => setLong(true), LONG_WAIT.afterMs)
    return () => {
      clearTimeout(timer)
      setLong(false)
    }
  }, [active])
  return active && long
}
