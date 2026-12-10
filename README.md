# GoodBarber AI Builder

Hackathon GoodBarber — équipe 2. À partir d'un nom, d'une description ou d'une URL, le système collecte la présence en ligne d'une organisation (site, réseaux, presse, annuaires, open data), en extrait les faits **sourcés** et la **charte graphique**, puis conçoit et crée une **application GoodBarber réelle**, avec une intervention humaine limitée et un rapport de coût et de temps.

| | |
|---|---|
| Backend | Python 3.12 (uv), FastAPI, LangGraph, Pydantic v2 (contrats générés depuis `schemas/`) |
| Frontend | Studio : Vite + React + TypeScript + Tailwind + TanStack Query |
| Collecte | Exa, Tavily, Firecrawl, Playwright (Crawl4AI en secours), open data data.corsica |

**État actuel :** P00 (squelette backend + frontend, contrats, tests) est terminé. Les fonctionnalités arrivent mission par mission, voir [Avancement](#avancement).

---

## 1. Prérequis

| Outil | Version | Installation (Windows) |
|---|---|---|
| Git | récent | `winget install Git.Git` |
| uv | ≥ 0.5 | `winget install astral-sh.uv` (uv installe lui-même Python 3.12 : inutile d'installer Python) |
| Node.js | ≥ 22 | `winget install OpenJS.NodeJS.LTS` |

Vérifier :

```powershell
git --version; uv --version; node --version
```

## 2. Installation (première fois)

```powershell
git clone https://github.com/Thibaut-Renaut/Hackathon_equipe_2-goodbarber-app_generator.git
```

```powershell
cd Hackathon_equipe_2-goodbarber-app_generator
```

```powershell
Copy-Item .env.example .env
```

Remplir `.env` avec vos clés (Exa, Tavily, Firecrawl, LLM, GoodBarber). **Ne jamais commiter `.env`** (il est ignoré par git). Le squelette actuel démarre sans aucune clé.

```powershell
cd backend; uv sync; cd ..
```

```powershell
cd frontend; npm install; cd ..
```

## 3. Lancer

Deux terminaux, depuis la racine du dépôt.

**Terminal 1 — API** (http://127.0.0.1:8000, documentation interactive sur `/docs`) :

```powershell
cd backend; uv run uvicorn app.main:create_app --factory --reload
```

**Terminal 2 — Studio** (http://localhost:5173) :

```powershell
cd frontend; npm run dev
```

Le Studio appelle l'API via le proxy `/api`. En haut à droite il doit afficher **« API : ok · schémas v2.0.0 »**. S'il affiche « API injoignable », le terminal 1 n'est pas lancé.

Utilisateurs de Claude Code (application desktop) : `.claude/launch.json` déclare les deux serveurs (`api`, `studio`).

## 4. Vérifier avant de pousser

```powershell
cd backend; uv run pytest -q; uv run ruff check .; cd ..
```

```powershell
cd frontend; npm run build; npm run lint; cd ..
```

```powershell
uv run --no-project --python 3.12 --with "jsonschema[format-nongpl]" python tools/validate_kit.py
```

Résultat attendu : tests verts, `All checks passed!`, build OK, `164 vérifications réussies, 0 échec(s).`

**Test réel des fournisseurs de collecte** (utilise les clés du `.env`, consomme quelques crédits) :

```powershell
cd backend; uv run playwright install chromium; uv run python scripts/smoke_providers.py
```

Options : `--name "Mon Hôtel" --url https://www.mon-hotel.fr --location "Porticcio Corse" --open-data-query "hôtel Porticcio"`. Résultats bruts et captures dans `data/smoke/<date>/`.

**Agents IA (P03b)** — `OPENAI_API_KEY` dans `.env`, puis (après `smoke_providers.py`) :
```powershell
cd backend; uv run python scripts/smoke_llm.py
```
Qualifie les sources trouvées avec l'agent `source_qualifier` (≈ 0,001 $) et affiche tokens et coût. Traces LangSmith : `LANGSMITH_TRACING=true` + clé valide dans `.env`.

### Connecter GoodBarber (à faire une fois par machine)

GoodBarber s'utilise par **deux accès**, qui ne s'authentifient pas de la même façon :

| Accès | Sert à | Authentification |
|---|---|---|
| Builder API (REST) | rubriques, couleurs, polices, header, nom de l'app | la clé directement (`Authorization: Bearer`) |
| Serveur MCP | contenus (articles, événements, lieux…), aperçu de l'app | **OAuth** : la clé est refusée telle quelle, il faut l'autoriser une fois dans le navigateur |

1. **Créer la clé** — back office de l'app → page **API** (« Public API / MCP server ») → nouvelle clé avec le module **My App**, droit **Read and write**. La clé n'est affichée qu'une fois.
2. **Remplir `.env`** — `GOODBARBER_API_KEY=<la clé>` et `GOODBARBER_APP_ID=<identifiant numérique de l'app>` (affiché avec l'URL de base dans le panneau API).
3. **Vérifier la Builder API** (lecture seule) :
   ```powershell
   cd backend; uv run python scripts/gb_spike.py read-tests
   ```
4. **Autoriser le MCP** (une seule fois) :
   ```powershell
   cd backend; uv run python scripts/gb_spike.py mcp-login
   ```
   Le script affiche un lien et ouvre le navigateur sur la page GoodBarber « Connecter GoodBarber AI Builder (hackathon) (non vérifié) » (*non vérifié* est normal : c'est notre client). Dans le bloc du bas, coller la clé dans **Jeton d'API** puis cliquer **Utiliser un jeton d'API** (ou « Se connecter avec mon compte »). La page affiche « GoodBarber connecté » et le script écrit `MCP connecté`.
   - Le retour se fait sur `http://127.0.0.1:8765/callback` : le port 8765 doit être libre et la page doit être validée sur **la même machine**, dans les 10 minutes.
   - Si le script attend toujours après validation : l'arrêter (Ctrl+C), relancer `mcp-login` et ouvrir **le lien affiché**.
5. **Vérifier le MCP** (lecture seule) :
   ```powershell
   cd backend; uv run python scripts/gb_spike.py mcp-read-tests
   ```

**Où sont les jetons ?** `data/secrets/goodbarber_oauth.json` (dossier `data/` ignoré par git ; ne jamais le partager ni le commiter). Le jeton d'accès dure 1 h et est **renouvelé automatiquement** (refresh token) : pas besoin de refaire `mcp-login`, sauf si le fichier est supprimé, si la clé GoodBarber est révoquée/régénérée, ou en cas d'erreur `auth_error` persistante. Chaque coéquipier fait `mcp-login` sur sa propre machine.

Les commandes d'écriture (`write-tests`, `mcp-write-tests`, `undo`) exigent `--allow-write` et ne s'utilisent que sur l'app de test. Détails et pièges : `docs/GOODBARBER_FINDINGS.md`.

## 5. Travailler sur le projet

### Avec Claude Code
- `CLAUDE.md` contient les règles permanentes : Claude Code le lit automatiquement. Les autres agents (Codex, Cursor…) passent par `AGENTS.md`, qui renvoie au même fichier.
- Une mission à la fois : « Exécute `missions/P03_PROVIDERS.md` ». Chaque mission liste fichiers, interfaces, tests, commandes et conditions d'arrêt ; elle se termine par un rapport.
- Ordre et parallélisme entre membres de l'équipe : `docs/IMPLEMENTATION_PLAN.md`.

### Règles qui évitent les conflits
- **Une branche par mission** (`p03-providers`, `p07-brand`…), puis une pull request vers `main`. Pas de commit direct sur `main` une fois le squelette poussé.
- **Ne jamais éditer** `backend/app/contracts/generated/` : après toute modification de `schemas/`, relancer
  ```powershell
  cd backend; uv run python scripts/gen_contracts.py
  ```
  puis les tests. Toute modification de schéma suit la règle de `docs/DECISIONS.md` (version, exemples, cas invalides, validateur).
- Prompts des agents : `agent_prompts/` ; réglages : `config/`. Jamais recopiés dans le code.
- Nouvelle dépendance ou décision structurante : en parler à l'équipe et ajouter une ligne dans `docs/DECISIONS.md`.
- Aucun secret dans le code, les logs ou les commits. `data/` (corpus collectés, artefacts, bases SQLite) n'est jamais versionné.

## 6. Dépannage

| Symptôme | Cause / solution |
|---|---|
| `python` introuvable | Normal : tout passe par `uv run …` (uv fournit Python 3.12). |
| `uv` introuvable après installation | Fermer et rouvrir le terminal (PATH). |
| PowerShell refuse `npm` (« l'exécution de scripts est désactivée ») | Utiliser `npm.cmd` à la place de `npm` (ex. `npm.cmd run dev`). |
| Port 8000 ou 5173 déjà utilisé | Un serveur tourne déjà : le fermer, ou lancer l'API avec `--port 8001` et adapter `frontend/vite.config.ts`. |
| Accents illisibles dans la sortie du validateur | `$env:PYTHONIOENCODING = "utf-8"` avant la commande. |
| `test_every_schema_has_a_generated_model` échoue | Un schéma a changé : relancer `scripts/gen_contracts.py`. |

## 7. Arborescence

| Dossier | Contenu |
|---|---|
| `backend/` | API FastAPI (`app/`), tests (`tests/`), scripts (`scripts/`) |
| `frontend/` | Studio |
| `schemas/` | contrats JSON Schema v2.0.0 (source de vérité) ; `llm/` formats de sortie des agents ; `examples/` fixtures |
| `agent_prompts/` | prompts runtime des agents |
| `missions/` | missions Claude Code P00–P12 (+ `README.md` : filiation avec le kit v1) |
| `config/` | limites (profils demo/full), modèles, prix, policies, revue, QA, open data |
| `docs/` | architecture, décisions (ADR), extraction & provenance, GoodBarber, open data, plan, démo & jury |
| `tools/` | `validate_kit.py` |
| `archive/` | kit v1 d'origine (ChatGPT) |

## Avancement

| Mission | Sujet | État |
|---|---|---|
| P00 | Initialisation backend + frontend + contrats | ✅ fait |
| P01 | Spike GoodBarber (capacités réelles) | ✅ fait : Builder API + MCP OAuth, aperçu, registre v1 |
| P02 | Stockage, artefacts versionnés, événements, coûts | ✅ fait |
| P03 | Fournisseurs : collecte (P03a) ; client LLM (P03b) | ✅ fait (P03b sur `p03b-llm`) |
| P04 | Tranche verticale URL → app GoodBarber | à faire |
| P05 | Découverte des sources, crawl, open data | à faire — **focus collecte** |
| P06 | Extraction des faits & provenance | à faire — **focus collecte** |
| P07 | Charte graphique et médias | ✅ fait (branche `p07-brand`) : styles calculés, couleurs/contrastes, inventaire médias + LogoRanker, agent `brand` (vision) avec contrôles et repli sans IA ; `scripts/smoke_brand.py` |
| P08 | Business DNA, stratégie mobile, contenus, gap filler | ✅ fait (branche `p08-dna-strategy`, sur `p07-brand`) : agents `business_dna` / `mobile_strategy` / `content_architect`, sélection de contexte budgétée, gap filler borné, contrôles des faits non sourcés |
| P09–P12 | sync GoodBarber, Studio, validation, QA/replay | à faire |

## Principes

1. **GoodBarber d'abord** : seules les capacités vérifiées au spike sont utilisées.
2. **Collecter largement, conclure prudemment** : corpus brut conservé, faits atomiques sourcés, sélection ensuite.
3. **Aucune donnée sans provenance** : un fait observé = une citation retrouvée mot pour mot dans un document daté.
4. **Observé ≠ inféré ≠ généré** : imposé par les schémas, visible dans le Studio et le rapport.
5. **Agents encadrés** : policies par nœud, budgets, contenu web traité comme non fiable.
6. **Écritures GoodBarber sûres** : dry-run, diff, approbation humaine, idempotence ; ni suppression ni publication automatique.
7. **Mesurer** : couverture, lacunes, temps et coût de chaque run.
