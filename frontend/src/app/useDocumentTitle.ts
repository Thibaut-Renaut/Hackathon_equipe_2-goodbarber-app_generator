import { useEffect } from 'react'

/** Titre de l'onglet du navigateur (en français, P10J). */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title
  }, [title])
}

/** Titres des onglets par zone de l'application. */
export const DOCUMENT_TITLES = {
  // titre de la page de référence française (https://fr.goodbarber.com/create/templates/), recopié tel quel
  templates: 'Démarrez par ici! Choisissez un template pour votre app',
  generate: 'Générez votre app automatiquement — GoodBarber',
  studio: 'Studio — Générateur d’app GoodBarber',
} as const
