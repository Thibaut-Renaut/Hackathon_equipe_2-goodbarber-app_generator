import { readFileSync } from 'node:fs'
import path from 'node:path'
import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DOCUMENT_TITLES } from '../app/useDocumentTitle'
import { COPY, formatNumber, formatUsd, frenchSpacing, plural } from '../features/create/copy'
import { renderApp } from './render'

/** Tous les textes de COPY (fonctions appelées avec des valeurs d'exemple). */
function allTexts(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function') return allTexts(value(2, 3, 'x', false))
  if (Array.isArray(value)) return value.flatMap(allTexts)
  if (value && typeof value === 'object') return Object.values(value).flatMap(allTexts)
  return []
}

describe('interface en français (P10J)', () => {
  it('index.html : lang="fr" et titre français', () => {
    const html = readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8')
    expect(html).toMatch(/<html lang="fr">/)
    expect(html).toMatch(/<title>Générateur d’app GoodBarber<\/title>/)
  })

  it.each([
    ['/?order=fixed', DOCUMENT_TITLES.templates],
    ['/generate', DOCUMENT_TITLES.generate],
    ['/studio', DOCUMENT_TITLES.studio],
  ])('titre de l’onglet de %s', async (url, title) => {
    renderApp(url)
    await waitFor(() => expect(document.title).toBe(title))
  })

  it('page / : libellés de la version française de GoodBarber', async () => {
    renderApp('/?order=fixed')
    expect(await screen.findByRole('heading', { level: 1, name: 'Quelle app voulez-vous créer ?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tous' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Contenu' })).toBeInTheDocument()
  })

  it('typographie : espace insécable avant « : », fine insécable avant « ? ! ; », guillemets', () => {
    expect(frenchSpacing('Étape 1 : Nom ?')).toBe('Étape 1\u00A0: Nom\u202F?')
    expect(frenchSpacing('« Accueil » !')).toBe('«\u00A0Accueil\u00A0»\u202F!')
    // aucune espace ordinaire avant la ponctuation haute dans les textes de /generate
    for (const text of allTexts(COPY)) expect(text).not.toMatch(/ [?!;:»]|« /)
  })

  it('nombres et montants au format fr-FR', () => {
    expect(formatNumber(1047)).toBe('1\u202F047')
    expect(formatNumber(93.5)).toBe('93,5')
    expect(formatUsd(0.18)).toBe('0,18\u00A0$US')
    expect(plural(1, 'page')).toBe('1 page')
    expect(plural(2, 'page')).toBe('2 pages')
  })
})
