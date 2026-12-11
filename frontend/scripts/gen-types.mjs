// Génère src/types/generated/*.ts depuis ../schemas/*.schema.json (json-schema-to-typescript).
//
// - common.schema.json  -> common.ts : un type exporté par $defs (ProjectId, Origin, EvidenceRef…).
// - autres schémas      -> <nom>.ts : les $ref vers common.schema.json deviennent des imports de
//   type depuis ./common (aucune duplication des types communs).
// - Le nom du type racine vient de ROOT_TYPES (fichier -> nom), sur le modèle de l'ADR-032 :
//   les `title` des schémas ne sont pas toujours utilisables (ex. run-metrics est accentué).
// Les schémas ne sont jamais modifiés : les transformations se font sur une copie en mémoire.
import { readdir, readFile, mkdir, writeFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from 'json-schema-to-typescript'

const here = path.dirname(fileURLToPath(import.meta.url))
const SCHEMAS_DIR = path.resolve(here, '../../schemas')
const OUT_DIR = path.resolve(here, '../src/types/generated')
const COMMON_FILE = 'common.schema.json'
const COMMON_REF = /^common\.schema\.json#\/\$defs\/([A-Za-z0-9_]+)$/
const LOCAL_REF = /^#\/\$defs\/([A-Za-z0-9_]+)$/

/** Schéma -> nom du type racine. Tout schéma absent de cette table fait échouer la génération. */
const ROOT_TYPES = {
  'agent-result': 'AgentResult',
  'app-blueprint': 'AppBlueprint',
  'asset-inventory': 'AssetInventory',
  'brand-design': 'BrandDesign',
  'business-dna': 'BusinessDna',
  'competitive-intelligence': 'CompetitiveIntelligence',
  'content-package': 'ContentPackage',
  'crawl-report': 'CrawlReport',
  'extraction-batch': 'ExtractionBatch',
  'final-decision-package': 'FinalDecisionPackage',
  'goodbarber-capabilities': 'GoodbarberCapabilities',
  'goodbarber-sync-plan': 'GoodbarberSyncPlan',
  'knowledge-fact': 'KnowledgeFact',
  'mobile-strategy': 'MobileStrategy',
  'project-intake': 'ProjectIntake',
  'qa-report': 'QaReport',
  'run-metrics': 'RunMetrics',
  'source-document': 'SourceDocument',
  'source-registry': 'SourceRegistry',
  'tool-policy': 'ToolPolicy',
  'validation-decision': 'ValidationDecision',
  'workflow-event': 'WorkflowEvent',
}

const BANNER = (source) =>
  `/* eslint-disable */\n// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/${source} : ne pas éditer.\n// Régénérer : npm run gen:types`

const OPTIONS = {
  bannerComment: '',
  additionalProperties: false, // n'ajoute pas d'index signature quand le schéma ne dit rien
  unreachableDefinitions: false,
  strictIndexSignatures: true,
  format: true,
  style: { singleQuote: true, semi: false, printWidth: 110 },
}

/** Remplace (sur une copie) les $ref correspondant à `pattern` par un tsType nommé. */
function replaceRefs(node, pattern, used) {
  if (Array.isArray(node)) return node.map((item) => replaceRefs(item, pattern, used))
  if (!node || typeof node !== 'object') return node
  if (Array.isArray(node.prefixItems)) {
    // Draft 2020-12 -> forme tuple comprise par json-schema-to-typescript (draft-07) :
    // prefixItems + items:false  ==>  items:[...] + additionalItems:false
    const { prefixItems, items, ...rest } = node
    node = { ...rest, items: prefixItems, additionalItems: items === undefined ? true : items }
  }
  if (typeof node.$ref === 'string') {
    const match = pattern.exec(node.$ref)
    if (match) {
      used.add(match[1])
      const { $ref: _ignored, ...rest } = node
      return { ...rest, tsType: match[1] }
    }
  }
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, replaceRefs(value, pattern, used)]))
}

async function genCommon() {
  const schema = JSON.parse(await readFile(path.join(SCHEMAS_DIR, COMMON_FILE), 'utf8'))
  const chunks = []
  for (const [name, def] of Object.entries(schema.$defs)) {
    const resolved = replaceRefs(def, LOCAL_REF, new Set())
    const ts = await compile({ ...resolved, title: name }, name, OPTIONS)
    chunks.push(ts.trim())
  }
  return { names: Object.keys(schema.$defs), code: `${BANNER(COMMON_FILE)}\n\n${chunks.join('\n\n')}\n` }
}

async function genSchema(file, typeName, commonNames) {
  const schema = JSON.parse(await readFile(path.join(SCHEMAS_DIR, file), 'utf8'))
  const used = new Set()
  const resolved = replaceRefs(schema, COMMON_REF, used)
  for (const name of used) {
    if (!commonNames.includes(name)) throw new Error(`${file} : $ref vers un type commun inconnu (${name})`)
  }
  delete resolved.$id // évite toute tentative de résolution distante
  const ts = await compile({ ...resolved, title: typeName }, typeName, { ...OPTIONS, cwd: SCHEMAS_DIR })
  const imports = used.size ? `import type { ${[...used].sort().join(', ')} } from './common'\n\n` : ''
  return `${BANNER(file)}\n\n${imports}${ts.trim()}\n`
}

async function main() {
  const files = (await readdir(SCHEMAS_DIR)).filter((f) => f.endsWith('.schema.json')).sort()
  const missing = files
    .map((f) => f.replace('.schema.json', ''))
    .filter((stem) => stem !== 'common' && !ROOT_TYPES[stem])
  if (missing.length) throw new Error(`Schémas sans nom de type dans ROOT_TYPES : ${missing.join(', ')}`)

  await rm(OUT_DIR, { recursive: true, force: true })
  await mkdir(OUT_DIR, { recursive: true })

  const common = await genCommon()
  await writeFile(path.join(OUT_DIR, 'common.ts'), common.code)

  const exports = [`export type * from './common'`]
  for (const file of files) {
    if (file === COMMON_FILE) continue
    const stem = file.replace('.schema.json', '')
    const typeName = ROOT_TYPES[stem]
    await writeFile(path.join(OUT_DIR, `${stem}.ts`), await genSchema(file, typeName, common.names))
    exports.push(`export type { ${typeName} } from './${stem}'`)
  }
  await writeFile(path.join(OUT_DIR, 'index.ts'), `${BANNER('*.schema.json')}\n\n${exports.join('\n')}\n`)
  console.log(`gen:types : ${files.length} schémas -> ${path.relative(process.cwd(), OUT_DIR)}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
