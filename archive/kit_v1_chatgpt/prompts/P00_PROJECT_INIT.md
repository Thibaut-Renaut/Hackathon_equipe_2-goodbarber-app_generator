# P00 — Initialisation et constitution du projet

## Mission
Initialiser le dépôt conformément à `docs/ARCHITECTURE.md`. Avant toute modification, inspecter le dépôt existant et préserver le travail présent.

## Lire obligatoirement
- `README.md`
- `docs/ARCHITECTURE.md`
- `docs/IMPLEMENTATION_PLAN.md`
- `docs/DECISIONS.md`

## Contraintes
- Stack imposée : React/TypeScript/Vite côté frontend ; Python/FastAPI côté backend.
- Ne pas ajouter Redis, Qdrant, n8n ou une infrastructure cloud non demandée.
- Ne pas inventer de capacités GoodBarber.
- Toute décision non couverte doit être signalée avant de modifier l'architecture.
- Les prompts, schémas JSON et configurations restent dans des fichiers séparés, jamais enfouis dans le code.
- Créer/maintenir `CLAUDE.md` à la racine avec les règles permanentes.

## Livrables
- structure frontend/backend/docs/schemas/prompts/config ;
- fichiers de dépendances ;
- `.env.example` sans secret ;
- configuration de lint/format/test minimale ;
- `CLAUDE.md` ;
- README de lancement local.

## Critères d'acceptation
- frontend et backend démarrent localement ;
- aucun secret dans Git ;
- structure conforme ;
- tests smoke minimaux ;
- liste des commandes de lancement ;
- rapport des fichiers créés et décisions prises.

## Stop conditions
Si le dépôt existant contredit une décision majeure, ne pas écraser : présenter le conflit et demander validation.
