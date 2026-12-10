# Plan de développement (36 h)

## Principe : risque d'abord, tranche verticale ensuite, profondeur enfin

1. **Lever le risque GoodBarber** (P01) en parallèle de l'initialisation (P00).
2. **Tranche verticale** (P04) : URL → app réelle dans GoodBarber, en version minimale, **avant H14**.
3. Ensuite seulement : approfondir chaque étage (P05–P09), le Studio (P10), la validation (P11), le QA et la démo (P12).

Une mission = un prompt de `missions/` donné tel quel à Claude Code. Ne pas lancer deux missions qui modifient les mêmes fichiers en parallèle.

## Missions

| # | Mission | Livrable principal | Dépend de | Parallélisable avec |
|---|---|---|---|---|
| P00 | Initialisation | dépôt git, uv/Python 3.12, backend + frontend qui démarrent, contrats générés, CI locale | — | P01 |
| P01 | Spike GoodBarber | catalogue brut, `goodbarber-capabilities` v1, `GOODBARBER_FINDINGS.md`, client minimal | accès GB | P00 |
| P02 | Stockage & artefacts | SQLite, ArtifactStore versionné, repositories, EventBus, CostTracker | P00 | P03 |
| P03 | Fournisseurs | Exa, Tavily, Firecrawl (+ Crawl4AI secours), fusion des recherches, Playwright, OpenData, LLMClient (structured + vision), UrlSafety | P00 | P02 |
| P04 | **Tranche verticale** | graphe LangGraph minimal de bout en bout + script CLI | P01, P02, P03 | — |
| P05 | Découverte, collecte, open data | Source Registry complet, CrawlPlanner, Coverage Ledger, OpenDataService | P04 | P07 |
| P06 | Extraction & provenance | MechanicalExtractor, Chunker, fact_extractor, FactBuilder, consolidation, confiance | P04 | P07 |
| P07 | Charte & médias | ComputedStyleSampler, AssetInventory, agent brand, mobile_theme | P04 | P05, P06 |
| P08 | DNA, stratégie, contenus | agents business_dna, mobile_strategy, content_architect (+ gap_filler) | P06 | P10 (UI) |
| P09 | Architecte & sync GoodBarber | app_architect, SyncPlanner, sync_mapper, SyncExecutor, vérification | P01, P08 | P10 |
| P10 | Studio (frontend) | 3 colonnes, SSE, aperçu blueprint, prévisualisation réelle, écrans DNA/charte/rapport | P02 (API), fixtures | P05–P09 |
| P11 | Review & Sync | écran de validation unique, patchs, reprise LangGraph, modes d'autonomie | P09, P10 | — |
| P12 | QA, métriques, replay, livrables | règles QA, run-metrics, mode replay, rapport Markdown, tests 3 cas | tous | — |

## Calendrier indicatif (équipe de 3–4)

| Créneau | Dev A (backend cœur) | Dev B (GoodBarber) | Dev C (front) | Dev D (données) |
|---|---|---|---|---|
| H0–H4 | P00 | P01 spike + template manuel | maquette Studio sur fixtures | choix du cas démo + 2 secours ; repérage open data |
| H4–H8 | P02 | P01 suite (findings, client) | P10 squelette (fixtures `schemas/examples/valid`) | P03 |
| H8–H14 | P04 tranche verticale (avec B) | P04 partie sync | P10 SSE + aperçu | P05 |
| **H14** | **Jalon M1 : une app créée dans GoodBarber depuis une URL** | | | |
| H14–H22 | P06 | P09 | P10 écrans | P07 |
| H22–H28 | P08 | P09 + P11 | P11 | P05/P07 finitions, open data |
| **H28** | **Jalon M2 : pipeline complet sur le cas démo, gel des fonctionnalités** | | | |
| H28–H33 | P12 | tests réels GB | polish UI | tests 3 cas, enregistrement du replay |
| H33–H36 | répétitions, captures de secours, README final, rapport | | | |

## Définition de « terminé » pour chaque mission

- tests de la mission verts (`uv run pytest …`) ;
- `uv run --no-project --python 3.12 --with "jsonschema[format-nongpl]" python tools/validate_kit.py` vert ;
- aucune capacité GoodBarber supposée ; aucun secret commité ;
- rapport de fin : fichiers modifiés, choix, tests exécutés et résultats, limites, points à valider ;
- commit sur une branche dédiée (si l'équipe a validé l'usage de git par Claude Code).

## Ce qui est hors MVP (P2, seulement si M2 est atteint)

Analyse concurrentielle, chronologie « Internet Archaeologist », génération d'images/logos, réseaux sociaux au-delà des liens, édition fine du blueprint dans l'UI, LangSmith.
