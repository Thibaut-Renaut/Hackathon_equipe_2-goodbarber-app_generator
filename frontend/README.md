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
| `src/pages/` | Nouveau projet, Studio, Business DNA, Charte, Review & Sync, Rapport, `/_ui` |
| `src/components/ui/` | design system : Button, Card, Badge, Tabs, EmptyState, ErrorState, Skeleton, Tooltip |
| `src/components/` | OriginBadge, SampleDataBanner, StudioLayout, ResourceView… |

## Source des données

Le sélecteur **API / Exemples** (en-tête) choisit d'où viennent les données ; par défaut **Exemples** (fixtures), signalé par le bandeau « Données d'exemple ». En mode API, le projet et le run sont pris dans l'adresse (`?project=prj_…&run=run_…`) en attendant les routes paramétrées. Les routes de lecture attendues du backend sont toutes dans `src/api/endpoints.ts`.

`/_ui` (non lié dans la navigation) affiche tous les composants et toutes les origines pour la revue visuelle.
