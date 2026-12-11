/**
 * Parcours du formulaire de /generate en une question à la fois (P10G), pour les tests.
 * jsdom ne soumet pas un formulaire sur Entrée : `pressEnter` envoie l'événement submit que le navigateur déclencherait.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { expect } from 'vitest'
import { FORM_STEPS, type StepId } from '../features/create/steps'

export const DESCRIPTION = 'Un hôtel en bord de mer avec piscine et restaurant'

export const stepTitle = (id: StepId) => FORM_STEPS.find((step) => step.id === id)!.title

/** Champ de l'étape affichée (le titre de l'étape est son étiquette). */
export const field = async (id: StepId) => (await screen.findByRole('textbox', { name: stepTitle(id) })) as HTMLInputElement

/** Entrée dans le champ : soumission du formulaire du champ. */
export function pressEnter(input: HTMLElement) {
  fireEvent.submit(input.closest('form')!)
}

/** Attend la fin de l'effacement du texte validé (~200 ms) : la suite (pastille, étape suivante) est alors faite. */
export async function settle() {
  await waitFor(() => expect(screen.queryByTestId('step-field')?.getAttribute('data-leaving') ?? null).toBeNull())
}

/** Saisit une valeur à l'étape affichée, puis Entrée. */
export async function answer(id: StepId, value: string) {
  const input = await field(id)
  fireEvent.change(input, { target: { value } })
  pressEnter(input)
  await settle()
}

export interface Answers {
  name?: string
  description?: string
  website?: string
  links?: string[]
}

/** Remplit les quatre étapes au clavier et arrive au récapitulatif. */
export async function fillForm({ name = 'Hôtel', description = DESCRIPTION, website = '', links = [] }: Answers = {}) {
  await answer('name', name)
  await answer('description', description)
  await answer('website', website)
  for (const link of links) await answer('links', link)
  await answer('links', '')
  return screen.findByRole('button', { name: 'Créer mon app' })
}

/** Remplit le formulaire puis lance la génération. */
export async function fillAndCreate(answers: Answers = {}) {
  fireEvent.click(await fillForm(answers))
}
