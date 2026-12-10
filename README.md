# GoodBarber AI Builder — Kit d'architecture (v2)

Système local et réutilisable qui transforme une présence en ligne (nom, description, URL, références) en **application GoodBarber réellement configurée**, avec des informations sourcées, des contenus générés clairement identifiés, une intervention humaine limitée et un rapport de coût et de temps.

> Ce dépôt contient pour l'instant le **kit** (contrats, architecture, missions Claude Code, prompts d'agents). Le code (`backend/`, `frontend/`) est produit mission par mission (`missions/`). La v1 du kit, issue d'échanges avec ChatGPT, est archivée dans `archive/kit_v1_chatgpt/`.

## Principes non négociables

1. **GoodBarber d'abord.** Les capacités réelles (spike P01) dictent ce que l'on génère ; on ne suppose aucune capacité.
2. **Collecter largement, conclure prudemment.** Corpus brut conservé, faits atomiques sourcés, sélection ensuite.
3. **Aucune donnée sans provenance.** Un fait observé = une citation retrouvée mot pour mot dans un document daté.
4. **Observé ≠ inféré ≠ généré.** Imposé par les schémas, visible dans le Studio et le rapport.
5. **Schémas avant agents.** `schemas/` est la source de vérité ; les LLM remplissent `schemas/llm/`, des services convertissent et vérifient.
6. **Agents encadrés.** Policies par nœud (`config/tool_policies.json`), budgets (`config/limits.json`), contenu web non fiable.
7. **Écritures GoodBarber sûres.** Dry-run, diff, approbation humaine, idempotence, vérification ; ni suppression ni publication automatique.
8. **Mesurer plutôt que promettre.** Couverture, lacunes, temps et coût de chaque run.

## Démarrage

1. Lire `docs/ARCHITECTURE.md`, puis `docs/IMPLEMENTATION_PLAN.md` et `docs/DEMO_AND_JURY.md`.
2. Initialiser git (`git init`) avant la première mission.
3. Vérifier le kit :
   ```powershell
   uv run --no-project --python 3.12 --with "jsonschema[format-nongpl]" python tools/validate_kit.py
   ```
4. Compléter `config/models.json` et `config/pricing.json` (remplacer les `TO_FILL`).
5. Lancer les missions dans l'ordre du plan : **P00 et P01 en parallèle**, puis P02/P03, puis la tranche verticale P04.

## Lancer le projet (après P00)

Copier `.env.example` en `.env` et remplir les clés. Puis, dans deux terminaux :

```powershell
cd backend; uv sync; uv run uvicorn app.main:create_app --factory --reload
```

```powershell
cd frontend; npm install; npm run dev
```

Studio : http://localhost:5173 (le proxy `/api` pointe vers le backend sur le port 8000).

Vérifications :

```powershell
cd backend; uv run pytest -q; uv run ruff check .
```

```powershell
cd frontend; npm run build
```

Après toute modification de `schemas/` : `cd backend; uv run python scripts/gen_contracts.py`, puis relancer les tests.

## Arborescence

| Dossier | Contenu |
|---|---|
| `docs/` | architecture, décisions (ADR), extraction & provenance, GoodBarber, open data, plan, démo & jury |
| `schemas/` | JSON Schema canoniques v2.0.0 ; `schemas/llm/` formats de sortie LLM ; `schemas/examples/` fixtures valides + cas invalides |
| `agent_prompts/` | prompts runtime des agents (modifiables sans toucher au code) |
| `missions/` | prompts Claude Code P00–P12 |
| `config/` | limites (profils demo/full), modèles, prix, policies, revue, QA, open data |
| `tools/` | `validate_kit.py` |
| `archive/` | kit v1 d'origine |

## Règle de changement des schémas

Incrémenter `schema_version` (const dans chaque schéma), mettre à jour exemples et `schemas/examples/invalid_cases.json`, faire passer `tools/validate_kit.py`, consigner dans `docs/DECISIONS.md`. Ne jamais assouplir un schéma pour faire passer une sortie LLM invalide.
