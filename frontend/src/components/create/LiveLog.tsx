import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import type { CurrentStage, LiveLogLine } from '../../features/create/liveLog'
import { formatElapsed, LIVE_LOG_PACING } from '../../features/create/liveLog'
import { useThrottledAnnouncement } from '../../features/create/useLiveLog'
import { tween } from '../../features/create/motionTokens'

const HISTORY = 2

/**
 * Logs simplifiés (P10I), sous la phrase principale : la ligne courante (un peu plus marquée) et les 2 précédentes
 * qui s'estompent au-dessus ; en dessous, l'étape en cours et son chronomètre quand rien n'arrive.
 * Hauteur réservée (rien ne bouge dans la colonne). Glissement + fondu ≈ 200 ms ; mouvement réduit : texte remplacé.
 * Lecteurs d'écran : seule une ligne marquante est annoncée, au plus toutes les 5 s.
 */
export function LiveLog({ lines, stage, elapsedMs }: { lines: readonly LiveLogLine[]; stage: CurrentStage | null; elapsedMs: number | null }) {
  const reduce = useReducedMotion() ?? false
  const visible = lines.slice(-(HISTORY + 1))
  const notable = lines.findLast((line) => line.notable)?.text ?? null
  const announced = useThrottledAnnouncement(notable)
  const showTimer = stage !== null && elapsedMs !== null && elapsedMs >= LIVE_LOG_PACING.timerAfterMs
  const move = reduce ? { duration: 0 } : tween('base')

  return (
    <div className="gb-live-log" data-testid="live-log">
      <ol className="gb-live-log-lines" aria-hidden="true">
        <AnimatePresence initial={false} mode="popLayout">
          {visible.map((line, index) => {
            const age = visible.length - 1 - index
            return (
              <m.li
                key={line.key}
                layout={reduce ? false : 'position'}
                className={age === 0 ? 'gb-live-log-line is-current' : 'gb-live-log-line'}
                data-testid={age === 0 ? 'live-log-current' : 'live-log-line'}
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8 }}
                transition={move}
              >
                {line.text}
              </m.li>
            )
          })}
        </AnimatePresence>
      </ol>
      <p className="gb-live-log-stage" data-testid="stage-timer" aria-hidden="true">
        {showTimer ? (
          <>
            {stage.label} · <span className="gb-live-log-time">{formatElapsed(elapsedMs)}</span>
          </>
        ) : null}
      </p>
      <p className="sr-only" aria-live="polite" aria-atomic="true" data-testid="live-log-announce">
        {announced}
      </p>
    </div>
  )
}
