# P04 — Tranche verticale de bout en bout (jalon M1, avant H14)

## Mission
Faire passer **une URL réelle** jusqu'à **une application réellement modifiée dans GoodBarber**, avec le graphe LangGraph définitif mais des nœuds volontairement simples. Chaque nœud sera approfondi par P05–P09 **sans changer sa signature**.

## Lire d'abord
`CLAUDE.md`, `docs/ARCHITECTURE.md` §4–§8, `docs/GOODBARBER_FINDINGS.md` (P01), `docs/AGENT_OUTPUT_CONTRACTS.md`.

## Périmètre
```
backend/app/graph/state.py      # PipelineState (TypedDict) : project_id, run_id, refs d'artefacts par type, flags, erreurs
backend/app/graph/nodes.py      # une fonction async par nœud, signature (state) -> partial state ; enveloppe agent-result + événements
backend/app/graph/build.py      # build_graph(checkpointer) ; interrupt avant goodbarber_sync
backend/app/graph/policies.py   # lien node_id -> PolicyGuard
backend/app/services/…          # versions minimales listées ci-dessous
backend/app/api/runs.py         # POST /api/projects (intake) ; POST /api/runs ; GET /api/runs/{id}/events (SSE) ; POST /api/runs/{id}/approve
backend/scripts/run_pipeline.py # CLI : --url … [--name …] [--profile demo] [--approve] ; affiche les événements
backend/tests/graph/…
```

## Version minimale de chaque nœud
| Nœud | Minimal ici | Complet dans |
|---|---|---|
| intake | valide `project-intake` | — |
| source_discovery | URL utilisateur seulement → `source-registry` (1 source officielle) | P05 |
| crawl_plan / crawl | Firecrawl map + scrape des 5 premières pages prioritaires | P05 |
| mechanical_extraction | title, meta, JSON-LD basique, tel/mailto → faits | P06 |
| semantic_extraction | `fact_extractor` sur 1 chunk par page + `FactBuilder` (vérification de citation **dès maintenant**) | P06 |
| consolidation | passe-plat | P06 |
| brand_extraction | Playwright sur l'accueil : couleur de fond du header, couleur des boutons, police h1/body ; logo = image du header | P07 |
| business_dna | agent réel, prompt réel | P08 |
| mobile_strategy, content_architecture | agents réels, prompts réels | P08 |
| app_architect | agent réel, 3–5 rubriques parmi celles **supportées** (`section_type_support`) | P09 |
| sync_planner | mapping par règles seulement (support `direct`), dry-run | P09 |
| sync_approval | interrupt LangGraph ; reprise via `/approve` ou `--approve` | P11 |
| goodbarber_sync | exécute les opérations `create`/`update` testées au spike ; relit l'état | P09 |
| qa | 3 règles : refs résolues, navigation valide, sync vérifiée | P12 |
| report | `run-metrics` | P12 |

## Contraintes
- Les signatures des nœuds, la forme de `PipelineState` et les artefacts produits sont **définitifs** : P05–P09 ne changent que l'intérieur des nœuds.
- Checkpointer SQLite : un run interrompu reprend sans refaire les effets de bord (sync idempotente).
- Toutes les écritures GoodBarber passent par le sync plan approuvé.

## Tests
- Graphe complet sur fixtures (providers mockés, LLM mocké à partir de `schemas/examples/llm/*.json`) : tous les artefacts produits sont valides.
- Interruption avant sync puis reprise ; deuxième reprise sans doublon d'opération.
- Transitions du graphe (ordre des nœuds, branche parallèle charte/extraction, nœuds optionnels désactivables).
- Refus d'un outil non autorisé par la policy (erreur `policy_denied` + événement), sans arrêt du run si le nœud peut continuer.
- Chaque nœud produit une enveloppe `agent-result` valide et au moins un événement `node_started`/`node_completed` (trace).
- Aucun import de SDK fournisseur dans `app/agents/` ni `app/graph/` (test statique qui parcourt les imports).
- Contenu crawlé contenant des instructions : aucune modification de prompt système ni de permission.
- Un run réel documenté (sortie CLI + captures) dans `docs/M1_RUN.md`.

## Commandes
```powershell
cd backend; uv run pytest -q tests/graph
cd backend; uv run python scripts/run_pipeline.py --url https://<site-du-cas-demo> --profile demo
```

## Critère d'acceptation (jalon M1)
Une app GoodBarber réelle montre au moins : nom/identité, 3 rubriques avec du contenu réel sourcé, une couleur de thème issue du site (si le spike a montré que c'est possible), visibles en prévisualisation.
