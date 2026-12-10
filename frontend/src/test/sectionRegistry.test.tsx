import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SECTION_LAYOUTS } from '../components/phone/sections/registry'
import { SECTION_SPECS, SECTION_TYPES } from '../features/blueprint/sectionSpecs'

const SCHEMAS = path.resolve(process.cwd(), '../schemas')
const readSchema = (file: string) => JSON.parse(readFileSync(path.join(SCHEMAS, file), 'utf8'))

describe('registre des rendus de rubriques', () => {
  it('chaque valeur de SectionType (lue dans common.schema.json) a une entrée, et rien d’autre', () => {
    const sectionTypes: string[] = readSchema('common.schema.json').$defs.SectionType.enum
    expect([...SECTION_TYPES].sort()).toEqual([...sectionTypes].sort())
    for (const type of sectionTypes) {
      const spec = SECTION_SPECS[type as keyof typeof SECTION_SPECS]
      expect(spec, type).toBeDefined()
      // la mise en page par défaut a bien un rendu générique
      expect(SECTION_LAYOUTS[spec.defaultLayout], type).toBeDefined()
    }
  })

  it('chaque layout_hint du schéma app-blueprint (hors unknown) a un rendu générique', () => {
    const hints: string[] = readSchema('app-blueprint.schema.json').properties.sections.items.properties.layout_hint.enum
    expect(Object.keys(SECTION_LAYOUTS).sort()).toEqual(hints.filter((hint) => hint !== 'unknown').sort())
  })

  it('seul le type `other` est un repli (page de détail signalée)', () => {
    expect(SECTION_TYPES.filter((type) => SECTION_SPECS[type].fallback)).toEqual(['other'])
  })
})
