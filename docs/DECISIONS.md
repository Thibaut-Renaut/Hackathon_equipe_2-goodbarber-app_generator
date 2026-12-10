# Registre des décisions d'architecture

Statuts : **Adopté**, **Remplacé** (par l'ADR indiqué), **À valider** (dépend d'une vérification ou d'un accord d'équipe).

## v1 (kit initial)

| ID | Décision | Statut | Motif |
|---|---|---|---|
| ADR-001 | React + TypeScript + Vite | Adopté | UI rapide |
| ADR-002 | FastAPI + Python | Adopté | Services, intégrations et IA |
| ADR-003 | LangGraph | Adopté | Workflow contrôlé, checkpoint, human-in-the-loop |
| ADR-004 | Business DNA modulaire | Adopté (renforcé par ADR-018) | Sous-profils indépendants |
| ADR-005 | Extraction large puis sélection | Adopté | Limiter les pertes prématurées |
| ADR-006 | SQLite + fichiers locaux | Adopté (précisé par ADR-021) | Simplicité locale |
| ADR-007 | Qdrant et Redis différés | Adopté | Pas de besoin démontré |
| ADR-008 | n8n écarté | Adopté | Orchestration déjà assurée par LangGraph |
| ADR-009 | Firecrawl principal, Crawl4AI fallback | Adopté (rétabli par ADR-031) | Éviter les crawlers redondants ; secours local si quota/échec |
| ADR-010 | Template GoodBarber créé manuellement | Contrainte projet | API/MCP ne le génèrent pas |
| ADR-011 | Capability Registry GoodBarber | Adopté | N'utiliser que les outils réellement exposés |
| ADR-012 | Preview React alimentée par AppBlueprint | Remplacé par ADR-022 | |
| ADR-013 | Images existantes prioritaires | Adopté | Contrôle et rapidité ; pas de génération par défaut |
| ADR-014 | LangSmith avec minimisation des données | Adopté (optionnel) | Observabilité sans fuite |

## v2 (revue critique du kit)

| ID | Décision | Statut | Motif |
|---|---|---|---|
| ADR-015 | **GoodBarber d'abord** : spike P01 à H0–H4, puis tranche verticale de bout en bout avant H14 | Adopté | Risque n°1 et critère H ; le blueprint doit être conçu à partir des capacités réelles, pas l'inverse. |
| ADR-016 | Tavily seul pour la recherche ; Exa et Crawl4AI retirés | **Remplacé par ADR-031** | Proposé lors de la revue, refusé par l'équipe : l'objectif prioritaire est de maximiser les données collectées. |
| ADR-017 | Schémas LLM séparés (`schemas/llm/`, sous-ensemble strict) + conversion par services | Adopté | Les sorties structurées strictes refusent `if/then`, `oneOf`, objets libres. Le LLM ne génère ni ids, ni provenance, ni confiance. |
| ADR-018 | Schémas canoniques v2.0.0 : ids typés par préfixe, 12 modules DNA fixes, contenu structuré, `section_type` enum interne, règles conditionnelles observed/inferred/user_provided/generated | Adopté | Corrige les objets libres et la contradiction « preuve obligatoire même pour une inférence » de la v1. |
| ADR-019 | `extruct` pour JSON-LD/microdata/Open Graph | À valider | Évite de réécrire ces parseurs ; nouvelle dépendance. |
| ADR-020 | Charte graphique = styles **calculés** par Playwright sur des éléments clés + 1 appel vision pour attribuer les rôles ; tinycss2 retiré | Adopté | Le CSS brut contient des centaines de couleurs de framework (bruit). |
| ADR-021 | Pas d'Alembic ni FTS5 : `create_all`, base recréable ; artefacts immuables en JSON versionné | Adopté | Hackathon : migrations inutiles, recherche plein texte non nécessaire. |
| ADR-022 | Studio 3 colonnes ; aperçu léger du blueprint avant sync, **aperçu GoodBarber réel** après sync (iframe si possible, sinon captures Playwright) | Adopté | Le sujet exige la prévisualisation GoodBarber ; un clone React fidèle serait long et faux. |
| ADR-023 | Une seule validation humaine par défaut (écran Review & Sync) ; `review_each_stage` en option ; toute écriture GoodBarber reste approuvée par un humain | Adopté | Autonomie (critère J) + rythme de démo, sans affaiblir la sécurité. |
| ADR-024 | Open data : intégration Data Fair de data.corsica (`/data-fair/api/v1/datasets`, `/lines`) comme source, corroboration et contenu | Adopté | Critère I ; API vérifiée le 2026-12-10 (887 jeux de données). |
| ADR-025 | Mode **replay** + profil de limites `demo` | Adopté | Démo sur scène de 5–10 min ; un run live complet peut dépasser ce temps. |
| ADR-026 | `run-metrics` + `config/pricing.json` (prix saisis par l'équipe) | Adopté | Livrable « estimation du temps et du coût de génération ». |
| ADR-027 | Modèles LLM dans `config/models.json`, jamais en dur | Adopté | Changer de modèle sans toucher au code ; comparer coût/qualité. |
| ADR-028 | uv + Python 3.12 fixé | Adopté | `python` absent du PATH ; Python 3.14 trop récent pour certaines dépendances. |
| ADR-029 | Analyse concurrentielle, « Internet Archaeologist », Mobile Opportunity Score : P2 (bonus) | Adopté | Coût élevé, faible poids dans la grille ; risque de scores non fondés. |
| ADR-031 | **Exa + Tavily + Firecrawl conservés** avec rôles distincts (Exa : découverte sémantique, entités, pages similaires, presse ; Tavily : recherche web/actualité orientée agent ; Firecrawl : map/scrape, search en secours) ; Crawl4AI en secours local ; fusion et dédoublonnage des résultats ; quotas par fournisseur dans `config/limits.json` | Adopté (décision équipe) | Maximiser la couverture des sources. Le risque de débogage est contenu par les interfaces `SearchProvider` / `Crawler` et des tests sur fixtures ; la contribution de chaque fournisseur est mesurée (hits uniques retenus) dans le rapport. |
| ADR-032 | Modèles Pydantic générés par `backend/scripts/gen_contracts.py` (datamodel-codegen, paquets `generated/` et `generated/llm/`) + index `ROOT_MODELS` schéma → classe racine, accès via `app.contracts.models.model_for()` | Adopté (P00) | Les noms de classes dérivés des `title` accentués sont illisibles (ex. run-metrics) ; l'index évite de modifier les schémas pour le générateur. La classe racine est vérifiée contre les `required` du schéma. |
| ADR-033 | Frontend : Tailwind v4 via `@tailwindcss/vite` ; initialisation shadcn/ui reportée à P10 | Adopté (P00) ; remplacée par ADR-041 | Le Studio vide n'a besoin d'aucun composant ; `shadcn init` ajoute clsx, tailwind-merge, class-variance-authority, lucide-react : à valider au moment de P10. |
| ADR-034 | Clients Exa, Tavily, Firecrawl et Data Fair en **httpx direct** (pas de SDK) ; réglages et URL d'API dans `config/providers.json` ; Firecrawl **v2** ; Exa `/findSimilar` (déprécié) remplacé par `/search` + `excludeDomains` (`search_related`) | Adopté (P03a) | Formats vérifiés sur les docs officielles le 2026-12-10. Moins de dépendances, retries/timeouts/erreurs uniformes, tests respx sans clé. |
| ADR-035 | Rendu Playwright : les bandeaux de consentement sont **masqués en CSS, sans clic** (liste de sélecteurs connus + heuristique : élément fixe/collant dont le texte parle de cookies/consentement) ; masquages tracés dans `RenderResult.hidden_overlays` | Adopté (P03a) | Le bandeau couvrait la moitié de la page et faussait les couleurs mesurées ; cliquer « Accepter » donnerait un consentement au nom de personne. |
| ADR-036 | LLM des agents : **OpenAI** (seule clé LLM fournie par l'équipe) ; modèles à renseigner dans `config/models.json` | À confirmer (P03b) | Le client LLM reste derrière l'interface `LLMClient` : changer de fournisseur ne touche pas aux agents. |
| ADR-037 | GoodBarber : **Builder API** (REST, clé myapp) pour la structure et le design ; **MCP** (OAuth 2.1, autorisation humaine unique puis refresh token) pour les contenus ; la Public API ne sert pas à la génération | Adopté (P01) : client OAuth maison en httpx, sans SDK (validé par l'équipe le 2026-12-10) | Vérifié par appels réels le 2026-12-10 (docs/GOODBARBER_FINDINGS.md). La Builder API ne crée pas d'articles ; le MCP refuse la clé brute. |
| ADR-038 | Stockage P02 : SQLite (WAL) via SQLAlchemy, objet complet en JSON + colonnes de filtre ; artefacts immuables sur disque (sha256 vérifié à la lecture) ; coûts : prix `null` ⇒ coût inconnu (`cost_usd: null`), appel absent de `config/pricing.json` ⇒ non facturé ; budget du run = part connue du coût | Adopté (P02) | Ne jamais inventer un coût ; les appels GoodBarber et Playwright n'ont pas de prix par appel. |
| ADR-030 | Prompts runtime dans `agent_prompts/`, missions Claude Code dans `missions/` | Adopté | Le dossier `prompts/` v1 mélangeait les deux usages ; exigence : prompts éditables sans parcourir le code. |
| ADR-039 | Studio : routage **react-router-dom** (v7, `createBrowserRouter`) ; routes `/nouveau`, `/studio`, `/business-dna`, `/charte`, `/review`, `/rapport`, `/_ui` (revue visuelle, hors navigation) ; projet/run choisis provisoirement par `?project=&run=` en mode API | Adopté (P10A, validé par l'équipe) | Routes paramétrées nécessaires pour P11 et le replay (`/runs/:id`) ; un routeur maison aurait été réécrit. |
| ADR-040 | Types TypeScript générés par `frontend/scripts/gen-types.mjs` (json-schema-to-typescript) : `common.ts` unique pour les `$defs` partagés (les `$ref` deviennent des imports, pas de doublon), nom du type racine par table fichier → nom (comme ADR-032), `prefixItems` (2020-12) traduit en mémoire en tuple draft-07 ; fixtures copiées par `sync-fixtures.mjs` et vérifiées par `satisfies <Type>` | Adopté (P10A) | Les `title` ne donnent pas toujours un nom lisible (run-metrics) ; le générateur ne lit pas `prefixItems` (il produisait `never[]`) ; un import JSON direct élargit les enums en `string` et ne vérifierait rien. Les schémas ne sont jamais modifiés. Les `if/then` des schémas ne sont pas traduits : les types sont plus permissifs que les schémas. |
| ADR-041 | Design system du Studio écrit à la main dans `frontend/src/components/ui/` (tokens Tailwind v4 `@theme`) ; **shadcn/ui, clsx, class-variance-authority et lucide non retenus** (tranche la question laissée ouverte par ADR-033) ; icônes **@phosphor-icons/react** ; polices auto-hébergées **Fontsource** : Source Serif 4 (titres), IBM Plex Sans (texte), pile monospace système (données) | Adopté (P10A, validé par l'équipe) | Interface sobre et éditoriale, sans l'allure d'un gabarit générique ; polices identiques sur toutes les machines et disponibles hors connexion pendant la démo. |
| ADR-042 | Studio, couche de données : sélecteur **API / Exemples** (défaut : Exemples, mémorisé en localStorage), hooks TanStack Query par ressource, bandeau « Données d'exemple » dès que les fixtures sont affichées ; routes de lecture **provisoires** regroupées dans `frontend/src/api/endpoints.ts` ; erreurs normalisées sur les codes `agent-result` ; tests **Vitest + Testing Library + jsdom** | Adopté (P10A) — routes de lecture **à aligner avec le backend** | Le backend ne sert encore que `/api/health` ; le Studio doit être démontrable sans backend, sans jamais faire passer une fixture pour un run réel. |
| ADR-043 | Studio, suivi en direct : SSE `GET /api/runs/{id}/events`, une trame par événement (`id: <seq>`, `data:` = JSON du `workflow-event`) ; reprise par `?last_seq=N` (le Studio recrée l'EventSource avec un délai croissant borné, 1 s → 15 s, 10 tentatives) ou `Last-Event-ID` ; clés de `data` lues par le Studio (dont `review_id` pour apparier `review_required` / `review_resolved`, sinon même `node` en FIFO) décrites dans `frontend/docs/EVENTS_CONTRACT.md` ; un artefact n'est lu qu'une fois annoncé par `artifact_created`, à la version exacte (`/api/projects/{p}/artifacts/{type}/v{n}`) ; `run-metrics` fait foi dès qu'il existe (attente humaine = somme de `steps[].human_wait_ms`) ; mode Exemples = lecteur du scénario `frontend/src/fixtures/scenarios/` (x1, x4, instantané, coupure simulée) | Adopté (P10B, validé par l'équipe) — format SSE, paramètre `last_seq` et clés de `data` **provisoires, à confirmer par le backend** | Le schéma laisse `data` libre et ne précise ni le format des trames ni la reprise ; sans convention, le Studio ne pourrait afficher en direct ni les sources, ni le coût, ni l'appariement des interventions humaines. Aucun schéma modifié. |

## Règle

Toute nouvelle décision structurante = nouvelle ligne ici (ID, statut, motif) avant implémentation. Une modification de schéma incrémente `schema_version`, met à jour exemples et `invalid_cases.json`, et doit passer `tools/validate_kit.py`.
