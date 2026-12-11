/**
 * Mode démo (réglage `VITE_DEMO=true` dans `frontend/.env`, lu au démarrage de Vite) : sur `/generate`, le
 * formulaire ne lance pas de vraie génération ; à l'envoi, la génération enregistrée de Corsica Ferries est
 * rejouée en x2, sans appel au back ni écriture GoodBarber. Absent ou autre valeur : comportement normal.
 * Un paramètre `?examples=` ou `?replay=` dans l'adresse reste prioritaire.
 */
export const DEMO_MODE: { enabled: boolean } = { enabled: import.meta.env.VITE_DEMO === 'true' }

/** Vitesse du rejeu en mode démo. */
export const DEMO_REPLAY_SPEED = 2
