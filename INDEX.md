# Index des fichiers (v2)

- `README.md` — installation, lancement, vérifications, règles de travail en équipe, avancement
- `CLAUDE.md` — règles permanentes des agents de code ; `AGENTS.md` y renvoie (Codex, Cursor…)

## Documentation (`docs/`)
- `ARCHITECTURE.md` — stack, arborescence du dépôt, pipeline, agents/services, stockage, autonomie, Studio, sécurité
- `DECISIONS.md` — ADR v1 + v2 (ADR-015 à ADR-068)
- `EXTRACTION_AND_PROVENANCE.md` — collecte, extraction mécanique et sémantique, charte, consolidation, couverture
- `GOODBARBER_INTEGRATION.md` — inconnues, spike P01, registry, sync plan, exécution
- `OPEN_DATA.md` — API Data Fair de data.corsica (vérifiée), usages
- `IMPLEMENTATION_PLAN.md` — missions, dépendances, calendrier 36 h, définition de terminé
- `AGENT_OUTPUT_CONTRACTS.md` — nœud → prompt → schéma LLM → artefact, contrôles de conversion
- `DEMO_AND_JURY.md` — grille du jury, scénario de scène, livrables
- `GOODBARBER_FINDINGS.md` — *à créer pendant P01*

## Schémas canoniques (`schemas/`, v2.0.0)
common · project-intake · source-registry · crawl-report · source-document · asset-inventory · knowledge-fact · extraction-batch · business-dna · competitive-intelligence (P2) · mobile-strategy · brand-design · content-package · app-blueprint · final-decision-package · goodbarber-capabilities · goodbarber-sync-plan · validation-decision · qa-report · run-metrics · workflow-event · tool-policy · agent-result

## Schémas LLM (`schemas/llm/`)
llm-source-qualification · llm-fact-extraction · llm-business-dna · llm-brand · llm-mobile-strategy · llm-content-items · llm-app-architect · llm-sync-mapping

## Exemples et tests
- `schemas/examples/valid/*.json` — un exemple cohérent par schéma (fixture FICTIVE « Hôtel Les Jardins du Golfe »)
- `schemas/examples/llm/*.json` — exemples de sorties LLM
- `schemas/examples/invalid_cases.json` — 31 cas qui doivent être rejetés
- `tools/validate_kit.py` — validation complète

## Prompts runtime (`agent_prompts/`)
README · source_qualifier · fact_extractor · business_dna · brand · mobile_strategy · content_architect · app_architect · sync_mapper · qa_reviewer

## Missions Claude Code (`missions/`)
`README.md` (filiation v1 → v2) · P00 init · P01 spike GoodBarber · P02 stockage · P03 fournisseurs · P04 tranche verticale · P05 découverte/collecte/open data · P06 extraction · P07 charte · P08 DNA/stratégie/contenus · P09 architecte & sync · P10 Studio · P11 Review & Sync · P12 QA/métriques/replay/livrables

## Configuration (`config/`)
limits · models · pricing · tool_policies · review_policy · qa_rules · open_data · dna_expectations
