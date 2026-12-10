# P10 — Studio (frontend React) et Live App Preview

> Reprend le prompt v1 P10 (écrans, preview, édition, SSE). Changement (ADR-022) : l'aperçu React est un aperçu **d'intention** du blueprint ; la preuve finale est la prévisualisation GoodBarber réelle, affichée dans la même colonne après la sync.

## Mission
Construire l'interface de démonstration et de pilotage : suivre un run en direct, comprendre les décisions, voir l'app se construire, valider, et consulter les rapports.

## Lire d'abord
`CLAUDE.md`, `docs/ARCHITECTURE.md` §9, `docs/DEMO_AND_JURY.md`, schémas `workflow-event`, `app-blueprint`, `business-dna`, `brand-design`, `source-registry`, `qa-report`, `run-metrics` ; fixtures `schemas/examples/valid/*.json`.

## Périmètre
```
frontend/src/api/          # client REST + hook useRunEvents (EventSource, reprise Last-Event-ID)
frontend/src/types/        # types générés depuis schemas/ (json-schema-to-typescript, script npm "gen:types")
frontend/src/pages/        # NewProject, Studio, BusinessDna, Brand, ReviewSync, Report
frontend/src/components/   # SourcesPanel, DecisionsFeed, AppPreview, BlueprintPhone, GoodBarberPreview, EvidencePopover, OriginBadge, CoverageBar, CostTimeCard
frontend/src/fixtures/     # copie des exemples valides pour développer sans backend
```
Dépendance supplémentaire autorisée : `json-schema-to-typescript` (dev). Autre : demander.

## Écrans
1. **Nouveau projet** : nom, description, URL(s), références, type d'organisation, autonomie, profil (demo/full), mode (live/replay).
2. **Studio** (écran de scène, 3 colonnes) :
   - *Sources & couverture* : sources par type (officielle, tierce, open data, rejetée + motif), fournisseur ayant trouvé chaque source (Exa/Tavily/…), pages collectées, faits par famille, barres de couverture ;
   - *Décisions* : flux `workflow-event` lisible (icône par type, message, lien vers l'artefact ou la preuve) ;
   - *App* : `BlueprintPhone` (cadre mobile, navigation interactive, thème appliqué, contenus réels, badges observé/adapté/généré, statut draft/approved/synced) puis `GoodBarberPreview` (iframe si l'URL est intégrable, sinon dernière capture + lien), bascule entre les deux.
3. **Business DNA** : modules, valeurs observées/inférées, contradictions, lacunes ; chaque valeur ouvre ses preuves (citation, URL, date).
4. **Charte** : logos, couleurs avec rôles et provenance, polices, captures, contrastes.
5. **Review & Sync** : voir P11.
6. **Rapport** : QA (score expliqué), couverture, contenus générés à valider, actions manuelles et durée, temps et coût par étape.

## Règles
- Données serveur via TanStack Query ; état local React (pas de store global).
- Aucune donnée inventée dans l'UI : une fixture est affichée avec un bandeau « données d'exemple ».
- Erreurs, états vides et run en échec gérés ; reconnexion SSE automatique.
- Édition (P1, si le temps le permet) : modification directe de champs autorisés (titres, ordre de navigation, choix d'image) ⇒ patch envoyé à l'API ⇒ nouvelle version ; demande de modification IA via endpoint séparé, patch prévisualisé avant application ; jamais de mutation silencieuse.
- Responsive (lisible sur un écran de projection 1920×1080 et sur tablette).

## Tests
Rendu de chaque page avec les fixtures ; `useRunEvents` (ordre, reprise) ; BlueprintPhone sur fixture app-blueprint (navigation, thème) ; parcours E2E essentiel (Playwright côté frontend si le temps le permet).

## Commandes
```powershell
cd frontend; npm run gen:types
cd frontend; npm run build
cd frontend; npm test
```

## Acceptation
Le scénario de `docs/DEMO_AND_JURY.md` §3 se déroule entièrement dans le Studio, en live et en replay.
