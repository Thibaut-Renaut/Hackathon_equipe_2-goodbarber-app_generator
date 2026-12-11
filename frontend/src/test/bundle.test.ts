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

  it('le BlueprintPhone est chargé à la demande (DesignedPreview, utilisé par la colonne App et /generate)', () => {
    const preview = read('components/phone/DesignedPreview.tsx')
    expect(preview).toContain(`lazy(() => import('./BlueprintPhone'))`)
    expect(staticImports(preview).filter((source) => source.includes('BlueprintPhone'))).toEqual([])
    for (const file of ['components/studio/AppColumn.tsx', 'pages/Generate.tsx']) {
      expect(staticImports(read(file)).filter((source) => source.endsWith('/BlueprintPhone')), file).toEqual([])
    }
  })

  it('motion n’est importé que par la page /generate et ses composants (rien pour / ni le Studio)', () => {
    const files = (dir: string): string[] =>
      readdirSync(path.join(SRC, dir), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? files(path.join(dir, entry.name)) : /\.tsx?$/.test(entry.name) && !dir.startsWith('test') ? [path.join(dir, entry.name).replaceAll('\\', '/')] : [],
      )
    const all = files('.').map((file) => file.replace(/^\.\//, ''))
    const usesMotion = all.filter((file) => staticImports(read(file)).some((source) => source === 'motion' || source.startsWith('motion/')))
    // P10F : téléphone assemblé ; P10G : formulaire en une question à la fois (cylindre, champ), propres à /generate
    expect(usesMotion.sort()).toEqual([
      'components/create/AssemblyPhone.tsx',
      'components/create/CylinderBackground.tsx',
      'components/create/GenerationScene.tsx',
      'components/create/ImageFlights.tsx',
      'components/create/LiveLog.tsx',
      'components/create/OneStepForm.tsx',
      'components/create/ScoresPanel.tsx',
      'components/create/StepInput.tsx',
      'pages/Generate.tsx',
    ])
    const importers = (name: string) => all.filter((file) => staticImports(read(file)).some((source) => source.endsWith(`/${name}`)))
    expect(importers('GenerationScene')).toEqual(['pages/Generate.tsx'])
    expect(importers('OneStepForm')).toEqual(['pages/Generate.tsx'])
    expect(importers('CylinderBackground')).toEqual(['components/create/OneStepForm.tsx'])
    expect(importers('StepInput')).toEqual(['components/create/OneStepForm.tsx'])
    expect(importers('AssemblyPhone')).toEqual(['components/create/GenerationScene.tsx'])
    // métriques de l'app prête (ADR-090) : seulement dans la scène de génération
    // logs simplifiés (P10I) : seulement dans la scène de génération ; uqr (QR code) toujours chargé à la demande
    expect(importers('LiveLog')).toEqual(['components/create/GenerationScene.tsx'])
    expect(all.filter((file) => staticImports(read(file)).includes('uqr'))).toEqual([])
    expect(importers('ScoresPanel')).toEqual(['components/create/GenerationScene.tsx'])
    // cadre de téléphone GoodBarber : seulement le téléphone de la génération ; l'ancien cadre iPhone a disparu
    expect(importers('GbPhoneFrame')).toEqual(['components/create/AssemblyPhone.tsx'])
    expect(importers('DeviceIphone')).toEqual([])
    // grille des sources : seulement dans le récapitulatif final
    expect(importers('SourceGrid')).toEqual(['components/create/ScoresPanel.tsx'])
  })
})
