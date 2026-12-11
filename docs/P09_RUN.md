# P09 — run réel jusqu'au dry-run GoodBarber (2026-12-10)

Mission : `missions/P09_ARCHITECT_GOODBARBER_SYNC.md`. Décision : ADR-073.

## Commande

```powershell
cd backend; uv run python scripts/run_pipeline.py --url https://www.corsica-ferries.co.uk/ --name "Corsica Ferries" --location "Corse" --profile demo
```

Sans `--approve` : le run s'arrête à `sync_approval`, **aucune écriture GoodBarber**.

## Résultat

Run `run_01M9GJGCT2GNZA0GME2TDQG3VD`, projet `prj_01M9GJGCQGKBNHJ5GW0GRSTH5S`, statut `awaiting_approval` (≈ 7 min 15 s, dont 2 min pour `app_architect`).
Le `sync_planner` a pris **1,2 s** (snapshot distant : 4 lectures).

Événement publié : « Dry-run GoodBarber : 8 création(s), 1 mise(s) à jour, 2 inchangé(s), 3 action(s) manuelle(s), 0 proposition(s) rejetée(s) ».

| Diff | Élément | Détail |
|---|---|---|
| inchangé | nom de l'app | `app.name = Corsica Ferries` déjà en place (relu) |
| inchangé | titre du header | `title.text = Corsica Ferries` déjà en place (relu) |
| mise à jour | palette | header `#FFED00` → `#EBEBEB`, principale `#FFED00` → `#252B6A` |
| création ×4 | rubriques | Corsica Club, Fret, Aide connexion (articles) ; Réserver, Aide (liens `GBModuleTypeClickto`) |
| création ×3 | articles | un par rubrique articles |
| manuel ×3 | checklist | polices (Montserrat), remplir les liens « Réserver » et « Aide » |

- Blueprint : 6 rubriques, toutes réalisables par les règles ⇒ l'agent `sync_mapper` **n'a pas été appelé** (comportement voulu : il ne traite que ce que les règles ne mappent pas).
- `final-decision-package:v1` : 20 faits retenus, 14 écartés avec motif, 4 questions ouvertes, 5 décisions humaines dont 3 reliées à des rubriques (`related_refs`) ; `app_blueprint.selection.final_decision_ref` renseigné.

## Agent `sync_mapper` en réel (appel isolé, lecture seule)

Rubrique `booking` sans fallback ajoutée au blueprint d'exemple, registre réel, snapshot réel ci-dessus.
`gpt-6.2-sol` : 2 appels (une réparation), 38,6 k tokens en entrée, 0,9 k en sortie, 14,5 s. Sortie conforme au schéma strict ; l'agent a choisi `manual_required` (extension de réservation non automatisable) et proposé 2 tâches manuelles ; 0 opération, donc 0 rejet. Plan final `awaiting_approval`.
La réparation venait d'un mapping sur un sous-élément (`sec_booking:1`) : ce cas est désormais accepté par le contrôle (une réparation de moins).

## Tests

`backend/tests/goodbarber/` (client GoodBarber simulé à partir des vraies réponses du spike, `fixtures/spike/`) et `backend/tests/graph/test_sync_mapper_node.py` :
blueprint avec nom d'outil ⇒ invalide ; type non réalisable ⇒ fallback, sinon manuel + agent ; proposition valide acceptée (marqueur de catégorie traduit, dépendance, brouillon) ; arguments invalides ⇒ rejet tracé, jamais corrigé ; 9 propositions interdites rejetées (capacité inventée, suppression, lecture non exécutable, élément déjà mappé, secret, publication, id de catégorie brut, dépendance absente, JSON illisible) ; rubrique déjà présente non recréée ; diff contre le snapshot du spike ; écriture sans approbation ⇒ refus ; exécution vérifiée (articles en brouillon) ; ré-exécution ⇒ aucune écriture, même avec un journal local vierge ; état ambigu ⇒ `aborted_ambiguous_state`, opérations suivantes non tentées ; capacité non relisible refusée par l'exécuteur.

## Test complet depuis le formulaire `/demo`, avec écriture dans l'app de test

Formulaire : « Casanova 1887 », « Haute-Corse », sans URL, case « Aller jusqu'à GoodBarber » cochée. Run `run_01M9GKVHVSRJGRG2P25QAJ5NZV`.

| Étape | Durée |
|---|---|
| découverte des sources | 19 s |
| plan de crawl + crawl (9 pages officielles + 4 tierces) | 70 s |
| extraction IA ∥ charte | 41 s ∥ 49 s |
| consolidation + gap filler | 4 s |
| Business DNA | 94 s |
| stratégie mobile | 46 s |
| contenus | 40 s |
| architecte (blueprint + décision) | 67 s |
| plan GoodBarber (snapshot + diff) | 1,4 s |
| **plan prêt à approuver** | **6 min 35 s** |
| approbation humaine (non comptée) | 17 s |
| écriture GoodBarber | 38 s |
| **total machine** | **7 min 14 s** |

Plan : 15 opérations (nom, titre, palette, 4 rubriques, 8 articles), 2 tâches manuelles (polices, contenu de la rubrique Contact).
Résultat : 9 opérations écrites et relues (nom, titre, palette, rubrique « Spécialités et coffrets » + ses 4 articles, rubrique « Pause repas à Corte »). La catégorie de cette 2ᵉ rubrique n'était toujours pas visible côté MCP après ~20 s ; l'exécuteur a traité ce retard comme un état ambigu et a arrêté le plan (6 opérations non tentées). **Corrigé** (ADR-073) : ce cas devient un échec `not_found` limité aux articles de la rubrique, l'attente passe à 30 s, et la relance du même plan termine sans doublon (test `test_category_lag_fails_only_its_articles_then_rerun_completes`).

## Pas encore fait

- Terminer le plan Casanova sur l'app de test : relancer l'exécution du même plan approuvé (`goodbarber_sync_plan:v2`) ; les 9 opérations déjà vérifiées ne sont pas rejouées (journal + relecture).
- Le premier run du jour (attente d'approbation) n'a pas été approuvé : il peut être abandonné.
- Les rubriques lien (`GBModuleTypeClickto`) sont créées sans destination : `link.target` n'a jamais été testé en réel, la destination reste une tâche manuelle.
