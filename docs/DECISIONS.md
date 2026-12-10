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
| ADR-033 | Frontend : Tailwind v4 via `@tailwindcss/vite` ; initialisation shadcn/ui reportée à P10 | Adopté (P00) | Le Studio vide n'a besoin d'aucun composant ; `shadcn init` ajoute clsx, tailwind-merge, class-variance-authority, lucide-react : à valider au moment de P10. |
| ADR-034 | Clients Exa, Tavily, Firecrawl et Data Fair en **httpx direct** (pas de SDK) ; réglages et URL d'API dans `config/providers.json` ; Firecrawl **v2** ; Exa `/findSimilar` (déprécié) remplacé par `/search` + `excludeDomains` (`search_related`) | Adopté (P03a) | Formats vérifiés sur les docs officielles le 2026-12-10. Moins de dépendances, retries/timeouts/erreurs uniformes, tests respx sans clé. |
| ADR-035 | Rendu Playwright : les bandeaux de consentement sont **masqués en CSS, sans clic** (liste de sélecteurs connus + heuristique : élément fixe/collant dont le texte parle de cookies/consentement) ; masquages tracés dans `RenderResult.hidden_overlays` | Adopté (P03a) | Le bandeau couvrait la moitié de la page et faussait les couleurs mesurées ; cliquer « Accepter » donnerait un consentement au nom de personne. |
| ADR-036 | LLM des agents : **OpenAI** (seule clé LLM fournie par l'équipe) ; modèles dans `config/models.json` (voir ADR-039) | Adopté (P03b) | Le client LLM reste derrière l'interface `LLMClient` : changer de fournisseur ne touche pas aux agents. |
| ADR-037 | GoodBarber : **Builder API** (REST, clé myapp) pour la structure et le design ; **MCP** (OAuth 2.1, autorisation humaine unique puis refresh token) pour les contenus ; la Public API ne sert pas à la génération | Adopté (P01) : client OAuth maison en httpx, sans SDK (validé par l'équipe le 2026-12-10) | Vérifié par appels réels le 2026-12-10 (docs/GOODBARBER_FINDINGS.md). La Builder API ne crée pas d'articles ; le MCP refuse la clé brute. |
| ADR-038 | Stockage P02 : SQLite (WAL) via SQLAlchemy, objet complet en JSON + colonnes de filtre ; artefacts immuables sur disque (sha256 vérifié à la lecture) ; coûts : prix `null` ⇒ coût inconnu (`cost_usd: null`), appel absent de `config/pricing.json` ⇒ non facturé ; budget du run = part connue du coût | Adopté (P02) | Ne jamais inventer un coût ; les appels GoodBarber et Playwright n'ont pas de prix par appel. |
| ADR-039 | Client LLM P03b : OpenAI **Chat Completions en httpx direct** (pas de SDK), `response_format: json_schema` strict, images en data URI ; modèles 2026-12-10 : `gpt-6-luna` (qualification, extraction, QA), `gpt-6.2-sol` (DNA, stratégie, contenus, architecture, sync), `gpt-6.1-terra` (brand, vision) ; modèles à raisonnement : `temperature` non envoyée, `reasoning_effort` par rôle ; `run_agent` revalide (jsonschema) et répare une fois ; traces LangSmith optionnelles (`LANGSMITH_TRACING`) | Adopté (P03b) | Liste des modèles lue sur l'API avec la clé de l'équipe ; rôles et prix d'après developers.openai.com (models, pricing). Test réel : source_qualifier ≈ 0,001 $ pour 12 candidats. Changer de modèle = modifier `config/models.json` et `config/pricing.json`. |
| ADR-040 | Charte P07 (services, sans agent) : réglages dans **`config/brand.json`** (seuils ΔE, rôles candidats par sélecteur, états hover/focus, poids du LogoRanker, limites médias) ; dépendance **Pillow** (citée par la mission) ; `BrowserRenderer.render(..., probes=)` : sondes **facultatives** exécutées sur la page déjà chargée (hover/focus forcés par Playwright, lecture du CSSOM), résultats dans `RenderResult.probes` — ajout rétrocompatible, sans changement de comportement pour les appelants existants ; ΔE = CIEDE2000, contrastes WCAG 2.x calculés en code ; SVG lus comme du texte (jamais rendus ni parsés en XML) ; tailles d'image vérifiées avant décodage | Adopté (P07) | Réutiliser la protection SSRF et la policy du renderer P03a au lieu d'ouvrir un second navigateur ; aucun seuil en dur. |
| ADR-041 | **Nœud qui télécharge les médias** : `AssetInventoryService` appelle `PolicyGuard` avec l'outil `http_get` et le `node_id` du contexte. Aujourd'hui `brand_extraction` n'autorise pas `http_get` (et `max_calls` = 8), `mechanical_extraction` (producteur de l'`asset-inventory` dans ARCHITECTURE §4) n'a pas de policy ; seul `crawl` (`http_get`, 60 appels partagés avec le scrape) le permet | **À valider** (P04) | Options : (a) appeler le service depuis `crawl` ; (b) ajouter une policy `mechanical_extraction` avec `http_get` + `filesystem_write_project` ; (c) ajouter `http_get` à `brand_extraction` et relever `max_calls`. Le service fonctionne avec les trois ; les refus sont tracés (`skipped`, `policy_denied`). |
| ADR-042 | Agent `brand` (P07) : le modèle n'attribue que des **rôles** aux valeurs mesurées ; le service (`agents/brand.py`) vérifie asset_ids, couleurs `observed` présentes dans les mesures et rattachées à un token de même valeur, raison obligatoire pour `adapted`/`generated_proposal`, polices mesurées, preuves connues ; violation ⇒ **une réparation** (même prompt, mêmes captures) si `assets.vision_calls_max` le permet, puis ce qui reste invalide est écarté et remplacé par la mesure (corrections tracées) ; contrastes WCAG calculés par le service, texte sur primaire remplacé par la couleur de secours la plus contrastée s'il échoue AA ; `corner_style` mesuré prioritaire ; **repli sans IA** si l'agent échoue (budget, policy, clé, sortie invalide) | Adopté (P07) | Fidélité aux sources et robustesse de la démo : une charte valide existe toujours. La réparation sémantique est faite dans l'agent, sans modifier `run_agent` (P03b) ; à mutualiser dans `run_agent` si P06/P08 en ont besoin. |
| ADR-030 | Prompts runtime dans `agent_prompts/`, missions Claude Code dans `missions/` | Adopté | Le dossier `prompts/` v1 mélangeait les deux usages ; exigence : prompts éditables sans parcourir le code. |

## Règle

Toute nouvelle décision structurante = nouvelle ligne ici (ID, statut, motif) avant implémentation. Une modification de schéma incrémente `schema_version`, met à jour exemples et `invalid_cases.json`, et doit passer `tools/validate_kit.py`.
