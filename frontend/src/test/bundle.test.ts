import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(process.cwd(), 'src')
const read = (file: string) => readFileSync(path.join(SRC, file), 'utf8')

/** Imports statiques d'un fichier (hors `import type`). */
const staticImports = (source: string) => [...source.matchAll(/^import (?!type )[^;]*?from '([^']+)'/gm)].map((match) => match[1])

describe('découpage du bundle', () => {
  it('chaque page de src/pages est chargée à la demande (chunk séparé)', () => {
    const pages = readdirSync(path.join(SRC, 'pages')).filter((file) => file.endsWith('.tsx')).map((file) => file.replace(/\.tsx$/, ''))
    const lazyPages = read('app/lazyPages.ts')
    for (const page of pages) expect(lazyPages, page).toContain(`lazy(() => import('../pages/${page}'))`)
  })

  it('aucune page n’est importée statiquement par le socle de l’app', () => {
    for (const file of ['app/routes.tsx', 'app/AppShell.tsx', 'app/lazyPages.ts', 'main.tsx']) {
      expect(staticImports(read(file)).filter((source) => source.includes('/pages/')), file).toEqual([])
    }
  })

  it('le BlueprintPhone est chargé à la demande par la colonne App', () => {
    const column = read('components/studio/AppColumn.tsx')
    expect(column).toContain(`lazy(() => import('../phone/BlueprintPhone'))`)
    expect(staticImports(column).filter((source) => source.includes('phone/'))).toEqual([])
  })
})
