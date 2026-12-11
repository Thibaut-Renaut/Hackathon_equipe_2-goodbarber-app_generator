import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { FIXTURE_FILES, fixtures } from '../fixtures'

const SOURCE_DIR = path.resolve(process.cwd(), '../schemas/examples/valid')
const COPY_DIR = path.resolve(process.cwd(), 'src/fixtures/json')

describe('fixtures', () => {
  it('chaque exemple valide est copié et exporté (npm run sync:fixtures à jour)', () => {
    const sources = readdirSync(SOURCE_DIR).filter((f) => f.endsWith('.json')).sort()
    expect(Object.values(FIXTURE_FILES).sort()).toEqual(sources)
    for (const file of sources) {
      expect(readFileSync(path.join(COPY_DIR, file), 'utf8'), file).toBe(readFileSync(path.join(SOURCE_DIR, file), 'utf8'))
    }
  })

  it('les modules typés reproduisent exactement le JSON', () => {
    for (const [name, file] of Object.entries(FIXTURE_FILES)) {
      const json = JSON.parse(readFileSync(path.join(SOURCE_DIR, file), 'utf8'))
      expect(fixtures[name as keyof typeof fixtures], file).toEqual(json)
    }
  })
})
