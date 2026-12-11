/**
 * P10G : formulaire de /generate en une question à la fois (mouvement normal ; le cas réduit est dans
 * liveAssemblyReduced.test.tsx). Entrée = soumission du formulaire du champ (voir generateForm.ts).
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commitLinks, firstInvalidStep, FORM_STEPS, formReady, recapValue, stepAnnouncement, stepError } from '../features/create/steps'
import { ONE_STEP } from '../features/create/stage'
import { DURATION_MS } from '../features/create/motionTokens'
import { answer, DESCRIPTION, field, fillForm, pressEnter, settle, stepTitle } from './generateForm'
import { renderApp, preload } from './render'

// pages et téléphone chargés à la demande : importés avant les tests (voir preload dans render.tsx)
beforeAll(preload.generate)

const announcement = () => screen.getByTestId('step-announcement')
const dot = (name: string | RegExp) => within(screen.getByRole('navigation', { name: 'Étapes du formulaire' })).getByRole('button', { name })
const message = () => screen.getByRole('alert')

/** Mouvement normal (le stub par défaut de setup.ts répond « vrai » aux requêtes sans largeur, réduit compris). */
beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('étapes (fonctions pures)', () => {
  const base = { name: 'Hôtel', description: DESCRIPTION, website: '', references: [] as string[] }

  it('quatre étapes dans l’ordre du formulaire précédent, titres en français', () => {
    expect(FORM_STEPS.map((step) => step.id)).toEqual(['name', 'description', 'website', 'links'])
    expect(stepAnnouncement(1)).toBe('Étape 2 sur 4\u00A0: Parlez-nous de votre activité')
    expect(stepAnnouncement(4)).toBe('Vérifiez vos réponses\u00A0: Prêt à créer votre app\u202F?')
  })

  it('règles : nom demandé, description obligatoire, site facultatif mais valide, liens sans doublon', () => {
    expect(stepError('name', { ...base, name: '  ' })).toBe('Indiquez le nom de votre app ou de votre activité.')
    expect(stepError('description', { ...base, description: 'Too short' })).toMatch(/20 caractères minimum/)
    expect(stepError('website', base)).toBeUndefined()
    expect(stepError('website', { ...base, website: 'pas une url' })).toBe('Saisissez une adresse web valide.')
    expect(stepError('links', { ...base, website: 'hotel.example' }, 'https://hotel.example/')).toBe('Ce lien est déjà dans le formulaire.')
    expect(commitLinks(base, 'a.example, nope b.example')).toEqual({ references: ['https://a.example/', 'https://b.example/'], rest: 'nope', error: 'Saisissez une adresse web valide.' })
    expect(formReady(base)).toBe(true)
    expect(firstInvalidStep({ ...base, description: '' })).toBe(1)
    expect(recapValue('website', { ...base, website: 'https://www.hotel.example/' })).toBe('www.hotel.example')
    expect(recapValue('links', base)).toBe('Aucun')
  })
})

describe('formulaire en une question à la fois', () => {
  it('page centrée : titre = étiquette du champ, cylindre décoratif des 19 captures, plus de téléphone', async () => {
    renderApp('/generate')
    const title = await screen.findByRole('heading', { level: 1, name: 'Comment s’appelle votre app\u202F?' })
    const input = await field('name')
    expect(input).toHaveAttribute('aria-labelledby', title.id)
    expect(input).toHaveFocus()
    const cylinder = screen.getByTestId('cylinder')
    expect(cylinder).toHaveAttribute('aria-hidden', 'true')
    expect(cylinder).toHaveAttribute('data-state', 'running')
    expect(cylinder.querySelectorAll('img')).toHaveLength(19)
    expect(cylinder.querySelector('img')).toHaveAttribute('alt', '')
    expect(screen.queryByTestId('gb-phone-frame')).not.toBeInTheDocument()
    expect(screen.queryByTestId('form-phone')).not.toBeInTheDocument()
    expect(announcement()).toHaveAttribute('aria-live', 'polite')
    expect(announcement()).toHaveTextContent('Étape 1 sur 4 : Comment s’appelle votre app ?')
    expect(screen.getByRole('link', { name: '← Retour aux modèles' })).toHaveAttribute('href', '/')
    expect(screen.queryByText('Données de démo')).not.toBeInTheDocument()
  })

  it('le cylindre s’arrête quand l’onglet est caché', async () => {
    renderApp('/generate')
    await field('name')
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(screen.getByTestId('cylinder')).toHaveAttribute('data-state', 'paused')
    visibility.mockReturnValue('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(screen.getByTestId('cylinder')).toHaveAttribute('data-state', 'running')
  })

  it('exemples propres à l’étape, qui défilent dans le champ vide', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    renderApp('/generate')
    await field('name')
    const placeholder = () => screen.getByTestId('step-placeholder')
    expect(placeholder()).toHaveTextContent('Corsica Ferries')
    act(() => vi.advanceTimersByTime(ONE_STEP.placeholderMs))
    await waitFor(() => expect(placeholder()).toHaveTextContent('Le Petit Café'))
    expect(placeholder().parentElement).toHaveAttribute('aria-hidden', 'true')
    fireEvent.change(await field('name'), { target: { value: 'H' } })
    expect(screen.queryByTestId('step-placeholder')).not.toBeInTheDocument()
  })

  it('Entrée : le texte s’efface (fondu, durée « fast » des tokens, sans canvas), puis la question suivante arrive, annoncée', async () => {
    renderApp('/generate')
    const input = await field('name')
    fireEvent.change(input, { target: { value: 'Hôtel' } })
    pressEnter(input)
    // pendant l'effacement : même question, champ en lecture seule, pas de canvas
    expect(ONE_STEP.leaveMs).toBe(DURATION_MS.fast)
    expect(screen.getByTestId('step-field')).toHaveAttribute('data-leaving', 'true')
    expect(input).toHaveAttribute('readonly')
    expect(document.querySelector('canvas')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Comment s’appelle votre app\u202F?' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Parlez-nous de votre activité' })).toBeInTheDocument()
    expect(screen.getByTestId('step-field')).not.toHaveAttribute('data-leaving')
    expect(await field('description')).toHaveFocus()
    expect(announcement()).toHaveTextContent('Étape 2 sur 4 : Parlez-nous de votre activité')
  })

  it('nom vide : refusé, message sous le champ, le focus reste', async () => {
    renderApp('/generate')
    const input = await field('name')
    pressEnter(input)
    expect(message()).toHaveTextContent('Indiquez le nom de votre app ou de votre activité.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Indiquez le nom de votre app ou de votre activité.')
    expect(input).toHaveFocus()
    expect(screen.getByRole('heading', { level: 1, name: 'Comment s’appelle votre app\u202F?' })).toBeInTheDocument()
    // la saisie efface le message
    fireEvent.change(input, { target: { value: 'H' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['', 'Dites-nous ce que fait votre activité.'],
    ['A small hotel', 'Ajoutez un peu plus de détails (20 caractères minimum).'],
  ])('description «\u00A0%s\u00A0»\u00A0: refusée, pas d’effacement, on reste sur l’étape', async (value, error) => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    const input = await field('description')
    fireEvent.change(input, { target: { value } })
    pressEnter(input)
    expect(message()).toHaveTextContent(error)
    expect(screen.getByTestId('step-field')).not.toHaveAttribute('data-leaving')
    expect(input).toHaveFocus()
    expect(screen.getByRole('heading', { level: 1, name: 'Parlez-nous de votre activité' })).toBeInTheDocument()
    expect(screen.queryByText(/optional/i)).not.toBeInTheDocument()
  })

  it('site web : même règle qu’avant (facultatif, adresse valable) ; Entrée sur le champ vide passe', async () => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    await answer('description', DESCRIPTION)
    const input = await field('website')
    expect(screen.getByText('Facultatif : appuyez sur Entrée pour passer.')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'pas une url' } })
    pressEnter(input)
    expect(message()).toHaveTextContent('Saisissez une adresse web valide.')
    fireEvent.change(input, { target: { value: '' } })
    pressEnter(input)
    expect(await field('links')).toHaveFocus()
  })

  it('liens : chaque Entrée ajoute une pastille ; virgule, collage, ×, Retour arrière ; doublon refusé ; Entrée à vide continue', async () => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    await answer('description', DESCRIPTION)
    await answer('website', 'hotel.example')
    const input = await field('links')
    const added = () => within(screen.getByRole('list', { name: 'Liens ajoutés' })).getAllByRole('listitem').map((item) => item.textContent)

    fireEvent.change(input, { target: { value: 'facebook.example/hotel' } })
    pressEnter(input)
    await settle()
    expect(added()).toEqual(['facebook.example/hotel'])
    expect(input).toHaveValue('')
    expect(screen.getByRole('heading', { level: 1, name: 'D’autres liens\u202F?' })).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'instagram.example/hotel' } })
    fireEvent.keyDown(input, { key: ',' })
    fireEvent.paste(input, { clipboardData: { getData: () => 'a.example/x, b.example/y' } })
    expect(added()).toEqual(['facebook.example/hotel', 'instagram.example/hotel', 'a.example/x', 'b.example/y'])

    // doublon du site web : refusé, reste dans le champ
    fireEvent.change(input, { target: { value: 'https://hotel.example' } })
    pressEnter(input)
    expect(message()).toHaveTextContent('Ce lien est déjà dans le formulaire.')
    expect(input).toHaveValue('https://hotel.example')
    fireEvent.change(input, { target: { value: '' } })

    fireEvent.keyDown(input, { key: 'Backspace' })
    fireEvent.click(screen.getByRole('button', { name: 'Retirer instagram.example/hotel' }))
    expect(added()).toEqual(['facebook.example/hotel', 'a.example/x'])
    expect(input).toHaveFocus()

    pressEnter(input)
    expect(await screen.findByRole('heading', { level: 1, name: 'Prêt à créer votre app\u202F?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Autres liens\s: facebook\.example\/hotel, a\.example\/x/ })).toBeInTheDocument()
  })

  it('liens : étape passée sans lien (« Skip ») ; « Continue » ajoute le lien en cours puis continue', async () => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    await answer('description', DESCRIPTION)
    await answer('website', '')
    await field('links')
    fireEvent.click(screen.getByRole('button', { name: 'Passer →' }))
    expect(await screen.findByRole('button', { name: /^Autres liens\s: Aucun/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^Autres liens/ }))
    fireEvent.change(await field('links'), { target: { value: 'facebook.example/hotel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuer →' }))
    expect(await screen.findByRole('button', { name: /^Autres liens\s: facebook\.example\/hotel/ })).toBeInTheDocument()
  })

  it('points : retour à une étape remplie (valeurs conservées), étapes futures non cliquables', async () => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    await answer('description', DESCRIPTION)
    await field('website')
    expect(dot('Étape 3\u00A0: Site web')).toHaveAttribute('aria-current', 'step')
    expect(dot('Étape 4\u00A0: Autres liens')).toBeDisabled()
    expect(dot('Vérifier vos réponses')).toBeDisabled()

    fireEvent.click(dot('Étape 1\u00A0: Nom'))
    expect(await field('name')).toHaveValue('Hôtel')
    expect(announcement()).toHaveTextContent('Étape 1 sur 4')
    // les étapes déjà atteintes restent accessibles en avant
    fireEvent.click(dot('Étape 2\u00A0: Description'))
    expect(await field('description')).toHaveValue(DESCRIPTION)
    fireEvent.click(dot('Étape 3\u00A0: Site web'))
    expect(await field('website')).toHaveFocus()

    // Back : étape précédente, valeur conservée
    fireEvent.click(screen.getByRole('button', { name: '← Retour' }))
    expect(await field('description')).toHaveValue(DESCRIPTION)
  })

  it('point vers l’avant avec une réponse devenue invalide : refusé, message affiché', async () => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    await field('description')
    fireEvent.click(dot('Étape 1\u00A0: Nom'))
    fireEvent.change(await field('name'), { target: { value: '' } })
    fireEvent.click(dot('Étape 2\u00A0: Description'))
    expect(message()).toHaveTextContent('Indiquez le nom de votre app ou de votre activité.')
    expect(await field('name')).toHaveFocus()
  })

  it('récapitulatif : chaque ligne ramène à son étape ; « Créer mon app » lance la génération', async () => {
    renderApp('/generate?replay=instant')
    const create = await fillForm({ name: 'Hôtel', website: 'hotel.example', links: ['facebook.example/hotel'] })
    expect(create).toHaveFocus()
    expect(announcement()).toHaveTextContent('Vérifiez vos réponses')
    const rows = within(screen.getByRole('list', { name: 'Vos réponses' })).getAllByRole('button')
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      'Nom\u00A0: Hôtel. Modifier',
      `Description\u00A0: ${DESCRIPTION}. Modifier`,
      'Site web\u00A0: hotel.example. Modifier',
      'Autres liens\u00A0: facebook.example/hotel. Modifier',
    ])
    for (const [index, id] of (['name', 'description', 'website', 'links'] as const).entries()) {
      fireEvent.click(within(screen.getByRole('list', { name: 'Vos réponses' })).getAllByRole('button')[index])
      expect(await screen.findByRole('heading', { level: 1, name: stepTitle(id) })).toBeInTheDocument()
      fireEvent.click(dot('Vérifier vos réponses'))
      await screen.findByRole('button', { name: 'Créer mon app' })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Créer mon app' }))
    expect(await screen.findByTestId('scene-step')).toBeInTheDocument()
    expect(screen.queryByTestId('cylinder')).not.toBeInTheDocument()
  })
})
