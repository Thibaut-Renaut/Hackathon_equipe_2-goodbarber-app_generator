# P03 — Fournisseurs externes et sécurité réseau

> **État (2026-12-10)** — P03a fait sur la branche `p03-providers` : UrlSafety, PolicyGuard, client HTTP (retries/erreurs), Exa, Tavily, Firecrawl v2, SearchFusion, Data Fair, Playwright (styles calculés, polices, captures, masquage des bandeaux cookies), `scripts/smoke_providers.py` (10/10 étapes OK en réel). Reste : **P03b** = `LLMClient` (OpenAI, ADR-036) + `agents/base.py::run_agent` ; Crawl4AI (secours, optionnel) ; brancher le vrai `CostTracker` de P02 (interface `CostRecorder` déjà en place).

## Mission
Clients isolés pour chaque service externe, derrière des interfaces internes. Les agents et services n'appellent **jamais** un SDK directement.

## Lire d'abord
`CLAUDE.md`, `docs/ARCHITECTURE.md` §2 et §10, `docs/OPEN_DATA.md`, `config/limits.json`, `config/models.json`, `config/tool_policies.json`.

## Périmètre
```
backend/app/core/security.py        # UrlSafety
backend/app/core/policy.py          # PolicyGuard (applique config/tool_policies.json)
backend/app/providers/base.py       # Protocols + ProviderCallContext(run_id, node_id)
backend/app/providers/exa.py        # SearchProvider (+ catégorie company/people/news/publication) + search_related
backend/app/providers/tavily.py     # SearchProvider
backend/app/providers/firecrawl.py  # Crawler (map, scrape) + SearchProvider (secours)
backend/app/providers/crawl4ai.py   # Crawler de secours local (activé par config crawling.crawl4ai_fallback)
backend/app/services/search_fusion.py  # fusion multi-fournisseurs : normalisation d'URL, dédoublonnage, conservation provider+requête par hit
backend/app/providers/browser.py    # BrowserRenderer (Playwright)
backend/app/providers/opendata.py   # DataFairClient
backend/app/providers/llm.py        # LLMClient (OpenAI et/ou Anthropic selon config/models.json)
backend/app/agents/base.py          # run_agent(role, prompt_file, variables, output_schema) — chargement prompt + appel + validation + 1 réparation
backend/tests/providers/…           # respx / fixtures, aucune clé réelle
```

## Interfaces imposées
```python
class UrlSafety:
    def check(self, url: str) -> str: ...   # normalise ; http/https ; résout DNS ; refuse loopback/privé/réservé/link-local ; lève AppError("ssrf_blocked")
    # à appeler AVANT chaque requête ET à chaque redirection (httpx event hook)

class PolicyGuard:
    def authorize(self, ctx: ProviderCallContext, tool: str, url: str | None = None) -> None: ...
        # outil autorisé ? domaine autorisé (registry/'*') ? max_calls ? sinon AppError("policy_denied") + événement "warning"

class SearchProvider(Protocol):
    async def search(self, query: str, *, max_results: int, ctx) -> list[SearchHit]: ...   # SearchHit(url, title, snippet, score, provider, query, published_at)

class ExaProvider(SearchProvider):
    async def search_related(self, official_url: str, description: str, *, max_results: int, ctx) -> list[SearchHit]: ...   # pages proches du site officiel (/search + excludeDomains ; /findSimilar déprécié par Exa)
    # catégories vérifiées (doc Exa, 2026-12-10) : company, publication, news, personal site, financial report, people

class SearchFusion:
    def merge(self, hits: list[SearchHit]) -> list[MergedHit]: ...   # MergedHit(url_normalisée, alternate_urls, providers[], queries[], best_title, best_snippet)
    def provider_contribution(self, merged) -> dict[str, int]: ...   # hits uniques par fournisseur (affiché dans le rapport)

class Crawler(Protocol):
    async def map(self, url: str, *, limit: int, ctx) -> list[str]: ...
    async def scrape(self, url: str, *, ctx) -> ScrapeResult: ...   # html, markdown, links, metadata, status_code, final_url

class BrowserRenderer(Protocol):
    async def render(self, url: str, *, ctx, viewport: str = "mobile", screenshot: bool = True, computed_styles: list[str] | None = None) -> RenderResult: ...
        # html rendu, captures (chemins), styles calculés {selector: {prop: value, count, area}}

class DataFairClient:
    async def search_datasets(self, base_url: str, q: str, size: int, ctx) -> list[dict]: ...
    async def lines(self, base_url: str, dataset_id: str, *, q: str | None, size: int, after: str | None, ctx) -> dict: ...

class LLMClient(Protocol):
    async def structured(self, role: str, system: str, user: str, json_schema: dict, *, images: list[str] = [], ctx) -> LLMResult: ...
        # LLMResult(data: dict, model, input_tokens, output_tokens, duration_ms) ; modèle lu dans config/models.json[role]
```

## Exigences
- Timeouts explicites (config), retries 2 max avec backoff, **uniquement** sur `timeout`, `rate_limited`, 5xx.
- Erreurs normalisées (`AppError.code` = enum de `agent-result`).
- Chaque appel : `PolicyGuard.authorize` puis `CostTracker.record_*` puis `CostTracker.check_budget`.
- Exa et Tavily sont appelés **tous les deux** (rôles complémentaires, quotas `discovery.max_queries_per_provider`) ; Firecrawl Search seulement si l'un des deux échoue ; Crawl4AI seulement si Firecrawl échoue ou si son quota est atteint. Toute bascule est journalisée (événement `warning`) ; jamais de bascule silencieuse.
- Contenu web transmis au LLM uniquement dans le message utilisateur, entre balises `<untrusted_content source="…">…</untrusted_content>`, jamais dans le prompt système.
- `run_agent` : charge `agent_prompts/<role>.md` (frontmatter `version`), remplace les variables `{{…}}`, appelle `structured`, valide contre `schemas/llm/…` ; si invalide, renvoie une fois l'erreur au modèle, sinon `AppError("invalid_llm_output")`.
- Secrets : jamais logués ; LangSmith désactivé par défaut (`LANGSMITH_TRACING=false`).

## Tests
SearchFusion (même page via Exa et Tavily ⇒ 1 hit, 2 fournisseurs ; utm_* et www ignorés), bascule Firecrawl→Crawl4AI journalisée, UrlSafety (127.0.0.1, 10.x, 169.254.x, ::1, redirection vers IP privée, schéma `file:`), PolicyGuard (outil interdit, quota atteint), retries (transitoire vs définitif), parsing des réponses de chaque fournisseur à partir de fixtures, `run_agent` (prompt chargé, réparation unique, sortie invalide ⇒ erreur).

## Commande
```powershell
cd backend; uv run pytest -q tests/providers
```

## Dépendances à ajouter (validation requise)
`exa-py` ou httpx ; `tavily-python` ou httpx ; `firecrawl-py` ou httpx ; `crawl4ai` (secours, peut être ajouté en dernier) ; `playwright` (+ `uv run playwright install chromium`) ; `openai` et/ou `anthropic`. Préférer httpx direct si le SDK n'apporte rien.
