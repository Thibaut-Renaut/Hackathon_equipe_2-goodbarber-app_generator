import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react'

/** D'où viennent les données affichées : l'API du backend ou les fixtures de schemas/examples/valid. */
export type DataSource = 'api' | 'fixtures'

// ADR-089 : la génération passe par le back par défaut ; « Demo data » reste disponible au sélecteur
export const DEFAULT_DATA_SOURCE: DataSource = 'api'
export const DATA_SOURCE_STORAGE_KEY = 'studio.dataSource'

interface DataSourceValue {
  source: DataSource
  setSource: (source: DataSource) => void
}

const DataSourceContext = createContext<DataSourceValue | null>(null)

function readStored(): DataSource {
  try {
    const value = window.localStorage.getItem(DATA_SOURCE_STORAGE_KEY)
    return value === 'api' || value === 'fixtures' ? value : DEFAULT_DATA_SOURCE
  } catch {
    return DEFAULT_DATA_SOURCE
  }
}

/** Préférence d'interface (état local React + localStorage), pas un store global de données. */
export function DataSourceProvider({ children, initial }: { children: ReactNode; initial?: DataSource }) {
  const [source, setSourceState] = useState<DataSource>(() => initial ?? readStored())
  const setSource = useCallback((next: DataSource) => {
    setSourceState(next)
    try {
      window.localStorage.setItem(DATA_SOURCE_STORAGE_KEY, next)
    } catch {
      // stockage indisponible (navigation privée) : la préférence reste en mémoire
    }
  }, [])
  const value = useMemo(() => ({ source, setSource }), [source, setSource])
  return <DataSourceContext value={value}>{children}</DataSourceContext>
}

export function useDataSource(): DataSourceValue {
  const value = use(DataSourceContext)
  if (!value) throw new Error('useDataSource doit être utilisé sous <DataSourceProvider>')
  return value
}
