# P10B — Suivi du run en direct (colonnes Sources et Décisions, frise, temps et coût)

Deuxième tranche de la mission P10 (missions/P10_STUDIO_FRONTEND.md). Elle remplit les colonnes « Sources & couverture » et « Décisions » du Studio, ajoute la frise du run (étapes automatiques / interventions humaines) et la carte temps et coût. La colonne « App » (BlueprintPhone) fera l'objet de P10C.

Prérequis : P10A fusionnée dans `main` (types générés, fixtures, client API, StudioLayout, design system, OriginBadge).

Branche : `p10b-live-run` (créée depuis `main` à jour). Pull request vers `main` à la fin.

## Lire d'abord

- `CLAUDE.md`, `docs/ARCHITECTURE.md` (§9), `docs/DECISIONS.md` (dont les lignes ajoutées en P10A), `docs/DEMO_AND_JURY.md` §3
- `missions/P10_STUDIO_FRONTEND.md`, et `missions/P04_VERTICAL_SLICE.md` + `missions/P11_REVIEW_VALIDATION.md` pour les routes de run et d'événements
- Schémas : `workflow-event`, `run-metrics`, `source-registry`, `common` ; fixtures correspondantes
- Le code produit en P10A (réutiliser ses composants et sa couche de données, ne pas les dupliquer)

## Périmètre

Uniquement `frontend/` (plus des lignes dans `docs/DECISIONS.md` si une décision structurante est prise).

```
frontend/src/api/events.ts                 # useRunEvents : EventSource + reprise
frontend/src/fixtures/scenarios/           # scénario d'événements d'exemple (voir plus bas)
frontend/src/features/run/                 # logique dérivée des événements (étapes, compteurs)
frontend/src/components/studio/
  SourcesPanel.tsx
  CoverageBar.tsx
  DecisionsFeed.tsx
  RunTimeline.tsx
  CostTimeCard.tsx
  EvidenceLink.tsx                         # lien vers l'artefact ou la preuve d'un événement
```

## 1. Flux d'événements : `useRunEvents(runId)`

- Lit les `workflow-event` d'un run en SSE (`EventSource`). Prendre la route exacte dans P04/P11 ; si elle n'y est pas définie précisément, la regrouper dans le fichier des chemins provisoires de P10A et le signaler.
- Ordre garanti par `seq` (monotone par run) : trier, ignorer les doublons (même `seq`), ne jamais réordonner l'affichage après coup.
- Reprise : à la reconnexion, repartir du dernier `seq` reçu (en-tête `Last-Event-ID` géré par le navigateur, ou paramètre de requête si l'API le prévoit). Reconnexion automatique avec délai croissant borné ; état de connexion exposé (`connecting`, `open`, `reconnecting`, `closed`).
- Fin de flux sur `run_completed` ou `run_failed`.
- Valeur retournée : liste ordonnée des événements, état de connexion, dernier `seq`, et un état dérivé (voir §2).

### Scénario d'exemple (mode « Exemples »)
- `schemas/examples/valid/workflow-event.json` ne contient qu'un événement. Pour développer sans backend, créer **un scénario** dans `src/fixtures/scenarios/` : une suite d'événements qui raconte un run complet (`run_started` → découverte de sources → collecte → faits → décisions → `review_required` → `review_resolved` → sync → `preview_updated` → `cost_update` → `run_completed`), avec au moins un `warning` et une source rejetée.
- Chaque événement du scénario est typé avec le type généré (`satisfies`) et respecte le schéma (`message` ≤ 500 caractères, `data` plat sans document complet).
- Un lecteur de scénario rejoue les événements avec un délai réglable (x1, x4, instantané), pour simuler le direct et le mode replay. Le bandeau « Données d'exemple » reste affiché.
- Le scénario décrit une organisation fictive clairement identifiée comme telle (pas une vraie entreprise).

## 2. État dérivé du run (`features/run/`)

Fonctions pures, testées, qui transforment la liste d'événements en :
- étapes du run (par `node`) : statut (en attente, en cours, terminé, échoué, interrompu), début, fin, durée ;
- interventions humaines : chaque paire `review_required` / `review_resolved`, avec la durée d'attente ;
- compteurs : sources découvertes, documents stockés, faits extraits, avertissements ;
- dernier coût connu (événements `cost_update`).

Quand un artefact `run-metrics` est disponible (fin de run ou replay), il fait foi pour les durées et les coûts ; les événements ne servent qu'à l'affichage en direct.

## 3. Composants

### RunTimeline (frise du run)
- Une ligne horizontale d'étapes dans l'ordre d'exécution ; chaque étape montre son statut et sa durée.
- Les étapes **automatiques** et les **interventions humaines** sont visuellement distinctes (forme + libellé, pas seulement la couleur), car le sujet demande de les présenter.
- En direct, l'étape en cours est mise en avant ; au survol ou au focus, détail de l'étape (durée, appels LLM, coût si connu).
- Placée en haut du Studio, au-dessus des 3 colonnes, lisible en 1920×1080.

### DecisionsFeed (colonne Décisions)
- Liste chronologique des événements, une ligne par événement : icône par `type`, heure, `node`, `message`.
- Les types importants pour le jury ressortent : `decision_explained`, `review_required`, `warning`, `run_failed`.
- Si `artifact_ref` est présent : `EvidenceLink` ouvre l'artefact (pour l'instant : panneau latéral avec le JSON lisible, la page dédiée viendra avec les écrans DNA / Charte).
- Défilement automatique vers le dernier événement, suspendu dès que l'utilisateur fait défiler vers le haut, avec un bouton « Revenir au direct ».
- Filtres rapides : tout / décisions / avertissements.

### SourcesPanel + CoverageBar (colonne Sources & couverture)
- Données : `source-registry` (artefact) et événements `source_discovered` en direct.
- Résolution d'entité en tête : nom retenu, statut (`confirmed` … `unresolved`), homonymes écartés avec leur motif.
- Sources groupées par `source_type` ; pour chacune : nom ou domaine, statut, officialité, méthode de découverte (`user_input`, `exa`, `tavily`…), pertinence, et les limitations d'accès s'il y en a.
- Les sources **rejetées** restent visibles, repliées, avec leur motif (c'est un moment fort de la démo).
- Les sources open data sont signalées (portail, jeu de données, licence).
- `CoverageBar` : découvertes / qualifiées / collectées / échouées / bloquées / rejetées, plus les types de sources manquants (`source_types_missing`).

### CostTimeCard
- Durée totale, durée machine, temps d'attente humaine, nombre d'interventions humaines, appels LLM, tokens, coût total, répartition par poste (`cost_breakdown`), référence de tarif (`pricing_ref`).
- Coût `null` = afficher « non calculé », jamais 0.
- En direct : valeurs provisoires marquées comme telles ; après `run-metrics` : valeurs finales.

## Règles

- Réutiliser les composants de P10A ; tout nouveau composant générique va dans `components/ui/`.
- Aucun texte de décision ou de source écrit en dur dans les composants : tout vient des événements, des artefacts ou du scénario d'exemple.
- États vides, chargement et erreur gérés dans chaque composant ; un flux coupé affiche « reconnexion… » sans perdre les événements déjà reçus.
- Accessibilité : la frise et le fil sont utilisables au clavier ; les mises à jour en direct du fil sont annoncées avec parcimonie (`aria-live="polite"` sur un résumé, pas sur chaque ligne).
- Performance : le fil doit rester fluide avec 500 événements (pas de re-rendu complet à chaque événement).

## Tests

- `useRunEvents` : ordre par `seq`, doublons ignorés, reprise après coupure depuis le dernier `seq`, arrêt sur `run_completed` (EventSource simulé).
- Fonctions de `features/run/` : étapes, durées, interventions humaines et coûts calculés correctement sur le scénario d'exemple.
- Rendu de chaque composant sur le scénario et sur la fixture `run-metrics` / `source-registry` ; coût `null` affiché « non calculé » ; source rejetée visible avec son motif.

## Commandes

```
cd frontend; npm run build
cd frontend; npm run lint
cd frontend; npm test
```

## Acceptation

- En mode « Exemples », le Studio rejoue le scénario de bout en bout : la frise avance, le fil se remplit, les sources apparaissent, le coût se met à jour, l'intervention humaine est visible avec sa durée.
- Les vitesses x1 / x4 / instantané fonctionnent.
- Coupure simulée du flux : reconnexion et reprise sans doublon ni perte.
- Build, lint et tests verts ; `tools/validate_kit.py` vert.

## Conditions d'arrêt

S'arrêter et demander si : la route SSE ou son format de reprise n'est pas défini dans les missions ; une dépendance non installée est nécessaire ; un schéma ne permet pas d'afficher une information demandée ici (le signaler, ne pas modifier le schéma).

## Rapport de fin

Fichiers modifiés, choix effectués, tests et résultats, captures du Studio pendant le rejeu (1920×1080 et tablette), routes d'API attendues par le Studio (mise à jour de la liste de P10A), limites, points à valider. Puis commit sur `p10b-live-run` et pull request vers `main`.
