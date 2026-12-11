import { safeHttpsUrl } from './capabilities'

/**
 * Lien du bouton « Ouvrir mon app dans GoodBarber » quand le run ne fournit pas de lien d'aperçu (toujours le cas
 * aujourd'hui, et en mode Exemples / démo) : back-office de l'app GoodBarber de test. Réglable dans
 * `frontend/.env` (`VITE_GOODBARBER_APP_URL`, https uniquement). Un lien d'aperçu du run reste prioritaire.
 */
export const GOODBARBER_APP_URL: string =
  safeHttpsUrl(import.meta.env.VITE_GOODBARBER_APP_URL) ?? 'https://testhackaton.goodbarber.app/manage/app/design/#'
