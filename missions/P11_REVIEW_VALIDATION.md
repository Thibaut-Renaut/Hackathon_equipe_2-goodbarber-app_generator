# P11 — Confiance, validation humaine et reprise (Review & Sync)

> Reprend le prompt v1 P11 (confiance explicable, UI de validation, reprise LangGraph). Changement (ADR-023) : une validation unique par défaut avant l'écriture GoodBarber ; pause DNA en option.

## Mission
Écran et API de validation : l'humain voit ce qui va être créé, d'où vient chaque information, ce qui est généré, et approuve, corrige, rejette ou reporte. Le workflow reprend depuis le bon nœud.

## Lire d'abord
`CLAUDE.md`, `docs/ARCHITECTURE.md` §8, schémas `validation-decision`, `goodbarber-sync-plan`, `app-blueprint`, `config/review_policy.json`.

## Périmètre
```
backend/app/api/review.py              # GET /api/runs/{id}/review ; POST /api/runs/{id}/decisions
backend/app/services/review.py         # applique une décision : patch JSON -> nouvelle version ; choix du nœud de reprise
backend/app/services/auto_policy.py    # décisions automatiques non bloquantes (mode auto)
frontend/src/pages/ReviewSync.tsx
backend/tests/review/…
```

## Confiance (règles v1)
Jamais le score auto-déclaré du LLM. Indicateur explicable calculé par `ConfidenceEvaluator` (officialité, preuve, citation vérifiée, corroboration, open data, fraîcheur, cohérence temporelle) ; facteurs affichés ; libellé « heuristique, non calibré ».

## Écran Review & Sync
- Résumé : archétype, pitch, rubriques, thème, nombre d'éléments observés / adaptés / générés.
- Diff GoodBarber : créations, mises à jour, inchangés, actions manuelles (durées).
- Pour chaque élément : valeur proposée, nature (observed/inferred/generated), source et citation, confiance + facteurs, contradiction éventuelle, statut.
- Actions : approve / reject / needs_changes / defer ; commentaire ; patch (édition d'un champ autorisé).
- Bouton unique « Approuver et synchroniser ».

## Modes d'autonomie
- `review_before_sync` (défaut) : interruption unique avant `goodbarber_sync`.
- `review_each_stage` : interruption supplémentaire après `business_dna`.
- `auto` : décisions non bloquantes par `auto_policy` (`decided_by.kind = auto_policy`, règle citée) ; **l'écriture GoodBarber reste approuvée par un humain** (`limits.goodbarber.require_human_approval_for_writes`).

## Reprise LangGraph
`approved` ⇒ reprise du checkpoint ; `needs_changes` ⇒ patch appliqué sur une nouvelle version puis reprise au nœud aval concerné (`resume_node`) ; `rejected` ⇒ arrêt propre, aucune donnée brute supprimée ; `deferred` ⇒ run en pause.

## Tests (v1 conservés)
Décision persistée + audit trail ; version approuvée enregistrée ; reprise correcte ; approbation, rejet, correction, interruption ; écriture GoodBarber impossible sans décision humaine même en mode auto ; temps d'attente humaine comptabilisé dans `run-metrics`.

## Commandes
```powershell
cd backend; uv run pytest -q tests/review
cd frontend; npm test
```
