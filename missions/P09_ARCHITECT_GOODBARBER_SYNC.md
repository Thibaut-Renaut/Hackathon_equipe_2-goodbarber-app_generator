# P09 — Final App Architect, mapping GoodBarber et synchronisation

> Reprend le prompt v1 P09 (étapes 1 à 5) en s'appuyant sur le registre réel issu du spike P01.

## Mission
Construire l'AppBlueprint (indépendant de GoodBarber) et le Final Decision Package, puis le plan de synchronisation (mapping + dry-run + diff), et exécuter la synchronisation approuvée avec vérification.

## Lire d'abord
`CLAUDE.md`, `docs/GOODBARBER_INTEGRATION.md`, `docs/GOODBARBER_FINDINGS.md`, `data/goodbarber/capabilities_v*.json`, schémas `app-blueprint`, `final-decision-package`, `goodbarber-sync-plan`, `goodbarber-capabilities`, `schemas/llm/llm-app-architect.schema.json`, `schemas/llm/llm-sync-mapping.schema.json`, `agent_prompts/app_architect.md`, `agent_prompts/sync_mapper.md`.

## Périmètre
```
backend/app/agents/app_architect.py
backend/app/agents/sync_mapper.py
backend/app/services/blueprint_builder.py   # llm-app-architect -> app-blueprint + final-decision-package (sec_* ids, vérif. refs)
backend/app/services/capability_registry.py # charge/valide le registre ; requêtes : support(section_type), capability(id)
backend/app/services/sync_planner.py        # snapshot distant, règles directes, sync_mapper pour le reste, validation des arguments, diff
backend/app/services/sync_executor.py       # exécution idempotente + vérification
backend/app/services/preview_capture.py     # capture de la prévisualisation GoodBarber (Playwright) si URL disponible
backend/tests/goodbarber/…
```

## Étape 1 — Blueprint indépendant
Identité, objectifs/audiences, parcours, navigation, accueil, rubriques (`section_type` interne + fallbacks), contenus/médias, thème (copie figée du `mobile_theme`), justifications et références. **Aucun nom d'outil GoodBarber** (le schéma l'interdit). L'architecte reçoit `section_type_support` pour ne proposer que des rubriques réalisables (sinon fallback ou action manuelle).

## Étape 2 — Capability Registry
Chargé depuis le spike ; uniquement les capacités observées ; jamais d'outil, argument ou endpoint inventé.

## Étape 3 — Mapping
Statuts `direct`, `approximate`, `manual_required`, `unsupported`, `not_mapped`, avec compromis expliqués et alternative si nécessaire. Règles d'abord, `sync_mapper` ensuite.

## Étape 4 — Sync plan
Snapshot de l'état distant ; opérations ordonnées avec dépendances ; `arguments_json` parsé puis validé contre `input_schema` (invalide ⇒ rejeté) ; clé d'idempotence ; diff lisible (créations, mises à jour, inchangé, manuel) ; dry-run. Suppression et publication désactivées.

## Étape 5 — Exécution et vérification
Après `validation-decision` approuvée seulement ; lecture avant création (pas de doublon) ; IDs distants conservés (`remote_id_map`) ; relecture après écriture ; arrêt sur état ambigu ; capture de la prévisualisation ; checklist manuelle mise à jour.

## Tests
Blueprint avec outil GoodBarber ⇒ invalide ; section non supportée ⇒ fallback ou manuel ; arguments invalides ⇒ opération rejetée ; ré-exécution d'un plan déjà exécuté ⇒ aucune nouvelle création ; écriture sans approbation ⇒ refus ; réponse ambiguë ⇒ `aborted_ambiguous_state` (client GoodBarber mocké à partir des réponses réelles du spike).

## Commandes
```powershell
cd backend; uv run pytest -q tests/goodbarber
cd backend; uv run python scripts/run_pipeline.py --url https://<site-du-cas-demo> --profile demo --approve
```

## Acceptation
Blueprint valide ; registre sourcé ; aucune capacité fictive ; template manuel documenté ; dry-run et diff fonctionnels ; sync seulement après approbation ; rapport de vérification ; prévisualisation capturée.
