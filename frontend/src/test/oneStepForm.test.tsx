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
const dot = (name: string | RegExp) => within(screen.getByRole('navigation', { name: 'Form steps' })).getByRole('button', { name })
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

  it('quatre étapes dans l’ordre du formulaire précédent, titres en anglais', () => {
    expect(FORM_STEPS.map((step) => step.id)).toEqual(['name', 'description', 'website', 'links'])
    expect(stepAnnouncement(1)).toBe('Step 2 of 4: Tell us about your business')
    expect(stepAnnouncement(4)).toBe('Review your answers: Ready to create your app?')
  })

  it('règles : nom demandé, description obligatoire, site facultatif mais valide, liens sans doublon', () => {
    expect(stepError('name', { ...base, name: '  ' })).toBe('Enter the name of your app or business.')
    expect(stepError('description', { ...base, description: 'Too short' })).toMatch(/at least 20 characters/)
    expect(stepError('website', base)).toBeUndefined()
    expect(stepError('website', { ...base, website: 'pas une url' })).toBe('Enter a valid web address.')
    expect(stepError('links', { ...base, website: 'hotel.example' }, 'https://hotel.example/')).toBe('This link is already in the form.')
    expect(commitLinks(base, 'a.example, nope b.example')).toEqual({ references: ['https://a.example/', 'https://b.example/'], rest: 'nope', error: 'Enter a valid web address.' })
    expect(formReady(base)).toBe(true)
    expect(firstInvalidStep({ ...base, description: '' })).toBe(1)
    expect(recapValue('website', { ...base, website: 'https://www.hotel.example/' })).toBe('www.hotel.example')
    expect(recapValue('links', base)).toBe('None')
  })
})

describe('formulaire en une question à la fois', () => {
  it('page centrée : titre = étiquette du champ, cylindre décoratif des 19 captures, plus de téléphone', async () => {
    renderApp('/generate')
    const title = await screen.findByRole('heading', { level: 1, name: 'What’s your app called?' })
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
    expect(announcement()).toHaveTextContent('Step 1 of 4: What’s your app called?')
    expect(screen.getByRole('link', { name: '← Back to templates' })).toHaveAttribute('href', '/')
    expect(screen.getByText('Demo data')).toBeInTheDocument()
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
    expect(screen.getByRole('heading', { level: 1, name: 'What’s your app called?' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Tell us about your business' })).toBeInTheDocument()
    expect(screen.getByTestId('step-field')).not.toHaveAttribute('data-leaving')
    expect(await field('description')).toHaveFocus()
    expect(announcement()).toHaveTextContent('Step 2 of 4: Tell us about your business')
  })

  it('nom vide : refusé, message sous le champ, le focus reste', async () => {
    renderApp('/generate')
    const input = await field('name')
    pressEnter(input)
    expect(message()).toHaveTextContent('Enter the name of your app or business.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Enter the name of your app or business.')
    expect(input).toHaveFocus()
    expect(screen.getByRole('heading', { level: 1, name: 'What’s your app called?' })).toBeInTheDocument()
    // la saisie efface le message
    fireEvent.change(input, { target: { value: 'H' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['', 'Tell us what your business does.'],
    ['A small hotel', 'Add a little more detail (at least 20 characters).'],
  ])('description « %s » : refusée, pas d’effacement, on reste sur l’étape', async (value, error) => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    const input = await field('description')
    fireEvent.change(input, { target: { value } })
    pressEnter(input)
    expect(message()).toHaveTextContent(error)
    expect(screen.getByTestId('step-field')).not.toHaveAttribute('data-leaving')
    expect(input).toHaveFocus()
    expect(screen.getByRole('heading', { level: 1, name: 'Tell us about your business' })).toBeInTheDocument()
    expect(screen.queryByText(/optional/i)).not.toBeInTheDocument()
  })

  it('site web : même règle qu’avant (facultatif, adresse valable) ; Entrée sur le champ vide passe', async () => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    await answer('description', DESCRIPTION)
    const input = await field('website')
    expect(screen.getByText('Optional: press Enter to skip.')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'pas une url' } })
    pressEnter(input)
    expect(message()).toHaveTextContent('Enter a valid web address.')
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
    const added = () => within(screen.getByRole('list', { name: 'Links added' })).getAllByRole('listitem').map((item) => item.textContent)

    fireEvent.change(input, { target: { value: 'facebook.example/hotel' } })
    pressEnter(input)
    await settle()
    expect(added()).toEqual(['facebook.example/hotel'])
    expect(input).toHaveValue('')
    expect(screen.getByRole('heading', { level: 1, name: 'Any other links?' })).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'instagram.example/hotel' } })
    fireEvent.keyDown(input, { key: ',' })
    fireEvent.paste(input, { clipboardData: { getData: () => 'a.example/x, b.example/y' } })
    expect(added()).toEqual(['facebook.example/hotel', 'instagram.example/hotel', 'a.example/x', 'b.example/y'])

    // doublon du site web : refusé, reste dans le champ
    fireEvent.change(input, { target: { value: 'https://hotel.example' } })
    pressEnter(input)
    expect(message()).toHaveTextContent('This link is already in the form.')
    expect(input).toHaveValue('https://hotel.example')
    fireEvent.change(input, { target: { value: '' } })

    fireEvent.keyDown(input, { key: 'Backspace' })
    fireEvent.click(screen.getByRole('button', { name: 'Remove instagram.example/hotel' }))
    expect(added()).toEqual(['facebook.example/hotel', 'a.example/x'])
    expect(input).toHaveFocus()

    pressEnter(input)
    expect(await screen.findByRole('heading', { level: 1, name: 'Ready to create your app?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Other links: facebook\.example\/hotel, a\.example\/x/ })).toBeInTheDocument()
  })

  it('liens : étape passée sans lien (« Skip ») ; « Continue » ajoute le lien en cours puis continue', async () => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    await answer('description', DESCRIPTION)
    await answer('website', '')
    await field('links')
    fireEvent.click(screen.getByRole('button', { name: 'Skip →' }))
    expect(await screen.findByRole('button', { name: /^Other links: None/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^Other links/ }))
    fireEvent.change(await field('links'), { target: { value: 'facebook.example/hotel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue →' }))
    expect(await screen.findByRole('button', { name: /^Other links: facebook\.example\/hotel/ })).toBeInTheDocument()
  })

  it('points : retour à une étape remplie (valeurs conservées), étapes futures non cliquables', async () => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    await answer('description', DESCRIPTION)
    await field('website')
    expect(dot('Step 3: Website')).toHaveAttribute('aria-current', 'step')
    expect(dot('Step 4: Other links')).toBeDisabled()
    expect(dot('Review your answers')).toBeDisabled()

    fireEvent.click(dot('Step 1: Name'))
    expect(await field('name')).toHaveValue('Hôtel')
    expect(announcement()).toHaveTextContent('Step 1 of 4')
    // les étapes déjà atteintes restent accessibles en avant
    fireEvent.click(dot('Step 2: Description'))
    expect(await field('description')).toHaveValue(DESCRIPTION)
    fireEvent.click(dot('Step 3: Website'))
    expect(await field('website')).toHaveFocus()

    // Back : étape précédente, valeur conservée
    fireEvent.click(screen.getByRole('button', { name: '← Back' }))
    expect(await field('description')).toHaveValue(DESCRIPTION)
  })

  it('point vers l’avant avec une réponse devenue invalide : refusé, message affiché', async () => {
    renderApp('/generate')
    await answer('name', 'Hôtel')
    await field('description')
    fireEvent.click(dot('Step 1: Name'))
    fireEvent.change(await field('name'), { target: { value: '' } })
    fireEvent.click(dot('Step 2: Description'))
    expect(message()).toHaveTextContent('Enter the name of your app or business.')
    expect(await field('name')).toHaveFocus()
  })

  it('récapitulatif : chaque ligne ramène à son étape ; « Create my app » lance la génération', async () => {
    renderApp('/generate?replay=instant')
    const create = await fillForm({ name: 'Hôtel', website: 'hotel.example', links: ['facebook.example/hotel'] })
    expect(create).toHaveFocus()
    expect(announcement()).toHaveTextContent('Review your answers')
    const rows = within(screen.getByRole('list', { name: 'Your answers' })).getAllByRole('button')
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      'Name: Hôtel. Edit',
      `Description: ${DESCRIPTION}. Edit`,
      'Website: hotel.example. Edit',
      'Other links: facebook.example/hotel. Edit',
    ])
    for (const [index, id] of (['name', 'description', 'website', 'links'] as const).entries()) {
      fireEvent.click(within(screen.getByRole('list', { name: 'Your answers' })).getAllByRole('button')[index])
      expect(await screen.findByRole('heading', { level: 1, name: stepTitle(id) })).toBeInTheDocument()
      fireEvent.click(dot('Review your answers'))
      await screen.findByRole('button', { name: 'Create my app' })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Create my app' }))
    expect(await screen.findByTestId('scene-step')).toBeInTheDocument()
    expect(screen.queryByTestId('cylinder')).not.toBeInTheDocument()
  })
})
