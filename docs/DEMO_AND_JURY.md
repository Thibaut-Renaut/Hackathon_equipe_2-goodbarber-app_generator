# Démonstration, grille du jury et livrables

## 1. Grille (sujet, page 2)

Lecture retenue : **1 = critère le plus important** (à confirmer auprès des coachs).

| Rang | Critère | Ce qui y répond dans le kit |
|---|---|---|
| 1 | H. Avancement du prototype | Spike GoodBarber H0–H4, tranche verticale avant H14, app réelle dans GoodBarber, mode replay |
| 2 | J. Personnalisation, fidélité aux sources, autonomie | Faits sourcés à citation vérifiée, observed/inferred/generated, archétypes d'app, une seule validation |
| 3 | C. Expérience utilisateur | Studio 3 colonnes, décisions expliquées, aperçu puis prévisualisation réelle |
| 4 | B. Nouvelles fonctionnalités | Rubrique « À découvrir » open data, badge « contenu vérifié / généré », rapport de couverture |
| 5 | A. Scénarios d'usage | Archétypes (`mobile-strategy.app_archetype`) : hôtel ≠ boulangerie ≠ association |
| 6 | E. Écosystème | Description GoodBarber + open data + fournisseurs (à rédiger dans le README final) |
| 7 | D. Code structuré | Schémas versionnés, contrats générés, missions, tests, `validate_kit.py` |
| 8 | G. Sécurité | SSRF, contenu web non fiable, policies, dry-run, approbation, pas de suppression |
| 9 | F. Mobilité | Natif GoodBarber (apps natives/PWA, hors connexion selon offre) : argument, pas de code |
| 10 | I. Open data Corsica | `docs/OPEN_DATA.md` |

## 2. Choix du cas de démonstration (à faire à H0)

Critères : organisation **corse**, présence en ligne riche (site + au moins un réseau + presse ou annuaire), identité visuelle claire, données open data exploitables (classement, lieux, événements), pas de données sensibles. Prévoir 2 cas de secours d'archétypes différents (ex. association culturelle, commerce) pour montrer l'adaptation.

## 3. Scénario de scène (6–8 min)

1. (30 s) Problème : présence dispersée → app clés en main.
2. (1 min) Saisie d'une URL ; le Studio montre les sources trouvées, celles rejetées (homonyme) et l'open data.
3. (1 min 30) Faits extraits avec citations ; la charte mesurée ; le Business DNA (observé vs inféré).
4. (1 min) Décisions : archétype, rubriques, ce qui est écarté et pourquoi (« pas d'actualités inventées »).
5. (30 s) Écran Review & Sync : diff, une seule validation humaine.
6. (1 min 30) Synchronisation réelle, puis **prévisualisation GoodBarber**.
7. (1 min) Rapport : couverture, contenus générés à valider, actions manuelles (durée), temps et coût du run.
8. (30 s) Même système, autre archétype (run rejoué) : architecture différente.

Le run principal est joué en **mode replay** (données d'un run live enregistré la veille), avec une vraie synchronisation GoodBarber si le réseau le permet ; sinon captures de secours.

## 4. Livrables exigés et où ils sont produits

| Livrable | Production |
|---|---|
| Prototype réutilisable + démo de bout en bout | Studio + pipeline ; `backend/scripts/run_pipeline.py` |
| App réelle dans GoodBarber (back-office + prévisualisation) | `goodbarber_sync` + captures `goodbarber-sync-plan.preview` |
| Code source + doc (installation, configuration, architecture, choix) | README racine, `docs/`, `docs/DECISIONS.md` |
| Synthèse des sources, résultats, limites, approfondissements, temps et coût | `report` : export Markdown `data/projects/<id>/report.md` à partir de `source-registry`, `qa-report`, `run-metrics` |
| Étapes automatiques vs interventions humaines | `run-metrics` (human_wait_ms, human_interventions) + `manual_checklist` |
