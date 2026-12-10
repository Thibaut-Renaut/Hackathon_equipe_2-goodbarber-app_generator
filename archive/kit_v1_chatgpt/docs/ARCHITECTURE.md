# Architecture cible

## 1. Objectif

Construire un pipeline local, réutilisable et auditable qui prend un nom, une description, une URL ou plusieurs références, découvre les sources accessibles, collecte les contenus et ressources visuelles, comprend l'organisation, puis produit un AppBlueprint exploitable par une intégration GoodBarber contrôlée.

Le système optimise simultanément :
- la richesse et la couverture de collecte ;
- la qualité de provenance ;
- la pertinence métier et mobile ;
- la cohérence de marque ;
- la compatibilité avec les capacités réellement disponibles dans GoodBarber ;
- le temps nécessaire à une démonstration de 5 à 10 minutes.

## 2. Stack retenue

### Frontend
- React + TypeScript + Vite
- Tailwind CSS + shadcn/ui
- TanStack Query pour les données serveur
- Zustand pour l'état d'édition local
- React renderer mobile alimenté par AppBlueprint
- SSE pour la progression du workflow

### Backend
- Python + FastAPI
- Pydantic v2 pour tous les contrats
- SQLAlchemy 2 + SQLite + Alembic
- LangGraph pour l'orchestration et les interruptions humaines
- `asyncio` pour la concurrence locale bornée
- Pytest pour les tests

### Recherche, crawling, extraction
- Exa : découverte sémantique et sources potentielles
- Tavily : recherche web orientée agent et découverte complémentaire
- Firecrawl : crawler/scraper principal si le service et les quotas le permettent
- Playwright : rendu navigateur, captures et inspection de pages dynamiques
- BeautifulSoup : parsing HTML
- tinycss2 : analyse CSS
- Pillow : dimensions, formats, transformations et contrôles d'images
- ImageHash : détection de doublons visuels
- RapidFuzz : rapprochement textuel assisté, jamais décision d'identité seule
- Crawl4AI : fallback local optionnel, non exécuté en parallèle systématiquement avec Firecrawl

### IA et observabilité
- Un fournisseur LLM principal derrière une interface interne
- OpenAI par défaut pour le prototype ; Claude peut être ajouté derrière la même interface après comparaison mesurée
- LangSmith pour traces, coûts, latences et erreurs, avec masquage des secrets et données sensibles

### Stockage
- SQLite en mode WAL pour métadonnées, états, relations, versions et faits
- SQLite FTS5 pour recherche plein texte locale
- système de fichiers local pour HTML, Markdown, captures, images et exports
- Qdrant et Redis différés : ne pas les ajouter sans preuve de besoin

### Communication
- REST pour commandes et lectures
- SSE pour événements serveur vers client
- pas de WebSocket tant qu'une communication bidirectionnelle temps réel n'est pas nécessaire

## 3. Architecture en couches

```text
React UI
  ├── Dashboard / Sources / Business DNA / Review / Preview
  └── API client + SSE
        |
FastAPI
  ├── API routes
  ├── Project & Workflow services
  ├── Validation / Versioning / Event services
  └── LangGraph runtime
        |
LangGraph StateGraph
  ├── Source discovery
  ├── Crawl planning
  ├── Crawling jobs (services déterministes)
  ├── Extraction jobs (LLM + extracteurs déterministes)
  ├── Consolidation & Business DNA
  ├── Competitive intelligence (optionnel)
  ├── Mobile strategy
  ├── Brand & asset intelligence
  ├── Content architecture
  ├── AppBlueprint assembly
  ├── Human approval interrupts
  └── GoodBarber sync + QA
        |
Adapters / Services
  ├── Exa / Tavily / Firecrawl / Playwright
  ├── OpenAI / optional Claude / LangSmith
  └── GoodBarber API / MCP capability adapter
        |
SQLite + local filesystem
```

## 4. Agents et services

Un agent est un composant LLM qui interprète, classe, synthétise ou propose. Un service est un composant déterministe qui collecte, transforme, valide, stocke ou exécute.

### Agents
1. Research Agent : qualifie les sources candidates et les entités.
2. Extraction Agent : produit des faits atomiques avec preuves.
3. Business Intelligence Agent : construit les sous-profils Business DNA.
4. Competitive Intelligence Agent : analyse concurrents et alternatives, si les sources sont suffisantes.
5. Mobile Strategy Agent : traduit les besoins en objectifs et parcours mobiles.
6. Brand Agent : synthétise la charte existante et propose des adaptations clairement étiquetées.
7. Content Agent : classe et adapte les contenus sans inventer de faits.
8. Final App Architect / Decision Agent : sélectionne les informations utiles et produit l'AppBlueprint.
9. QA Agent : contrôle sémantique, cohérence et complétude.

### Services déterministes
- SourceRegistryService
- CrawlPlanner / CrawlService
- HtmlCssExtractor
- AssetInventoryService
- OCR/Vision adapter optionnel
- DeduplicationService
- FactRepository / EvidenceRepository
- ConfidenceEvaluator
- SchemaValidator
- AppBlueprintVersionService
- GoodBarberCapabilityRegistry
- GoodBarberAdapter / SyncService
- QA rules engine

Ne pas créer un agent LLM pour une opération déterministe simple.

## 5. Business DNA modulaire

Le Business DNA est composé de sous-profils indépendants, chacun avec :
- ses données observées ;
- ses inférences ;
- ses contradictions ;
- ses lacunes ;
- ses références de faits ;
- son niveau de complétude ;
- sa version.

Modules :
- identity
- activity_and_offerings
- locations_and_contact
- audiences
- positioning_and_value_proposition
- brand_personality_and_voice
- digital_presence
- content_inventory
- history_and_events
- competitors_and_market
- business_goals
- operational_information

Un champ absent doit être `unknown`, `not_found`, `not_applicable` ou `not_accessible` selon le cas ; ne pas remplir artificiellement.

## 6. Pipeline canonique

1. Project Intake : nom, description, URL(s), pays/langue éventuels, contraintes.
2. Entity Resolution : déterminer si les sources parlent de la même entité ; signaler les ambiguïtés.
3. Source Discovery : Exa/Tavily et sources fournies par l'utilisateur.
4. Source Qualification : officialité, pertinence, type, fraîcheur, accessibilité.
5. Crawl Planning : budget, priorités, profondeur, pages candidates, limites.
6. Crawling : collecte parallèle bornée, déduplication d'URL, stockage brut.
7. Mechanical Extraction : HTML, métadonnées, liens, JSON-LD, microdata, Open Graph, CSS, médias, documents.
8. Semantic Extraction : faits atomiques par document/chunk, preuve obligatoire.
9. Consolidation : déduplication, résolution d'entités, contradictions, temporalité.
10. Business DNA : sous-profils modulaires.
11. Opportunity / Competitive analysis : seulement si sources pertinentes.
12. Mobile Strategy : objectifs, audiences, parcours, fonctionnalités candidates.
13. Brand & Asset Intelligence : charte observée, inventaire média, sélection.
14. Content Architecture : contenus et rubriques candidates.
15. Final App Architect : AppBlueprint + justification de sélection.
16. Human Review : corrections et approbations par étape.
17. GoodBarber Capability Mapping : mapping blueprint vers les capacités réelles disponibles.
18. GoodBarber Sync : exécution contrôlée et idempotente.
19. QA : vérification de l'état réel et rapport final.

## 7. AppBlueprint : source de vérité produit

Le frontend preview, le validateur et le connecteur GoodBarber consomment le même AppBlueprint versionné. Aucun agent ne crée directement des objets GoodBarber sans passer par le validateur, le registre de capacités et le service de synchronisation.

Le blueprint décrit l'intention et la configuration cible. Le mapping vers les objets GoodBarber est séparé, car les capacités de l'API/MCP peuvent ne pas correspondre exactement au modèle interne.

## 8. Workflow hybride à permissions strictes

Le graphe est déterministe dans son ordre général, mais certains agents peuvent demander :
- un crawl complémentaire ;
- une recherche ciblée ;
- une ré-extraction d'un document ;
- une clarification utilisateur ;
- une validation humaine.

Chaque demande passe par un `ToolPolicy` :
- outils autorisés ;
- domaines autorisés ;
- nombre maximal d'appels ;
- timeout ;
- budget tokens/coût ;
- nombre de retries ;
- types de données accessibles ;
- opérations en lecture seule ou avec effet de bord.

Un agent ne peut jamais s'accorder de nouvelles permissions. Une demande hors politique est refusée et journalisée.

## 9. Live Preview et validation

- La preview est disponible dès qu'un AppBlueprint draft cohérent existe.
- Toute modification crée une nouvelle version.
- L'utilisateur peut modifier directement les champs visuels/contenus autorisés et demander une proposition IA.
- Les changements IA sont des patchs structurés, jamais une réécriture silencieuse.
- Le preview React ne prétend pas reproduire pixel-perfect le runtime natif GoodBarber.
- Avant synchronisation, l'utilisateur approuve un diff lisible.
- Après synchronisation, QA vérifie l'état réel via les moyens disponibles.

## 10. Résilience

- timeouts sur tous les appels externes ;
- retries bornés avec backoff pour erreurs transitoires ;
- cache local par URL + empreinte de contenu ;
- checkpoint LangGraph persistant ;
- opérations GoodBarber idempotentes ;
- événements SSE avec identifiants/reprise ;
- états de tâche persistés ;
- pas de tâche longue dans le cycle HTTP de requête ;
- reprise après interruption sans doublons.

## 11. Limites explicites

- L'exhaustivité absolue du web est impossible à garantir.
- Robots, authentification, paywalls, robots.txt, blocages, JS, quotas et suppression de pages limitent l'accès.
- Les réseaux sociaux peuvent limiter fortement la collecte automatisée.
- Une image accessible n'est pas nécessairement réutilisable.
- Les scores de confiance sont des heuristiques à calibrer, pas des probabilités garanties.
- La compatibilité GoodBarber dépend du catalogue réel de l'API/MCP et de l'application/template existant.
