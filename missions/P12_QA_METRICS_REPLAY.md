# P12 — QA, évaluation, observabilité, replay et livrables

> Reprend le prompt v1 P12 (tests déterministes, évaluation IA, LangSmith, rapport QA) + les livrables exigés par le sujet (synthèse sources, temps et coût) et le mode replay.

## Mission
Garantir la qualité de bout en bout, mesurer, préparer la démo et produire les livrables.

## Lire d'abord
`CLAUDE.md`, `docs/DEMO_AND_JURY.md`, schémas `qa-report`, `run-metrics`, `workflow-event`, `config/qa_rules.json`, `config/pricing.json`.

## Périmètre
```
backend/app/services/qa_rules.py      # règles de config/qa_rules.json + readiness_score
backend/app/services/replay.py        # ReplayService
backend/app/services/report.py        # export Markdown des livrables
backend/app/agents/qa_reviewer.py     # optionnel
backend/tests/e2e/…                   # 3 cas (hôtel/tourisme, association, commerce) sur corpus enregistrés
backend/tests/eval/                   # jeu de référence annoté + script de mesure
backend/scripts/export_report.py
```

## Tests déterministes (v1)
Validation JSON/Pydantic ; provenance obligatoire ; couverture de tous les chunks ; cohérence des références ; déduplication sans perte de source ; SSRF ; permissions outils ; reprise LangGraph ; idempotence GoodBarber ; diff blueprint ; reconnexion SSE ; rendu de l'aperçu.

## Évaluation IA (v1)
Jeu de référence annoté pour 2–3 sites : sources attendues, faits attendus, contradictions, charte (couleurs/polices/logo), rubriques attendues, contenus adaptés. Mesurer précision, rappel, taux de faits sans preuve vérifiée, taux de JSON valide, contribution de chaque fournisseur de recherche (Exa/Tavily/Firecrawl), pertinence des rubriques, latence, coût. Ne jamais présenter un score de confiance comme une précision mesurée.

## QA d'un run
Règles de `config/qa_rules.json` (méthode `rule`), lecture de l'état GoodBarber réel (`remote_read`), revue sémantique optionnelle (`llm_review`) ; `readiness_score` (Application Readiness Score) + 5 sous-scores `axis_scores` (identité visuelle, structure des rubriques, qualité des contenus, fiabilité des informations, navigation) = formule documentée dans `config/qa_rules.json`, jamais inventée (ADR-090) ; problèmes bloquants et actions recommandées.

## Métriques et coût
`run-metrics` par nœud (durée, attente humaine, appels LLM, tokens, appels fournisseurs) ; coût calculé avec `config/pricing.json` (null si prix inconnu, affiché comme tel).

## Observabilité
Événements persistés + logs JSON. LangSmith optionnel (prompts versionnés, latences, erreurs, tokens) avec masquage des clés, données personnelles et contenus bruts non nécessaires.

## Mode replay
- Enregistrer un run live : événements, réponses des fournisseurs (cache), sorties LLM, artefacts.
- Rejouer : mêmes événements avec un rythme configurable (×1, ×4), sans appel externe, sauf la synchronisation GoodBarber si `--live-sync`.
- Le Studio indique clairement « replay ».

## Livrables (export `data/projects/<id>/report.md`)
Sources utilisées (par type, fournisseur, licence open data), résultats (rubriques, contenus, charte), étapes automatiques vs interventions humaines (avec durées), limites constatées (couverture, accès bloqués, capacités GoodBarber manquantes), approfondissements réalisés ou envisagés, **temps et coût de génération**.

## Commandes
```powershell
cd backend; uv run pytest -q
cd backend; uv run python scripts/export_report.py --project <project_id>
uv run --no-project --python 3.12 --with "jsonschema[format-nongpl]" python tools/validate_kit.py
```

## Acceptation
3 cas de bout en bout passent ; un replay de démo enregistré et rejoué ; rapport Markdown complet ; procédure de diagnostic documentée dans le README (où regarder quand un nœud échoue).
