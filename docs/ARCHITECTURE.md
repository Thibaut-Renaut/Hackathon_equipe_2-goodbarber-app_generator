# Architecture cible (v2)

> v2 : révision du kit v1 (archivé dans `archive/kit_v1_chatgpt/`). Motifs détaillés dans `docs/DECISIONS.md` (ADR-015 et suivants).

## 1. Objectif

Pipeline local, réutilisable et auditable : **nom / description / URL(s) / références → sources → faits sourcés → Business DNA → stratégie, charte, contenus → AppBlueprint → application réellement configurée dans GoodBarber → QA + rapport (sources, coût, temps)**.

Optimiser dans cet ordre (calqué sur la grille du jury, voir `docs/DEMO_AND_JURY.md`) :
1. une création de bout en bout qui **fonctionne** dans GoodBarber (critère H) ;
2. la **fidélité aux sources**, la pertinence de la personnalisation et l'autonomie (J) ;
3. une expérience de démonstration lisible (C) ;
4. la reprise du code (D), la sécurité (G), l'open data (I).

## 2. Stack retenue

| Couche | Choix | Notes |
|---|---|---|
| Environnement | **uv + Python 3.12** (fixé), Node ≥ 20, git | `python` n'est pas dans le PATH de la machine de dev : toujours passer par `uv run`. |
| Backend | FastAPI, Pydantic v2, httpx | Tâches longues hors cycle HTTP (asyncio task + état persisté). |
| Contrats | JSON Schema (`schemas/`) = source de vérité ; modèles Pydantic **générés** par `datamodel-code-generator` dans `backend/app/contracts/generated/` (jamais édités à la main) ; validation runtime par `jsonschema`. | Les schémas `schemas/llm/` sont les formats de sortie des LLM (sous-ensemble strict). |
| Orchestration | LangGraph + checkpointer SQLite (`langgraph-checkpoint-sqlite`) | Interruptions pour la validation humaine. |
| Stockage | SQLite (WAL) via SQLAlchemy 2, `create_all` (pas d'Alembic) + fichiers locaux | Artefacts versionnés en JSON sur disque, indexés en base. Base recréable. |
| Recherche & découverte | **Exa** (recherche sémantique, catégories company/people/news/publication, recherche « pages proches » du site officiel via /search — findSimilar est déprécié, presse et pages profondes) + **Tavily** (recherche web orientée agent, actualité, extraction rapide) + Firecrawl Search (secours) | Rôles complémentaires, résultats fusionnés et dédoublonnés par URL normalisée ; chaque hit garde son fournisseur et sa requête (ADR-031). |
| Collecte | **Firecrawl** principal (map + scrape : markdown, html, liens, métadonnées) ; **Playwright** pour les pages clés (styles calculés, captures mobile/desktop) et les pages JS que Firecrawl rate ; **Crawl4AI** en secours local explicite (quota Firecrawl épuisé ou échec), jamais en parallèle systématique | ADR-009 maintenu. |
| Extraction mécanique | BeautifulSoup + `extruct` (JSON-LD, microdata, Open Graph) | `extruct` à valider (ADR-019). |
| Médias | Pillow (dimensions, couleurs dominantes), hash SHA-256 | ImageHash optionnel (P2). |
| Open data | API **Data Fair** de data.corsica (vérifiée) + extensible | Voir `docs/OPEN_DATA.md`. |
| LLM | Une interface `LLMClient` (structured output + vision) ; fournisseur et modèles dans `config/models.json` | Aucun nom de modèle codé en dur. |
| Observabilité | Événements persistés + `run-metrics` (temps/coût) ; LangSmith optionnel, données minimisées | |
| Frontend | React + TypeScript + Vite + Tailwind + shadcn/ui + TanStack Query | Zustand retiré (état local React suffit). |
| Temps réel | SSE (serveur → client) ; actions via REST | |
| GoodBarber | Client MCP et/ou API, **uniquement les outils observés** au spike P01 | Template créé à la main. |

Retirés ou différés : Alembic, FTS5, RapidFuzz, ImageHash, tinycss2, Zustand, Qdrant, Redis, n8n, Cloudinary, déploiement cloud.

## 3. Arborescence du dépôt (référence pour toutes les missions)

```text
.
├── CLAUDE.md                     # règles permanentes Claude Code
├── README.md / INDEX.md
├── docs/                         # architecture, décisions, plan, démo
├── schemas/                      # JSON Schema canoniques (v2.0.0)
│   ├── llm/                      # formats de sortie LLM (strict)
│   └── examples/                 # exemples valides + invalid_cases.json (fixtures)
├── agent_prompts/                # prompts RUNTIME des agents (éditables sans toucher au code)
├── missions/                     # prompts Claude Code P00..P12 (développement)
├── config/                       # limites, modèles, prix, policies, revue, QA
├── tools/validate_kit.py         # validation schémas/exemples/config
├── backend/
│   ├── pyproject.toml
│   ├── app/
│   │   ├── main.py               # FastAPI app factory
│   │   ├── api/                  # routes REST + SSE
│   │   ├── core/                 # config, ids, errors, logging, costs, security (SSRF)
│   │   ├── contracts/            # generated/ (Pydantic) + schema_registry.py (jsonschema)
│   │   ├── storage/              # db.py, models.py, repositories.py, artifacts.py, files.py
│   │   ├── providers/            # tavily.py, firecrawl.py, browser.py, opendata.py, llm.py, goodbarber/
│   │   ├── services/             # services déterministes (voir §5)
│   │   ├── agents/               # 1 fichier par agent LLM, prompt chargé depuis agent_prompts/
│   │   └── graph/                # state.py, nodes.py, build.py, policies.py
│   ├── tests/                    # unit/, integration/, fixtures/
│   └── scripts/                  # gb_spike.py, run_pipeline.py, export_report.py
├── frontend/                     # Studio (Vite)
└── data/                         # (gitignored) projets, corpus brut, artefacts, runs, replays
```

## 4. Pipeline (nœuds LangGraph)

```text
intake ─► source_discovery ─► crawl_plan ─► crawl ─┬─► mechanical_extraction ─► semantic_extraction ─► consolidation ─► [gap_filler] ─► business_dna ─┐
                                                   └─► brand_extraction (Playwright + vision) ─────────────────────────────────────────────────────────┤
                                                                                                                                                      ▼
                                       goodbarber_capabilities (chargé au démarrage, issu du spike) ──► mobile_strategy ─► content_architecture ─► app_architect
                                                                                                                                                      │
                                                    [review_dna si review_each_stage]                                                                  ▼
qa ◄─ goodbarber_sync ◄─ sync_approval (INTERRUPT, toujours avant écriture) ◄─ sync_planner (mapping + dry-run + diff) ◄─ [review_blueprint selon autonomie]
 │
 └─► report (run-metrics, synthèse des sources, limites)
```

| Nœud | Type | Entrée → Sortie (schéma) |
|---|---|---|
| intake | service | requête → `project-intake` |
| source_discovery | service + agent (qualification) | intake → `source-registry` |
| crawl_plan / crawl | service | registry → `crawl-report` + `source-document` |
| mechanical_extraction | service | documents → faits `extraction_method=json_ld/opengraph/html` + `asset-inventory` |
| semantic_extraction | agent (par chunk) + service FactBuilder | chunks → `llm-fact-extraction` → `knowledge-fact` + `extraction-batch` |
| consolidation | service | faits → faits normalisés, doublons, contradictions, confiance |
| gap_filler | service + recherche bornée | lacunes critiques → nouveaux documents/faits (1 passe max) |
| business_dna | agent | faits → `business-dna` |
| brand_extraction | service + agent vision | styles calculés + assets + captures → `brand-design` |
| mobile_strategy | agent | DNA → `mobile-strategy` |
| content_architecture | agent | DNA + faits + assets + stratégie → `content-package` |
| app_architect | agent | tout ce qui précède + capacités → `app-blueprint` + `final-decision-package` |
| sync_planner | service + agent (mapping) | blueprint + capacités → `goodbarber-sync-plan` (dry-run) |
| sync_approval | interrupt humain | plan → `validation-decision` |
| goodbarber_sync | service | plan approuvé → opérations exécutées + vérifiées |
| qa | service (+ agent optionnel) | état local + distant → `qa-report` |
| report | service | → `run-metrics` + export Markdown des livrables |

Chaque nœud renvoie une enveloppe `agent-result` (validée), publie des `workflow-event` et est soumis à sa policy (`config/tool_policies.json`).

## 5. Agents vs services

**Agent** = appel LLM avec un prompt de `agent_prompts/` et un schéma de `schemas/llm/`. **Service** = code déterministe.

Agents (8) : `source_qualifier`, `fact_extractor`, `business_dna`, `brand`, `mobile_strategy`, `content_architect`, `app_architect`, `sync_mapper`. Optionnels : `qa_reviewer`, `competitive_analyst` (P2).

Services clés : `SourceDiscoveryService`, `CrawlPlanner`, `CrawlService`, `UrlSafety` (SSRF), `MechanicalExtractor`, `ComputedStyleSampler`, `AssetInventoryService`, `Chunker`, `FactBuilder` (vérification des citations), `Normalizer`, `Deduplicator`, `ContradictionDetector`, `ConfidenceEvaluator`, `OpenDataService`, `CapabilityRegistry`, `SyncPlanner`, `SyncExecutor`, `QaRules`, `CostTracker`, `EventBus`, `ReplayService`, `ArtifactStore`.

Règle d'or : **le LLM ne fabrique jamais d'identifiant, de provenance, de score de confiance ni de nom d'outil GoodBarber.** Il produit le format `schemas/llm/*` ; un service convertit, vérifie (ids existants, citations présentes mot pour mot) et rejette ce qui ne passe pas.

## 6. Contrat LLM → canonique (exemple de l'extraction)

1. `Chunker` découpe un document (titres, paragraphes, tableaux) et garde offsets + `heading_path`.
2. `fact_extractor` reçoit le chunk (balisé comme donnée non fiable) et renvoie `llm-fact-extraction`.
3. `FactBuilder` : pour chaque fait, recherche la `quote` dans le chunk (normalisation espaces/casse) → si absente : fait rejeté et compté dans `quotes_rejected` ; sinon crée `knowledge-fact` (`fact_kind=observed`, evidence avec offsets, `quote_verified=true`, provenance avec version du prompt).
4. `Normalizer` remplit `normalized_value` (téléphone E.164, prix `Money`, horaires `OpeningHoursSpec`, adresse).
5. `ConfidenceEvaluator` calcule `confidence` à partir des facteurs (officialité, citation vérifiée, corroboration, open data, fraîcheur).

## 7. Stockage

- `data/projects/<project_id>/raw|md|structured|styles|shots|assets/` : corpus brut (jamais supprimé).
- `data/projects/<project_id>/artifacts/<type>/v<N>.json` : artefacts versionnés (immutables ; une modification = nouvelle version).
- SQLite : `projects`, `runs`, `artifacts(type, version, path, sha256, status)`, `sources`, `documents`, `facts` (colonnes indexées + JSON), `assets`, `events`, `validation_decisions`, `sync_operations`.
- `data/runs/<run_id>/events.jsonl` + caches provider → base du **mode replay**.

## 8. Autonomie et validation humaine

- `run_settings.autonomy` (intake) :
  - `review_before_sync` (défaut) : aucune pause jusqu'à un **écran unique** « Blueprint + diff GoodBarber » ; un clic approuve puis lance la synchronisation.
  - `review_each_stage` : pause supplémentaire après le Business DNA.
  - `auto` : aucune pause intermédiaire ; décisions non bloquantes prises par `config/review_policy.json` (`decided_by.kind = auto_policy`).
- **Toute écriture GoodBarber exige une approbation humaine** quel que soit le mode (`config/limits*.json → goodbarber.require_human_approval_for_writes`).
- Les interventions humaines sont comptées et chronométrées (`run-metrics.human_wait_ms`) : elles sont « limitées et explicitées » comme l'exige le sujet.

## 9. Studio (frontend) et Live Preview

Écran principal de démo en 3 colonnes :
1. **Sources & couverture** : sources découvertes (officielles / tierces / open data / rejetées), pages collectées, faits extraits, couverture par famille.
2. **Décisions** : flux d'événements expliqués (« J'écarte X car… », « Rubrique Chambres car objectif critique… ») avec liens vers les preuves.
3. **App** :
   - avant sync : **aperçu léger du blueprint** (structure, navigation, thème, contenus réels, badges observé / adapté / généré) — c'est une maquette d'intention, pas un clone du rendu GoodBarber ;
   - après sync : **aperçu GoodBarber réel** (URL de prévisualisation si elle est intégrable, sinon captures Playwright rafraîchies à chaque opération + lien).

Écrans secondaires : Business DNA, charte, Review & Sync (diff), rapport QA, rapport coût/temps.

## 10. Résilience et sécurité

- Timeouts, retries bornés (erreurs transitoires seulement), erreurs normalisées (`agent-result.errors[].code`).
- `UrlSafety` : http/https uniquement, résolution DNS puis blocage loopback/privé/réservé, revérification à chaque redirection.
- Contenu web = donnée non fiable : encadré par des balises `<untrusted_content>` dans les prompts, jamais concaténé au prompt système ; aucune exécution de code issu du web.
- Policies par nœud ; budget coût par run (`max_cost_usd`) ; arrêt propre si dépassé.
- Secrets uniquement en variables d'environnement ; jamais dans les logs, événements, artefacts ou traces.
- GoodBarber : dry-run, approbation, idempotence, lecture avant écriture, vérification après écriture, pas de suppression ni publication automatique, arrêt si état ambigu.

## 11. Limites explicites

- Exhaustivité du web impossible : on mesure la couverture et on montre les lacunes.
- Réseaux sociaux largement fermés à la collecte automatisée : liens et métadonnées Open Graph seulement.
- Une image accessible n'est pas forcément réutilisable (`reuse_status`).
- Scores de confiance = heuristiques non calibrées.
- La qualité finale dépend des capacités réelles de GoodBarber observées au spike.
