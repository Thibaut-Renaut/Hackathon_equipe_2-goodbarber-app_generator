# P10A — Socle du Studio (types, fixtures, mise en page, design system)

Première tranche de la mission P10 (missions/P10_STUDIO_FRONTEND.md). Elle pose les fondations sur lesquelles les écrans de P10 seront construits. Aucune dépendance au backend : tout fonctionne sur les fixtures de `schemas/examples/valid/`.

Branche : `p10-studio` (créée depuis `main` à jour). Pull request vers `main` à la fin.

## Lire d'abord

- `CLAUDE.md`, `README.md`, `docs/ARCHITECTURE.md` (§9 en priorité), `docs/DECISIONS.md`, `docs/DEMO_AND_JURY.md`
- `missions/P10_STUDIO_FRONTEND.md` (la mission complète dont celle-ci est la première tranche)
- Schémas : `workflow-event`, `app-blueprint`, `business-dna`, `brand-design`, `source-registry`, `qa-report`, `run-metrics`, `common`
- Fixtures : `schemas/examples/valid/*.json`
- Le frontend existant : `frontend/package.json`, `frontend/src/` (ne rien casser de ce qui marche : proxy `/api`, indicateur « API : ok · schémas v2.0.0 »)

## Périmètre

Fichiers autorisés : uniquement sous `frontend/`. Ne pas toucher à `backend/`, `schemas/`, `config/`, `agent_prompts/`.

```
frontend/scripts/gen-types.mjs        # génération des types depuis ../schemas
frontend/src/types/generated/         # types générés (ne jamais éditer à la main)
frontend/src/fixtures/                # copie des exemples valides + index typé
frontend/src/api/                     # client REST + hooks TanStack Query
frontend/src/data/                    # sélection de la source de données (api | fixtures)
frontend/src/app/                     # shell, routes, layout
frontend/src/pages/                   # NewProject, Studio, BusinessDna, Brand, ReviewSync, Report (squelettes)
frontend/src/components/ui/           # composants de base du design system
frontend/src/components/              # OriginBadge, SampleDataBanner, StudioLayout…
frontend/src/index.css                # tokens du design system (Tailwind v4 @theme)
```

## Étape 0 — Mise en place

1. `git switch main && git pull`, puis `git switch -c p10-studio`.
2. Génération des types :
   - ajouter `json-schema-to-typescript` en devDependency (autorisée par P10) ;
   - script `npm run gen:types` qui génère un fichier `.ts` par schéma de `../schemas/*.schema.json` dans `src/types/generated/`, en résolvant les `$ref` (notamment vers `common.schema.json`), avec un en-tête « fichier généré, ne pas éditer » ;
   - les noms de types exportés doivent être stables et lisibles (ex. `AppBlueprint`, `WorkflowEvent`). Si la génération produit des doublons de types communs, les dédupliquer proprement plutôt que de les renommer à la main.
3. Fixtures :
   - copier `schemas/examples/valid/*.json` dans `src/fixtures/` via un script (`npm run sync:fixtures`), pas à la main ;
   - `src/fixtures/index.ts` exporte chaque fixture typée avec le type généré correspondant. Une fixture qui ne compile pas avec son type = signaler l'écart dans le rapport, ne pas modifier la fixture ni le schéma.

## Étape 1 — Socle du Studio

### Shell et navigation
- En-tête : nom de l'outil, indicateur d'état de l'API existant (conservé), sélecteur de source de données « API / Exemples ».
- Routes : Nouveau projet, Studio, Business DNA, Charte, Review & Sync, Rapport. Chaque page est un squelette lisible (titre, description d'une ligne, état vide), pas d'écran complet dans cette mission.
- Routage : vérifier `package.json`. Si aucun routeur n'est installé, **s'arrêter et demander** avant d'ajouter `react-router-dom` (règle « autre dépendance : demander »), en proposant l'alternative d'un routage minimal maison.

### Couche de données
- Client REST typé dans `src/api/` (base `/api`, erreurs normalisées, timeout).
- Hooks TanStack Query par ressource, qui lisent soit l'API soit les fixtures selon le sélecteur de source.
- Quand une donnée vient des fixtures, `SampleDataBanner` affiche « Données d'exemple » de façon visible sur la page. Aucune donnée inventée dans le code des composants : tout passe par une fixture ou l'API.
- Pas de store global : état serveur dans TanStack Query, état local en React.

### Mise en page du Studio
- `StudioLayout` à 3 colonnes : Sources & couverture | Décisions | App.
- Lisible sur un écran de projection 1920×1080 (taille de texte confortable à 3 m).
- Sur tablette (≈ 768–1024 px) : une colonne visible à la fois avec des onglets, sans perte de contenu.
- Chaque colonne gère ses états : chargement (squelette), vide, erreur.

### Design system de l'outil
Objectif : une interface sobre, éditoriale et crédible, qui ne ressemble pas à un template d'IA générique.
- Tokens dans `index.css` (Tailwind v4 `@theme`) : couleurs (fond, surfaces, texte, bordures, accent unique), espacements, rayons, ombres légères, tailles de texte.
- À éviter : dégradés violet-bleu, glassmorphism, ombres lourdes, police par défaut non choisie.
- Typographie : une paire de polices assumée (une pour les titres, une pour le texte et les données). Si cela demande une dépendance (ex. Fontsource), **demander** avant de l'ajouter ; sinon utiliser une pile système soignée en attendant.
- Composants de base dans `components/ui/` : Button, Card, Badge, Tabs, EmptyState, ErrorState, Skeleton, Tooltip simple. Accessibles au clavier, focus visible, contrastes AA.
- `OriginBadge` : affiche l'origine d'une information selon les valeurs du schéma (observed / inferred / user_provided / generated_proposal, et les variantes existant/adapté/généré si elles existent dans les schémas). L'origine ne doit pas reposer sur la couleur seule : icône + libellé court en français + couleur. Lire les valeurs exactes dans les schémas, ne pas les inventer.
- Une page de démonstration interne `/_ui` (non liée dans la navigation) qui affiche tous les composants et toutes les variantes d'`OriginBadge`, pour la revue visuelle.

## Tests

- Si aucun lanceur de tests n'existe dans `frontend/`, **demander** avant d'ajouter Vitest + Testing Library.
- Une fois validé : rendu de chaque page sur fixtures sans erreur ; `OriginBadge` rend chaque valeur du schéma avec libellé et icône ; `StudioLayout` affiche les onglets sous 1024 px ; le sélecteur de source bascule bien sur les fixtures avec le bandeau.

## Commandes

```
cd frontend; npm run gen:types
cd frontend; npm run sync:fixtures
cd frontend; npm run build
cd frontend; npm run lint
cd frontend; npm test
```

## Acceptation

- `npm run build` et `npm run lint` passent ; tests verts (si le lanceur est validé).
- `uv run --no-project --python 3.12 --with "jsonschema[format-nongpl]" python tools/validate_kit.py` reste vert.
- Les 6 routes s'affichent, avec le bandeau « Données d'exemple » en mode fixtures.
- Le Studio affiche ses 3 colonnes en 1920×1080 et passe en onglets sur tablette.
- `/_ui` montre tous les composants et toutes les origines.
- L'indicateur d'état de l'API fonctionne toujours.

## Conditions d'arrêt

S'arrêter et demander une décision si : une dépendance non listée est nécessaire ; un schéma est ambigu ou une fixture ne correspond pas à son schéma ; la génération des types impose de modifier `schemas/` ; un choix contredit `docs/DECISIONS.md`.

## Rapport de fin

Fichiers modifiés, choix effectués (routage, polices, structure des types), dépendances ajoutées et validées, tests exécutés et résultats, captures de `/_ui` et du Studio (1920×1080 et tablette), limites, points à valider. Puis commit sur `p10-studio` et pull request vers `main`.
