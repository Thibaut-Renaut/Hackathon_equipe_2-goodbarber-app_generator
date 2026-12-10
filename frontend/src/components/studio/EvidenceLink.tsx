import { FileTextIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { useArtifactRef } from '../../api/hooks'
import { ResourceView } from '../ResourceView'
import { Drawer } from '../ui/Drawer'

/**
 * Lien vers l'artefact (ou la preuve) d'un événement. Pour l'instant : panneau latéral avec le JSON
 * lisible ; les pages dédiées (DNA, Charte…) remplaceront ce panneau quand elles existeront.
 */
export function EvidenceLink({ artifactRef, label }: { artifactRef: string; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-sm font-mono text-2xs text-accent underline underline-offset-2 hover:text-accent-strong"
      >
        <FileTextIcon aria-hidden="true" size={14} weight="bold" />
        {label ?? artifactRef}
        <span className="sr-only"> (ouvrir l’artefact)</span>
      </button>
      {open && <EvidenceDrawer artifactRef={artifactRef} onClose={() => setOpen(false)} />}
    </>
  )
}

function EvidenceDrawer({ artifactRef, onClose }: { artifactRef: string; onClose: () => void }) {
  const artifact = useArtifactRef(artifactRef)
  return (
    <Drawer
      open
      onClose={onClose}
      title={<span className="font-mono text-lg">{artifactRef}</span>}
      description="Artefact versionné, tel qu’enregistré (JSON)."
    >
      <ResourceView resource={artifact} skeletonLines={8}>
        {(data) => (
          <pre className="overflow-x-auto rounded-md border border-line bg-sunken p-4 font-mono text-2xs leading-relaxed whitespace-pre text-ink">
            {JSON.stringify(data, null, 2)}
          </pre>
        )}
      </ResourceView>
    </Drawer>
  )
}
