import { describe, expect, it } from 'vitest'
import { checkContrast, contrastRatio } from '../features/blueprint/contrast'
import { lastPreviewEvent, previewState, safePreviewUrl } from '../features/blueprint/preview'
import { findFontAsset, resolveBlueprint, type InventoryAsset } from '../features/blueprint/resolve'
import { fontStack, resolveTheme, sanitizeFontFamily, themeCssVars } from '../features/blueprint/theme'
import { fixtures } from '../fixtures'
import { DEMO_RUN_SCENARIO } from '../fixtures/scenarios/demoRun'
import type { AppBlueprint, AssetInventory, ContentPackage } from '../types/generated'

const clone = <T,>(value: T): T => structuredClone(value)

function resolveFixtures(changes: { blueprint?: AppBlueprint; content?: ContentPackage | null; assets?: AssetInventory | null } = {}) {
  return resolveBlueprint({
    blueprint: changes.blueprint ?? fixtures.appBlueprint,
    contentPackage: changes.content === undefined ? fixtures.contentPackage : changes.content,
    assetInventory: changes.assets === undefined ? fixtures.assetInventory : changes.assets,
    sourceRegistry: fixtures.sourceRegistry,
  })
}

describe('resolveBlueprint', () => {
  it('résout les références de contenu et d’asset de la fixture, sans écart', () => {
    const app = resolveFixtures()
    expect(app.problems).toEqual([])
    const rooms = app.sectionsById.get('sec_rooms')!
    expect(rooms.contents).toHaveLength(1)
    const [room] = rooms.contents
    expect(room.status).toBe('found')
    if (room.status === 'found') {
      expect(room.item.title).toBe('Chambre familiale')
      expect(room.origin).toBe('adapted')
    }
    expect(app.home.hero).toMatchObject({ ref: 'asset_hero', status: 'available', alt: "Vue sur le golfe d'Ajaccio" })
    expect(app.identity.logo).toMatchObject({ ref: 'asset_logo', status: 'available' })
    // l'origine de chaque contenu est conservée
    const welcome = app.home.homeSection!.contents[0]
    expect(welcome.status === 'found' && welcome.origin).toBe('generated_proposal')
  })

  it('trie la navigation par `order` et la rubrique open data garde sa source', () => {
    const blueprint = clone(fixtures.appBlueprint)
    blueprint.navigation.items.reverse()
    const app = resolveFixtures({ blueprint })
    expect(app.navigation.items.map((item) => item.order)).toEqual([1, 2, 3, 4])
    expect(app.sectionsById.get('sec_discover')!.openDataSource).toMatchObject({
      sourceId: 'src_od_classement',
      displayName: 'Hébergements collectifs classés en France',
      domain: 'data.corsica',
    })
  })

  it('une référence manquante devient un emplacement « manquant » et un problème, sans plantage', () => {
    const blueprint = clone(fixtures.appBlueprint)
    blueprint.sections[1].content_refs = ['cnt_room_family', 'cnt_inexistant']
    blueprint.home.hero_asset_ref = 'asset_inexistant'
    blueprint.navigation.items.push({ label: 'Fantôme', section_ref: 'sec_fantome', order: 9 })
    const app = resolveFixtures({ blueprint })
    expect(app.sectionsById.get('sec_rooms')!.contents.map((content) => content.status)).toEqual(['found', 'missing'])
    expect(app.home.hero).toEqual({ ref: 'asset_inexistant', status: 'missing' })
    expect(app.navigation.items.at(-1)).toMatchObject({ sectionId: 'sec_fantome', exists: false })
    expect(app.problems.map((problem) => [problem.code, problem.ref])).toEqual(
      expect.arrayContaining([
        ['missing_content', 'cnt_inexistant'],
        ['missing_asset', 'asset_inexistant'],
        ['missing_section', 'sec_fantome'],
      ]),
    )
  })

  it.each(['unknown', 'restricted', 'not_reusable'] as const)('un asset `%s` est masqué (bloqué) et signalé', (reuse) => {
    const assets = clone(fixtures.assetInventory)
    assets.assets[1].reuse_status = reuse
    const app = resolveFixtures({ assets })
    expect(app.home.hero).toMatchObject({ ref: 'asset_hero', status: 'blocked', reuseStatus: reuse })
    expect(app.problems).toEqual([expect.objectContaining({ code: 'asset_not_reusable', ref: 'asset_hero' })])
  })

  it('content-package ou inventaire absent : un seul problème chacun, références visibles comme manquantes', () => {
    const app = resolveFixtures({ content: null, assets: null })
    expect(app.problems.map((problem) => problem.code)).toEqual(['content_package_unavailable', 'asset_inventory_unavailable'])
    expect(app.sectionsById.get('sec_contact')!.contents[0]).toEqual({ ref: 'cnt_contact', status: 'missing' })
    expect(app.home.hero).toEqual({ ref: 'asset_hero', status: 'missing' })
  })

  it('motif `unknown` → barre d’onglets, signalé ; type `other` → page de détail, signalé', () => {
    const blueprint = clone(fixtures.appBlueprint)
    blueprint.navigation.pattern = 'unknown'
    blueprint.sections[3].section_type = 'other'
    blueprint.sections[3].layout_hint = 'cards'
    const app = resolveFixtures({ blueprint })
    expect(app.navigation.pattern).toBe('tab_bar')
    const contact = app.sectionsById.get('sec_contact')!
    expect(contact.layout).toBe('detail_page')
    expect(contact.fallback).toBe(true)
    expect(app.problems.map((problem) => problem.code)).toEqual(expect.arrayContaining(['unknown_navigation_pattern', 'fallback_renderer']))
  })

  it('layout_hint d’abord, sinon mise en page par défaut du type', () => {
    const blueprint = clone(fixtures.appBlueprint)
    delete blueprint.sections[1].layout_hint
    blueprint.sections[2].layout_hint = 'unknown'
    const app = resolveFixtures({ blueprint })
    expect(app.sectionsById.get('sec_rooms')!.layout).toBe('cards') // rooms_accommodation → cards
    expect(app.sectionsById.get('sec_discover')!.layout).toBe('map') // open_data_discovery → map
    expect(app.sectionsById.get('sec_contact')!.layout).toBe('detail_page') // layout_hint fourni
  })

  it('bouton d’accueil : URL affichable, ou rubrique dont l’existence est vérifiée', () => {
    expect(resolveFixtures().home.cta).toEqual({ kind: 'url', label: 'Réserver', url: 'https://jardins-du-golfe.example/reserver' })
    const blueprint = clone(fixtures.appBlueprint)
    blueprint.home.primary_cta = { label: 'Voir', target: 'sec_absente' }
    const app = resolveFixtures({ blueprint })
    expect(app.home.cta).toEqual({ kind: 'section', label: 'Voir', sectionId: 'sec_absente', exists: false })
    expect(app.problems.map((problem) => problem.code)).toContain('cta_target_missing')
  })
})

describe('thème et contrastes', () => {
  it('ratios WCAG connus', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1)
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5)
    expect(checkContrast('t', ['a', '#777777'], ['b', '#FFFFFF']).passesAA).toBe(false) // 4,48:1
  })

  it('thème de la fixture : AA respecté, secours de police lu dans la charte', () => {
    const theme = resolveTheme(fixtures.appBlueprint.theme, fixtures.brandDesign)
    expect(theme.contrast.every((check) => check.passesAA)).toBe(true)
    expect(theme.fonts.heading).toEqual({ family: 'Playfair Display', fallback: 'serif', fallbackSource: 'brand_design' })
    expect(theme.fonts.body).toEqual({ family: 'Lato', fallback: 'sans-serif', fallbackSource: 'brand_design' })
    expect(theme.radius.card).toBe('6px')
  })

  it('un thème à faible contraste est détecté (texte/fond et texte/primaire)', () => {
    const blueprint = clone(fixtures.appBlueprint)
    blueprint.theme.colors = { primary: '#DDDDDD', background: '#FFFFFF', text: '#BBBBBB' }
    const theme = resolveTheme(blueprint.theme)
    const failing = theme.contrast.filter((check) => !check.passesAA).map((check) => check.label)
    expect(failing).toEqual(['texte / fond', 'texte / primaire'])
  })

  it('variables CSS : rôles requis, rôles supplémentaires, polices ; valeurs non hexadécimales écartées', () => {
    const blueprint = clone(fixtures.appBlueprint)
    blueprint.theme.colors = { ...blueprint.theme.colors, secondary: '#123456', 'bad;role': 'red; background:url(x)' }
    const theme = resolveTheme(blueprint.theme, fixtures.brandDesign)
    const vars = themeCssVars(theme, { heading: 'bp-font-asset_f1' })
    expect(vars['--bp-primary']).toBe('#1F5E4B')
    expect(vars['--bp-on-primary']).toBe('#FFFFFF')
    expect(vars['--bp-color-secondary']).toBe('#123456')
    expect(Object.values(vars).join(' ')).not.toContain('url(')
    expect(vars['--bp-font-heading']).toBe('"bp-font-asset_f1", "Playfair Display", serif')
    expect(vars['--bp-font-body']).toBe('"Lato", sans-serif')
    expect(theme.problems).toEqual([expect.objectContaining({ code: 'invalid_color' })])
  })

  it('nom de police assaini (pas d’injection CSS)', () => {
    expect(sanitizeFontFamily('Evil"; } body { color: red')).toBe('Evil  body  color red')
    expect(fontStack({ family: 'Lato"', fallback: 'serif', fallbackSource: 'default' })).toBe('"Lato", serif')
  })

  it('essai A3 : asset de police trouvé par son nom de fichier, seulement s’il est téléchargé et publiable', () => {
    const font: InventoryAsset = {
      ...clone(fixtures.assetInventory.assets[0]),
      asset_id: 'asset_font_lato',
      asset_type: 'font',
      detection_context: { filename: 'Lato-Regular.woff2' },
    }
    const inventory = { ...clone(fixtures.assetInventory), assets: [font] }
    expect(findFontAsset('Lato', inventory)?.asset_id).toBe('asset_font_lato')
    expect(findFontAsset('Playfair Display', inventory)).toBeNull()
    expect(findFontAsset('Lato', { ...inventory, assets: [{ ...font, reuse_status: 'unknown' }] })).toBeNull()
    expect(findFontAsset('Lato', { ...inventory, assets: [{ ...font, download_status: 'referenced_only' }] })).toBeNull()
  })
})

describe('prévisualisation GoodBarber', () => {
  it('aucune information avant preview_updated ; disponible après', () => {
    const index = DEMO_RUN_SCENARIO.findIndex((event) => event.type === 'preview_updated')
    expect(previewState(lastPreviewEvent(DEMO_RUN_SCENARIO.slice(0, index)), fixtures.goodbarberSyncPlan).available).toBe(false)
    const after = previewState(lastPreviewEvent(DEMO_RUN_SCENARIO), fixtures.goodbarberSyncPlan)
    expect(after).toMatchObject({ available: true, url: 'https://preview.example/jardins-du-golfe', screenshotCount: 0, syncStatus: 'approved' })
  })

  it('section preview du plan seule : disponible (captures)', () => {
    const plan = { ...clone(fixtures.goodbarberSyncPlan), preview: { preview_url: null, screenshot_paths: ['a.png', 'b.png'], captured_at: '2026-12-10T09:06:14Z' } }
    expect(previewState(null, plan)).toMatchObject({ available: true, url: null, screenshotCount: 2, capturedAt: '2026-12-10T09:06:14Z' })
  })

  it('seules les URL https sont proposées', () => {
    expect(safePreviewUrl('https://mcp.goodbarber.dev/v2/mcp/preview/#t=abc')).toBe('https://mcp.goodbarber.dev/v2/mcp/preview/#t=abc')
    expect(safePreviewUrl('javascript:alert(1)')).toBeNull()
    expect(safePreviewUrl('http://insecure.example/')).toBeNull()
    expect(previewState({ seq: 1, ts: '2026-12-10T09:00:00Z', url: 'javascript:alert(1)', syncPlanRef: null }, null)).toMatchObject({ available: true, url: null, urlRejected: true })
  })
})
