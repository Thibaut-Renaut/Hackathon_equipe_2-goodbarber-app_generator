# P00 — Initialisation du dépôt

## Mission
Créer le squelette backend + frontend conforme à `docs/ARCHITECTURE.md` §3, générer les contrats Pydantic depuis `schemas/`, et mettre en place les commandes de test. **Aucune logique métier.**

## Lire d'abord
`CLAUDE.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/IMPLEMENTATION_PLAN.md`.

## Périmètre (fichiers à créer)
```
.gitignore                      # data/, .env, node_modules, .venv, __pycache__, *.sqlite*
.env.example                    # EXA_API_KEY=, TAVILY_API_KEY=, FIRECRAWL_API_KEY=, OPENAI_API_KEY=, ANTHROPIC_API_KEY=, GOODBARBER_*=, LANGSMITH_API_KEY= (vides)
backend/pyproject.toml          # requires-python ==3.12.*
backend/app/__init__.py
backend/app/main.py             # create_app() ; GET /api/health -> {"status":"ok","schema_version":"2.0.0"}
backend/app/core/config.py      # Settings (pydantic-settings) : chemins racine/schemas/config/agent_prompts/data ; charge config/*.json
backend/app/core/ids.py         # new_id(prefix) -> f"{prefix}_{ulid}" ; préfixes de common.schema.json
backend/app/core/errors.py      # AppError(code, message, retryable, provider) ; codes = enum de agent-result.errors.code
backend/app/core/logging.py     # logs JSON ; filtre qui masque toute valeur de variable d'env *_KEY / *_TOKEN / *_SECRET
backend/app/contracts/schema_registry.py  # charge schemas/**/*.schema.json dans un referencing.Registry ; validate(name, doc) -> list[str]
backend/app/contracts/generated/          # sortie de datamodel-codegen (ne pas éditer)
backend/scripts/gen_contracts.py          # régénère generated/ depuis schemas/
backend/tests/test_health.py
backend/tests/test_contracts.py           # chaque exemple de schemas/examples/valid valide via schema_registry ET se charge dans le modèle Pydantic généré
frontend/                                  # npm create vite (react-ts) + Tailwind + shadcn/ui + TanStack Query ; page "Studio" vide qui appelle /api/health
```

## Dépendances autorisées
Backend : fastapi, uvicorn[standard], pydantic>=2, pydantic-settings, httpx, sqlalchemy>=2, jsonschema[format-nongpl], referencing, python-ulid, langgraph, langgraph-checkpoint-sqlite ; dev : pytest, pytest-asyncio, respx, ruff, datamodel-code-generator.
Frontend : react, react-dom, typescript, vite, tailwindcss, shadcn/ui (composants copiés), @tanstack/react-query.
Toute autre dépendance : STOP et demander.

## Étapes
1. Vérifier que le dossier n'a pas déjà un `backend/` ou `frontend/` ; si oui, ne rien écraser, présenter l'état.
2. `git init` seulement si l'utilisateur l'a confirmé dans la conversation ; sinon le proposer.
3. `uv init` / `uv add` dans `backend/` avec `--python 3.12`.
4. Générer les modèles : `datamodel-codegen --input ../schemas --input-file-type jsonschema --output app/contracts/generated --output-model-type pydantic_v2.BaseModel --use-annotated --field-constraints`. Si la génération échoue sur un `if/then` ou une `$ref` relative, documenter le contournement dans `backend/scripts/gen_contracts.py` (ex. génération fichier par fichier) ; ne jamais modifier les schémas pour faire plaisir au générateur sans STOP.
5. Frontend Vite + proxy `/api` vers `http://127.0.0.1:8000`.

## Commandes de vérification
```powershell
cd backend; uv run pytest -q
cd backend; uv run ruff check .
uv run --no-project --python 3.12 --with "jsonschema[format-nongpl]" python tools/validate_kit.py
cd frontend; npm run build
```

## Critères d'acceptation
- `uvicorn app.main:create_app --factory` démarre ; `/api/health` répond.
- Tous les exemples valides passent la validation jsonschema **et** le chargement Pydantic.
- `npm run dev` affiche la page Studio vide qui montre le statut de l'API.
- Aucun secret ; `.env.example` complet.
- Rapport de fin (fichiers, choix, tests, limites).

## Stop conditions
Dépôt existant contradictoire ; générateur Pydantic incapable de traiter un schéma ; dépendance supplémentaire nécessaire.
