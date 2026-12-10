# Missions Claude Code — mode d'emploi et filiation avec la v1

Donner **une mission à la fois** à Claude Code (copier le fichier ou écrire « exécute missions/P0x_… »). Ordre et parallélisme : `docs/IMPLEMENTATION_PLAN.md`. Chaque mission se termine par un rapport (fichiers, choix, tests, résultats, limites, points à valider).

## Ce qui vient de la v1 (ChatGPT) et ce qui a changé

La v2 **part de la v1** (archivée dans `archive/kit_v1_chatgpt/prompts/`) : missions, règles, critères d'acceptation et principes ont été conservés. Les changements portent sur l'ordre (GoodBarber d'abord), la précision (arborescence, interfaces, tests, commandes) et les points corrigés par la revue.

| v1 | v2 | Ce qui est conservé | Ce qui change |
|---|---|---|---|
| P00 Init | P00 | stack, CLAUDE.md, `.env.example`, tests smoke, stop si conflit, pas de Redis/Qdrant/n8n | uv + Python 3.12, contrats Pydantic générés depuis `schemas/`, arborescence imposée |
| — | **P01 Spike GoodBarber** | principe « ne pas inventer de capacité » (v1 P02/P09) | nouvelle mission, H0–H4 : prouver les capacités réelles avant de construire |
| P01 Contrats & base | P00 (contrats) + P02 | tables, WAL, fichiers sur disque, versions, pas de suppression, validation avant persistance, tests valides/invalides | pas d'Alembic ni FTS5 ; ArtifactStore immuable ; EventBus et CostTracker ajoutés |
| P02 Adaptateurs | P03 | Exa, Tavily, Firecrawl, Playwright, LLM, LangSmith, timeouts, retries, erreurs normalisées, secrets, contenu web non fiable | interfaces typées, PolicyGuard, UrlSafety, fusion multi-recherche, Crawl4AI en secours, `run_agent` qui charge `agent_prompts/` |
| — | **P04 Tranche verticale** | graphe v1 P06 | nouvelle mission : une app réelle dans GoodBarber avant H14 |
| P03 Source Discovery | P05 | processus en 9 étapes, officialité prouvée, homonymes, rejets conservés, couverture | open data data.corsica, contribution mesurée de chaque fournisseur |
| P04 Crawling & assets | P05 (crawl) + P07 (charte, médias) | liste complète de la charte, inventaire média, distinction déclaré/calculé/vision, vision limitée, sécurité, droits | styles calculés Playwright (plutôt que tinycss2), états hover/focus, LogoRanker |
| P05 Extraction | P06 | familles, preuve obligatoire, pas de fusion de contradictions, faits peu pertinents conservés, temporalité, prix avec devise, `no_relevant_facts`, 1 réparation | vérification mot pour mot des citations, l'extracteur n'émet que des observations (inférences dans le DNA), normalisation, confiance déterministe |
| P06 LangGraph | P04 (+ P11) | état typé, checkpoint, interruptions, ToolPolicy, refus journalisé, reprise sans doublon, tests de transitions/refus/reprise, pas d'appel SDK direct | nœuds définitifs dès la tranche verticale |
| P07 Business DNA | P08 | 12 modules, observed/inferred, fact_ids, contradictions, dates, couverture, lacunes, questions à l'utilisateur, concurrents directs/indirects/inspirations | modules fixes dans le schéma, complétude calculée (`config/dna_expectations.json`), gap filler borné |
| P08 Strategy/Brand/Content | P08 (+ P07 pour la marque) | champs de chaque recommandation, charte existante d'abord, existing/adapted/generated, aucun fait non sourcé | contenus structurés (dates, prix, lieux), contrôle heuristique des contenus générés |
| P09 Blueprint & GoodBarber | P09 | étapes 1 à 5, statuts de mapping, dry-run, approbation, suppression désactivée, vérification | registre issu du spike, `goodbarber-sync-plan`, validation des arguments contre `input_schema`, capture de la prévisualisation |
| P10 Frontend | P10 | écrans, preview pilotée par le blueprint, versions, édition par patchs, SSE résilient, TanStack Query | Studio 3 colonnes, prévisualisation GoodBarber réelle après sync, Zustand retiré |
| P11 Validation | P11 | confiance explicable non auto-déclarée, approve/reject/needs_changes/defer, reprise, audit, tests | une validation unique par défaut, modes d'autonomie, écriture toujours approuvée par un humain |
| P12 QA | P12 | tests déterministes, jeu de référence, précision/rappel, LangSmith minimisé, rapport QA | mode replay, run-metrics (temps/coût), export des livrables du sujet |

## Prompts runtime

Les prompts que **les agents** utilisent pendant l'exécution sont dans `agent_prompts/` (voir son README). Ils ne sont pas dans les missions et ne doivent jamais être recopiés dans le code.
