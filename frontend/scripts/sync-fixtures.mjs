// Copie ../schemas/examples/valid/*.json dans src/fixtures/json/ (copie octet pour octet), puis génère :
// - src/fixtures/typed/<nom>.ts : la fixture en littéral TypeScript, vérifiée par `satisfies <Type>`.
//   (Un import JSON direct élargit les chaînes en `string` et ne pourrait pas satisfaire les enums.)
// - src/fixtures/index.ts : l'objet `fixtures` typé avec les types générés.
// Une fixture qui ne correspond pas à son type fait échouer `tsc` : c'est voulu (écart à signaler,
// ne jamais modifier la fixture ni le schéma ici).
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const SOURCE_DIR = path.resolve(here, '../../schemas/examples/valid')
const FIXTURES_DIR = path.resolve(here, '../src/fixtures')
const JSON_DIR = path.join(FIXTURES_DIR, 'json')
const TYPED_DIR = path.join(FIXTURES_DIR, 'typed')
const TYPES_INDEX = path.resolve(here, '../src/types/generated/index.ts')

const BANNER = '// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures'

const camel = (stem) => stem.replace(/-([a-z])/g, (_, c) => c.toUpperCase())

async function rootTypes() {
  // Relit l'index produit par gen:types : `export type { AppBlueprint } from './app-blueprint'`.
  const index = await readFile(TYPES_INDEX, 'utf8').catch(() => {
    throw new Error('src/types/generated/index.ts absent : lancer `npm run gen:types` avant.')
  })
  return Object.fromEntries([...index.matchAll(/export type \{ (\w+) \} from '\.\/([\w-]+)'/g)].map((m) => [m[2], m[1]]))
}

async function main() {
  const types = await rootTypes()
  const files = (await readdir(SOURCE_DIR)).filter((f) => f.endsWith('.json')).sort()

  await rm(JSON_DIR, { recursive: true, force: true })
  await rm(TYPED_DIR, { recursive: true, force: true })
  await mkdir(JSON_DIR, { recursive: true })
  await mkdir(TYPED_DIR, { recursive: true })

  const entries = []
  for (const file of files) {
    const stem = file.replace(/\.json$/, '')
    const typeName = types[stem]
    if (!typeName) throw new Error(`Fixture ${file} sans schéma/type correspondant`)
    await copyFile(path.join(SOURCE_DIR, file), path.join(JSON_DIR, file))
    const data = JSON.parse(await readFile(path.join(JSON_DIR, file), 'utf8'))
    const literal = JSON.stringify(data, null, 2)
    await writeFile(
      path.join(TYPED_DIR, `${stem}.ts`),
      `${BANNER}\n// Source : schemas/examples/valid/${file}\nimport type { ${typeName} } from '../../types/generated'\n\nexport default ${literal} satisfies ${typeName}\n`,
    )
    entries.push({ stem, typeName, name: camel(stem) })
  }

  const index = [
    BANNER,
    '// Exemples valides de schemas/examples/valid/, typés avec les types générés.',
    `import type { ${entries.map((e) => e.typeName).join(', ')} } from '../types/generated'`,
    ...entries.map((e) => `import ${e.name} from './typed/${e.stem}'`),
    '',
    'export interface Fixtures {',
    ...entries.map((e) => `  ${e.name}: ${e.typeName}`),
    '}',
    '',
    `export const fixtures: Fixtures = { ${entries.map((e) => e.name).join(', ')} }`,
    '',
    'export type FixtureName = keyof Fixtures',
    '',
    '/** Fichier source de chaque fixture (pour le test de synchronisation). */',
    'export const FIXTURE_FILES: Record<FixtureName, string> = {',
    ...entries.map((e) => `  ${e.name}: '${e.stem}.json',`),
    '}',
    '',
  ].join('\n')
  await writeFile(path.join(FIXTURES_DIR, 'index.ts'), index)
  console.log(`sync:fixtures : ${files.length} fixtures -> ${path.relative(process.cwd(), FIXTURES_DIR)}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
