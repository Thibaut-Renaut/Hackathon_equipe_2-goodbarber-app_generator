import { act, render, screen } from '@testing-library/react'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { OriginBadge } from '../components/OriginBadge'
import { ORIGIN_META, ORIGIN_VALUES } from '../components/origin'

const SCHEMAS_DIR = path.resolve(process.cwd(), '../schemas')

/** Valeurs d'origine lues dans les schémas : $defs Origin/ContentOrigin + toute propriété `origin` à enum. */
function originValuesFromSchemas(): Set<string> {
  const values = new Set<string>()
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node || typeof node !== 'object') return
    const record = node as Record<string, unknown>
    const props = record.properties as Record<string, { enum?: string[] }> | undefined
    if (props?.origin?.enum) props.origin.enum.forEach((v) => values.add(v))
    Object.values(record).forEach(visit)
  }
  for (const file of readdirSync(SCHEMAS_DIR).filter((f) => f.endsWith('.schema.json'))) {
    const schema = JSON.parse(readFileSync(path.join(SCHEMAS_DIR, file), 'utf8'))
    if (file === 'common.schema.json') {
      schema.$defs.Origin.enum.forEach((v: string) => values.add(v))
      schema.$defs.ContentOrigin.enum.forEach((v: string) => values.add(v))
    }
    visit(schema)
  }
  return values
}

describe('OriginBadge', () => {
  it('couvre exactement les valeurs d’origine des schémas', () => {
    expect(new Set(ORIGIN_VALUES)).toEqual(originValuesFromSchemas())
  })

  it.each(ORIGIN_VALUES)('« %s » : libellé français, icône et description', (origin) => {
    const { container } = render(<OriginBadge origin={origin} />)
    const badge = container.querySelector(`[data-origin="${origin}"]`)!
    expect(badge).toHaveTextContent(ORIGIN_META[origin].label)
    expect(badge).toHaveAccessibleName(`Origine : ${ORIGIN_META[origin].label}`)
    expect(badge.querySelector('svg')).not.toBeNull()
    expect(badge).toHaveAccessibleDescription(ORIGIN_META[origin].description)
  })

  it('les libellés sont tous distincts (l’origine ne repose pas sur la couleur)', () => {
    const labels = ORIGIN_VALUES.map((o) => ORIGIN_META[o].label)
    expect(new Set(labels).size).toBe(labels.length)
    const icons = ORIGIN_VALUES.map((o) => ORIGIN_META[o].icon)
    expect(new Set(icons).size).toBe(icons.length)
  })

  it('libellés et infobulles validés par l’équipe', () => {
    expect(Object.fromEntries(ORIGIN_VALUES.map((o) => [o, ORIGIN_META[o].label]))).toEqual({
      observed: 'Observé',
      inferred: 'Inféré',
      user_provided: 'Fourni',
      generated_proposal: 'Généré',
      existing: 'Existant',
      adapted: 'Adapté',
    })
    expect(ORIGIN_META.user_provided.description).toBe('Information fournie par vous.')
    expect(ORIGIN_META.generated_proposal.description).toContain('proposition à valider')
  })

  it('le tooltip s’ouvre au focus clavier', () => {
    render(<OriginBadge origin="generated_proposal" />)
    const tooltip = screen.getByRole('tooltip', { hidden: true })
    expect(tooltip).not.toBeVisible()
    act(() => screen.getByRole('img', { name: 'Origine : Généré' }).focus())
    expect(screen.getByRole('tooltip')).toBeVisible()
  })
})
