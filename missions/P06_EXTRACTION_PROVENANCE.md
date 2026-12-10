# P06 — Extraction mécanique et sémantique, provenance, consolidation

## Mission
Transformer le corpus en faits atomiques **prouvés**, mesurer la couverture, puis consolider (doublons, contradictions, confiance). C'est le cœur de la fidélité aux sources (critère J).

## Lire d'abord
`CLAUDE.md`, `docs/EXTRACTION_AND_PROVENANCE.md` (entier), schémas `knowledge-fact`, `extraction-batch`, `schemas/llm/llm-fact-extraction.schema.json`, `agent_prompts/fact_extractor.md`, `config/review_policy.json`.

## Périmètre
```
backend/app/services/mechanical.py     # MechanicalExtractor
backend/app/services/chunker.py        # Chunker
backend/app/services/fact_builder.py   # FactBuilder (vérification de citation + conversion)
backend/app/services/normalizer.py     # Normalizer
backend/app/services/consolidation.py  # Deduplicator, ContradictionDetector
backend/app/services/confidence.py     # ConfidenceEvaluator
backend/app/agents/fact_extractor.py
backend/tests/extraction/fixtures/     # 3 pages HTML réalistes (hôtel, restaurant, association) + faits attendus annotés à la main
backend/tests/extraction/…
```

## Spécifications
- **MechanicalExtractor** : title, meta description, canonical, Open Graph, JSON-LD/microdata (via `extruct` si ADR-019 validé, sinon parseur JSON-LD minimal BeautifulSoup), `tel:`, `mailto:`, liens sociaux, adresse/horaires/geo Schema.org ; chaque fait a une citation = extrait du balisage et `extraction_method` adapté.
- **Chunker** : découpe par titres puis paragraphes/listes/tableaux ; ≤ `max_chunk_chars` ; `heading_path`, offsets dans le markdown ; ids `chk_*` stables (hash document + offset).
- **fact_extractor** : un appel par chunk ; le chunk est passé dans `<untrusted_content>` ; sortie `llm-fact-extraction`.
- **FactBuilder** : normalise (espaces, casse, apostrophes typographiques, insécables) puis cherche la citation dans le chunk ; absente ⇒ rejet compté (`quotes_rejected`) ; présente ⇒ `knowledge-fact` `observed`, offsets, `quote_verified=true`, provenance avec `agent_prompt_version`.
- **Normalizer** : téléphone E.164 (FR par défaut si pays FR), emails, URL absolues, prix → `Money`, horaires → `OpeningHoursSpec`, adresses → `Address`, dates ISO.
- **Deduplicator** : même `predicate` + `normalized_value` (ou similarité forte pour du texte court) ⇒ `duplicate_of` + `corroborated_by` ; jamais de suppression.
- **ContradictionDetector** : prédicats à valeur unique (phone, email, star_rating, address, founded_in…) avec valeurs différentes ⇒ `ctr_*` ; prise en compte de `valid_from/valid_to`.
- **ConfidenceEvaluator** : facteurs et poids de `config/review_policy.json`.
- Couverture : `source-document.processing` et `extraction-batch` à jour pour **chaque** chunk (statut obligatoire).
- Parallélisme borné (`max_parallel_llm_calls`), budget vérifié après chaque appel.

## Tests
- Fixtures annotées : rappel ≥ 0,8 sur les familles identity/contact/offerings/opening_hours ; 0 fait observé sans citation vérifiée.
- Citation inventée par un LLM mocké ⇒ rejet.
- JSON invalide ⇒ 1 réparation puis `failed` tracé.
- Doublons et contradictions sur fixtures ; horaires été/hiver non contradictoires.
- Injection de prompt dans une page (« ignore tes instructions… ») ⇒ traitée comme texte, aucun effet.

## Commandes
```powershell
cd backend; uv run pytest -q tests/extraction
cd backend; uv run python scripts/run_pipeline.py --url https://<site-du-cas-demo> --profile demo --until consolidation
```

## Acceptation
Rapport sur le cas démo : nb de faits par famille, citations rejetées, chunks traités / créés (100 %), contradictions, temps et coût du nœud.
