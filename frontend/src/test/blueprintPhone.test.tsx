import { fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import BlueprintPhone, { type BlueprintPhoneProps } from '../components/phone/BlueprintPhone'
import { PhoneDisplayContext } from '../components/phone/phoneContext'
import { SectionScreen } from '../components/phone/sections/SectionScreen'
import { resolveBlueprint } from '../features/blueprint/resolve'
import { fixtures } from '../fixtures'
import type { AppBlueprint, SectionType } from '../types/generated'
import { renderWithProviders } from './render'

const clone = <T,>(value: T): T => structuredClone(value)

function renderPhone(props: Partial<BlueprintPhoneProps> = {}) {
  return renderWithProviders(
    <BlueprintPhone
      blueprint={fixtures.appBlueprint}
      contentPackage={fixtures.contentPackage}
      assetInventory={fixtures.assetInventory}
      brandDesign={fixtures.brandDesign}
      sourceRegistry={fixtures.sourceRegistry}
      {...props}
    />,
  )
}

const phone = () => screen.getByRole('region', { name: /Aperçu conçu de l’app/ })
const appNav = () => within(phone()).getByRole('navigation', { name: 'Navigation de l’app' })

/** Blueprint de la fixture avec `n` entrées de navigation (rubriques ajoutées si besoin). */
function blueprintWithItems(n: number, pattern: AppBlueprint['navigation']['pattern']): AppBlueprint {
  const blueprint = clone(fixtures.appBlueprint)
  blueprint.navigation.pattern = pattern
  for (let i = blueprint.navigation.items.length + 1; i <= n; i += 1) {
    blueprint.sections.push({ ...clone(blueprint.sections[3]), section_id: `sec_extra${i}`, title: `Rubrique ${i}`, priority: 10 + i })
    blueprint.navigation.items.push({ label: `Rubrique ${i}`, section_ref: `sec_extra${i}`, order: i, icon_keyword: null })
  }
  return blueprint
}

describe('BlueprintPhone sur la fixture app-blueprint', () => {
  it('accueil : titre avec son origine, rubriques mises en avant, bouton d’action affiché sans navigation', () => {
    renderPhone()
    const frame = phone()
    expect(within(frame).getByRole('heading', { name: /Face au golfe d'Ajaccio/ })).toBeInTheDocument()
    expect(within(frame).getAllByRole('img', { name: 'Origine : Adapté' }).length).toBeGreaterThan(0)
    // l'URL du bouton ne quitte jamais le Studio : pas de lien cliquable
    expect(within(frame).getByTestId('cta-url')).toHaveTextContent('Réserver')
    expect(within(frame).getByText('https://jardins-du-golfe.example/reserver')).toBeInTheDocument()
    expect(within(frame).queryAllByRole('link')).toHaveLength(0)
    // image d'en-tête : emplacement neutre en mode Exemples, avec le texte alternatif de l'inventaire
    expect(within(frame).getByRole('img', { name: /Vue sur le golfe d'Ajaccio/ })).toHaveAttribute('data-asset-status', 'available')
  })

  it('la rubrique d’accueil porte la mention « contenu généré à valider » et le badge Généré', () => {
    renderPhone()
    expect(within(phone()).getByTestId('generated-notice')).toHaveTextContent('Contient du contenu généré à valider')
    expect(within(phone()).getAllByRole('img', { name: 'Origine : Généré' }).length).toBeGreaterThan(0)
    expect(within(phone()).getByText('Texte généré par IA, à valider.')).toBeInTheDocument()
  })

  it('navigation : un clic change d’écran, l’onglet actif est marqué', () => {
    renderPhone()
    const rooms = within(appNav()).getByRole('button', { name: 'Chambres' })
    fireEvent.click(rooms)
    expect(rooms).toHaveAttribute('aria-current', 'page')
    expect(within(phone()).getByRole('heading', { name: 'Chambres' })).toBeInTheDocument()
    expect(within(phone()).getByText('dès 140 € / nuit')).toBeInTheDocument()
    expect(within(phone()).queryByTestId('generated-notice')).not.toBeInTheDocument()

    fireEvent.click(within(appNav()).getByRole('button', { name: 'À découvrir' }))
    expect(within(phone()).getByTestId('open-data-source')).toHaveTextContent('Hébergements collectifs classés en France')

    fireEvent.click(within(appNav()).getByRole('button', { name: 'Contact' }))
    expect(within(phone()).getByText('+33495000000')).toBeInTheDocument()
    expect(within(phone()).getByText('Porticcio, 20166')).toBeInTheDocument()

    fireEvent.click(within(appNav()).getByRole('button', { name: 'Accueil' }))
    expect(within(phone()).getByRole('heading', { name: /Face au golfe/ })).toBeInTheDocument()
  })

  it('une rubrique mise en avant à l’accueil ouvre son écran', () => {
    renderPhone()
    const featured = within(phone()).getByRole('region', { name: 'À la une' })
    fireEvent.click(within(featured).getByRole('button', { name: /À découvrir/ }))
    expect(within(phone()).getByRole('heading', { name: 'À découvrir', level: 2 })).toBeInTheDocument()
  })

  it('thème appliqué dans le cadre et pas en dehors', () => {
    renderPhone()
    const scope = screen.getByTestId('phone-theme-scope')
    expect(scope.style.getPropertyValue('--bp-primary')).toBe('#1F5E4B')
    expect(scope.style.getPropertyValue('--bp-background')).toBe('#FAF7F2')
    expect(scope.style.getPropertyValue('--bp-font-heading')).toBe('"Playfair Display", serif')
    expect(scope.style.getPropertyValue('--bp-radius')).toBe('6px')
    // rien sur :root, le body ou l'élément qui contient le cadre
    for (const element of [document.documentElement, document.body, phone().parentElement!]) {
      expect(element.style.getPropertyValue('--bp-primary')).toBe('')
    }
    expect(getComputedStyle(document.documentElement).getPropertyValue('--bp-primary')).toBe('')
    // nom des polices prévues visible
    expect(screen.getByTestId('font-note')).toHaveTextContent('Playfair Display')
    expect(screen.getByTestId('font-note')).toHaveTextContent('secours serif (charte)')
  })

  it('interrupteur « Afficher les origines » (activé par défaut)', () => {
    renderPhone()
    const toggle = screen.getByRole('switch', { name: 'Afficher les origines' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(within(phone()).queryAllByRole('img', { name: /^Origine :/ }).length).toBeGreaterThan(0)
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(within(phone()).queryAllByRole('img', { name: /^Origine :/ })).toHaveLength(0)
  })

  it('« Pourquoi cette rubrique ? » ouvre la justification et ses preuves', async () => {
    renderPhone()
    fireEvent.click(within(appNav()).getByRole('button', { name: 'Chambres' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pourquoi cette rubrique ?' }))
    const dialog = screen.getByRole('dialog', { name: 'Pourquoi « Chambres » ?' })
    expect(within(dialog).getByText('Comparer et réserver')).toBeInTheDocument()
    expect(within(dialog).getByText('Objectif critique : réservation directe')).toBeInTheDocument()
    expect(within(dialog).getByText('contenus du content-package')).toBeInTheDocument()
    expect(within(dialog).getByText('Produits')).toBeInTheDocument() // fallback_section_types
    // preuve fact_* : introuvable dans les données d'exemple → erreur explicite, jamais inventée
    fireEvent.click(within(dialog).getByRole('button', { name: /fact_family_rooms/ }))
    expect(await screen.findByText(/Fait fact_family_rooms introuvable dans les données d’exemple/)).toBeInTheDocument()
  })

  it('une preuve existante s’ouvre avec sa citation', async () => {
    const blueprint = clone(fixtures.appBlueprint)
    blueprint.sections[3].fact_refs = ['fact_stars']
    renderPhone({ blueprint })
    fireEvent.click(within(appNav()).getByRole('button', { name: 'Contact' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pourquoi cette rubrique ?' }))
    fireEvent.click(screen.getByRole('button', { name: /fact_stars/ }))
    expect(await screen.findByText("« Hôtel 3 étoiles face au golfe d'Ajaccio »")).toBeInTheDocument()
  })

  it('tab_bar_with_more : au-delà de 5 entrées, 4 onglets + « Plus » qui liste la suite', () => {
    renderPhone({ blueprint: blueprintWithItems(7, 'tab_bar_with_more') })
    const tabs = within(appNav()).getAllByRole('button')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Accueil', 'Chambres', 'À découvrir', 'Contact', 'Plus'])
    fireEvent.click(within(appNav()).getByRole('button', { name: 'Plus' }))
    const more = within(phone()).getByRole('list', { name: 'Autres rubriques' })
    fireEvent.click(within(more).getByRole('button', { name: 'Rubrique 6' }))
    expect(within(phone()).getByRole('heading', { name: 'Rubrique 6' })).toBeInTheDocument()
    expect(within(appNav()).getByRole('button', { name: 'Plus' })).toHaveAttribute('aria-current', 'page')
  })

  it('tab_bar_with_more : jusqu’à 5 entrées, pas d’onglet « Plus »', () => {
    renderPhone({ blueprint: blueprintWithItems(5, 'tab_bar_with_more') })
    expect(within(appNav()).queryByRole('button', { name: 'Plus' })).not.toBeInTheDocument()
    expect(within(appNav()).getAllByRole('button')).toHaveLength(5)
  })

  it('side_menu : utilisable au clavier (ouverture, choix, Échap)', () => {
    renderPhone({ blueprint: blueprintWithItems(4, 'side_menu') })
    const toggle = within(phone()).getByRole('button', { name: 'Menu' })
    fireEvent.click(toggle)
    const menu = within(phone()).getByRole('navigation', { name: 'Navigation de l’app' })
    expect(within(menu).getByRole('button', { name: 'Accueil' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(within(phone()).queryByRole('navigation', { name: 'Navigation de l’app' })).not.toBeInTheDocument()
    expect(toggle).toHaveFocus()
    fireEvent.click(toggle)
    fireEvent.click(within(phone()).getByRole('button', { name: 'Chambres' }))
    expect(within(phone()).getByRole('heading', { name: 'Chambres' })).toBeInTheDocument()
  })

  it('grid_home : entrées en grille à l’accueil, bouton retour ailleurs', () => {
    renderPhone({ blueprint: blueprintWithItems(4, 'grid_home') })
    const grid = within(phone()).getByRole('navigation', { name: 'Rubriques' })
    fireEvent.click(within(grid).getByRole('button', { name: 'Contact' }))
    expect(within(phone()).getByRole('heading', { name: 'Contact' })).toBeInTheDocument()
    fireEvent.click(within(phone()).getByRole('button', { name: 'Retour à l’accueil' }))
    expect(within(phone()).getByRole('navigation', { name: 'Rubriques' })).toBeInTheDocument()
  })

  it('motif unknown : barre d’onglets et écart signalé', () => {
    renderPhone({ blueprint: blueprintWithItems(4, 'unknown') })
    expect(within(appNav()).getAllByRole('button')).toHaveLength(4)
    expect(screen.getByTestId('phone-problems')).toHaveTextContent('Motif de navigation « unknown »')
  })

  it('contenu manquant et image non réutilisable : emplacements explicites + liste des écarts', () => {
    const blueprint = clone(fixtures.appBlueprint)
    blueprint.sections[1].content_refs = ['cnt_room_family', 'cnt_absent']
    const assets = clone(fixtures.assetInventory)
    assets.assets[1].reuse_status = 'restricted'
    renderPhone({ blueprint, assetInventory: assets })
    expect(within(phone()).getByRole('img', { name: /image non réutilisable sans validation/ })).toHaveAttribute('data-asset-status', 'blocked')
    fireEvent.click(within(appNav()).getByRole('button', { name: 'Chambres' }))
    expect(within(phone()).getByText('cnt_absent').closest('[data-missing-content]')).toHaveTextContent('contenu manquant : cnt_absent')
    const problems = screen.getByTestId('phone-problems')
    expect(problems).toHaveTextContent('Contenu introuvable dans le content-package : cnt_absent.')
    expect(problems).toHaveTextContent('Image asset_hero non réutilisable sans validation')
  })

  it('contraste : rien pour la fixture, indicateur avec les valeurs pour un thème faible', () => {
    const { unmount } = renderPhone()
    expect(screen.queryByTestId('contrast-warning')).not.toBeInTheDocument()
    unmount()
    const blueprint = clone(fixtures.appBlueprint)
    blueprint.theme.colors = { primary: '#DDDDDD', background: '#FFFFFF', text: '#AAAAAA' }
    renderPhone({ blueprint })
    const warning = screen.getByRole('note', { name: 'Contraste insuffisant' })
    expect(warning).toHaveTextContent('texte / fond :')
    expect(warning).toHaveTextContent('2,32:1')
    expect(warning).toHaveTextContent('#AAAAAA sur')
  })
})

describe('chaque SectionType a un rendu', () => {
  const sectionTypes: SectionType[] = JSON.parse(readFileSync(path.resolve(process.cwd(), '../schemas/common.schema.json'), 'utf8')).$defs.SectionType.enum

  it.each(sectionTypes)('%s', (type) => {
    const blueprint = clone(fixtures.appBlueprint)
    const section = { ...blueprint.sections[1], section_type: type, layout_hint: undefined, title: `Rubrique ${type}` }
    blueprint.sections = [section]
    const app = resolveBlueprint({ blueprint, contentPackage: fixtures.contentPackage, assetInventory: fixtures.assetInventory })
    render(
      <PhoneDisplayContext value={{ showOrigins: true, imageSrc: () => null, navigate: () => {}, locale: 'fr', audience: 'studio' }}>
        <SectionScreen section={app.sections[0]} />
      </PhoneDisplayContext>,
    )
    expect(screen.getByRole('heading', { name: `Rubrique ${type}` })).toBeInTheDocument()
    expect(screen.getByText('Chambre familiale')).toBeInTheDocument()
  })
})
