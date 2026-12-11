import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { applyRevealStep, INITIAL_REVEAL, nextRevealStep, stepDelay, type AssemblyData, type Reveal, type RevealGates, type RevealStep } from './assembly'

const CHANNELS: RevealStep['channel'][] = ['sources', 'phone', 'dock']

/**
 * Montre l'assemblage pas à pas (P10F) : chaque canal (sources, téléphone, phrase qui rejoint l'accueil) montre
 * l'élément suivant dès que sa donnée existe, au plus tôt `gapMs` après le précédent du même canal (ou après la
 * durée de maintien de ce qui est affiché). Purement visuel : le run n'est jamais ralenti.
 * `gapMs` = 0 et délais de ASSEMBLY_PACING à 0 : tout est montré aux rendus suivants (tests).
 */
export function useAssemblyReveal(data: AssemblyData, gates: RevealGates, gapMs: number, instant = false): Reveal {
  const [reveal, setReveal] = useState<Reveal>(INITIAL_REVEAL)
  const lastAt = useRef<Record<RevealStep['channel'], number>>({ sources: 0, phone: 0, dock: 0 })
  // dernières données reçues, relues au déclenchement des minuteurs
  const latest = useRef({ data, gates })
  useLayoutEffect(() => {
    latest.current = { data, gates }
  })

  // étapes en attente, résumées : l'effet ne se relance que si elles changent
  const key = CHANNELS.map((channel) => nextRevealStep(reveal, data, gates, channel)?.kind ?? '-').join('|')

  useEffect(() => {
    if (instant) return
    const timers = CHANNELS.flatMap((channel) => {
      const step = nextRevealStep(reveal, latest.current.data, latest.current.gates, channel)
      if (!step) return []
      const wait = Math.max(0, lastAt.current[channel] + stepDelay(step, gapMs) - Date.now())
      return [
        setTimeout(() => {
          lastAt.current[channel] = Date.now()
          // la phrase en grand compte son temps de maintien à partir de son apparition
          if (step.kind === 'headline-big') lastAt.current.dock = Date.now()
          // le relais attend aussi que la phrase posée ait été vue
          if (step.kind === 'headline-docked') lastAt.current.phone = Date.now()
          setReveal((current) => {
            // l'état a pu bouger entre-temps : on n'applique l'étape que si elle est toujours la suivante
            const still = nextRevealStep(current, latest.current.data, latest.current.gates, channel)
            return still && still.kind === step.kind ? applyRevealStep(current, step) : current
          })
        }, wait),
      ]
    })
    return () => timers.forEach(clearTimeout)
  }, [key, gapMs, reveal, instant])

  if (!instant) return reveal
  return { ...INITIAL_REVEAL, palette: 'applied', font: 'applied', headline: 'docked', sections: data.sections.length, handoff: gates.phoneReady }
}
