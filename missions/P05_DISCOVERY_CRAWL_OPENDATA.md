# P05 — Découverte des sources, collecte et open data

## Mission
Rendre complets les nœuds `source_discovery`, `crawl_plan`, `crawl` et ajouter l'open data, avec un Coverage Ledger mesurable.

## Lire d'abord
`CLAUDE.md`, `docs/EXTRACTION_AND_PROVENANCE.md` §5 et §11, `docs/OPEN_DATA.md`, schémas `source-registry`, `crawl-report`, `source-document`, `schemas/llm/llm-source-qualification.schema.json`, `agent_prompts/source_qualifier.md`.

## Périmètre
```
backend/app/services/discovery.py   # SourceDiscoveryService
backend/app/services/crawl_plan.py  # CrawlPlanner (déterministe)
backend/app/services/crawl.py       # CrawlService
backend/app/services/opendata.py    # OpenDataService
backend/app/agents/source_qualifier.py
backend/tests/discovery/…, tests/crawl/…, tests/opendata/…
```

## Comportement attendu
1. **Requêtes multi-fournisseurs** (quotas `discovery.max_queries_per_provider`) :
   - **Exa** : recherche sémantique sur la description (« site officiel de … à … »), catégories `company`/`people`/`news`, `search_related` à partir du site officiel (annuaires sectoriels, partenaires, concurrents), presse ;
   - **Tavily** : nom exact ; nom + localisation ; nom + « instagram OR facebook » ; nom + avis/annuaires ; nom + actualités ;
   - fusion par `SearchFusion` ; les URL utilisateur entrent avec `discovery_method=user_input` ; chaque source garde fournisseur(s) et requête(s) ;
   - le rapport affiche la contribution unique de chaque fournisseur (pour arbitrer les quotas avec des chiffres).
2. **Liens sortants du site officiel** vers réseaux/annuaires ⇒ `link_from_official_site` + `officiality=likely_official` avec preuve (page et lien).
3. **Qualification** par `source_qualifier` (candidats numérotés en entrée ; le LLM ne crée aucune URL) ; conversion en `source-registry` ; rejets conservés avec motif ; homonymes listés.
4. **Open data** : `config/open_data.json` (jeux connus) + recherche `q` sur data.corsica ; ligne(s) correspondant à l'entité ⇒ source `open_data` + documents `open_data_record` (+ licence).
5. **CrawlPlanner** : map du site officiel ; score de priorité déterministe (accueil > offres/produits/chambres/menu/services > contact/horaires/accès > à propos > actualités/événements > FAQ/tarifs > reste ; pénaliser mentions légales, cookies, paginations, doublons de langue) ; coupe selon le profil ; motif pour chaque URL non visitée.
6. **CrawlService** : Firecrawl scrape (html + markdown + liens + métadonnées) ; Playwright si la page est vide/JS ; Crawl4AI si Firecrawl échoue ou quota atteint ; concurrence bornée, stockage brut, `source-document` avec `processing` initial ; erreurs/bloquées enregistrées avec motif ; cache par URL + hash.
7. Pages sociales : uniquement métadonnées Open Graph et liens ; ne pas forcer.

## Tests
Priorisation (liste d'URL fixture ⇒ ordre attendu), dédoublonnage d'URL (trailing slash, www, utm_*), homonyme rejeté, preuve d'officialité requise, open data : correspondance nom + commune, licence conservée, coverage cohérente (somme des statuts = découvertes).

## Commandes
```powershell
cd backend; uv run pytest -q tests/discovery tests/crawl tests/opendata
cd backend; uv run python scripts/run_pipeline.py --url https://<site-du-cas-demo> --profile demo --until crawl
```

## Acceptation
Sur le cas démo : site officiel + ≥ 1 source tierce + ≥ 1 jeu open data qualifiés ; rapport de couverture lisible ; aucune requête vers un réseau privé ; temps du nœud mesuré.
