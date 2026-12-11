# Studio (frontend)

Vite + React + TypeScript + Tailwind v4 + TanStack Query + React Router. Spécification : `missions/P10_STUDIO_FRONTEND.md` (socle : P10A).

```powershell
npm install
npm run dev             # http://localhost:5173, proxy /api -> http://127.0.0.1:8000
npm run build
npm run lint
npm test                # Vitest + Testing Library (jsdom)
npm run gen:types       # src/types/generated/ depuis ../schemas (ne jamais éditer à la main)
npm run sync:fixtures   # src/fixtures/ depuis ../schemas/examples/valid (après gen:types)
```

Après toute modification de `schemas/` : `npm run gen:types`, puis `npm run sync:fixtures`, puis `npm run build` (une fixture qui ne correspond plus à son type fait échouer la compilation).

## Organisation

| Dossier | Contenu |
|---|---|
| `scripts/` | `gen-types.mjs`, `sync-fixtures.mjs` |
| `src/types/generated/` | types générés (un fichier par schéma + `common.ts`) |
| `src/fixtures/` | copies JSON (`json/`), modules typés générés (`typed/`), `index.ts` généré |
| `src/api/` | client REST (`client.ts`), routes provisoires (`endpoints.ts`), hooks TanStack Query (`hooks.ts`) |
| `src/data/` | sélecteur de source API / Exemples, projet et run courants |
| `src/app/` | shell, navigation, routes |
| `src/pages/` | parcours client (`CreateTemplates`, `Generate`) ; Studio : Nouveau projet, Studio, Business DNA, Charte, Review & Sync, Rapport, `/_ui` |
| `src/features/create/` | modèles, saisie du projet (`intake.ts`), table node → étape client (`clientSteps.ts`) |
| `src/components/create/` | mise en page et styles des pages client (`gb-create.css`, portée `.gb-create`) |
| `src/components/ui/` | design system : Button, Card, Badge, Tabs, EmptyState, ErrorState, Skeleton, Tooltip |
| `src/components/` | OriginBadge, SampleDataBanner, StudioLayout, ResourceView… |

## Adresses (P10D)

| Adresse | Page |
|---|---|
| `/` | choix du modèle (reproduction de la page GoodBarber « Create », autorisée pour le hackathon) ; `?order=fixed` fige l'ordre des cartes |
| `/generate` | saisie du projet puis suivi de la génération ; `?replay=instant` en mode Exemples |
| `/studio`, `/studio/nouveau`, `/studio/business-dna`, `/studio/charte`, `/studio/review`, `/studio/rapport`, `/studio/_ui` | Studio (les anciennes adresses sans `/studio` redirigent) |

Ressources des pages client : `public/gb-create/` (voir son README). Relevé et comparaison : `docs/CREATE_PAGE_REFERENCE.md`.

## Source des données

Le sélecteur **API / Exemples** (en-tête) choisit d'où viennent les données ; par défaut **Exemples** (fixtures), signalé par le bandeau « Données d'exemple ». En mode API, le projet et le run sont pris dans l'adresse (`?project=prj_…&run=run_…`) en attendant les routes paramétrées. Les routes attendues du backend (lecture, et saisie du projet en P10D) sont toutes dans `src/api/endpoints.ts`.

`/studio/_ui` (non lié dans la navigation) affiche tous les composants et toutes les origines pour la revue visuelle.
