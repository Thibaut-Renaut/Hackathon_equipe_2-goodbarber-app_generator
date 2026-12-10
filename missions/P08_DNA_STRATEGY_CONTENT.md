# P08 — Business DNA, stratégie mobile, architecture de contenu (+ gap filler)

> **État (2026-12-10)** — Fait sur la branche `p08-dna-strategy` (créée depuis `p07-brand`) : agents `business_dna`, `mobile_strategy`, `content_architect` (`backend/app/agents/`), `services/context_builder.py` (budget par policy, `config/context.json`), `services/gap_filler.py` (`config/gap_filler.json`), contrôles ajoutés dans `services/converters.py`, `config/dna_expectations.json` complété, prompts `business_dna` / `mobile_strategy` 1.1.0 ; ADR-063 à 067 (alias courts des faits, compléments d'audit : fournisseur par lacune et repli open data, lacunes de rubriques vides, dates reprises des faits, questions à l'utilisateur). Tests `tests/intelligence/` (39, LLM et fournisseurs simulés). Essai réel Corsica Ferries jusqu'à `content_architecture` réussi (avant ADR-059). Reste : champs de schéma absents (conditions des offres, horaires des lieux, indicateur de succès des fonctionnalités, justification de l'archétype) ; affichage des preuves dans le Studio (P10).

> Reprend les prompts v1 P07 (Business DNA modulaire) et P08 (stratégie, marque, contenus) ; la partie marque est dans P07.

## Mission
Consolider les faits en **Business DNA modulaire**, en déduire la **stratégie mobile**, puis produire un **Content Package structuré** prêt à remplir les rubriques. Ajouter le nœud `gap_filler` qui comble les lacunes critiques par une recherche ciblée bornée.

## Lire d'abord
`CLAUDE.md`, schémas `business-dna`, `mobile-strategy`, `content-package` et leurs équivalents `schemas/llm/`, `agent_prompts/business_dna.md`, `mobile_strategy.md`, `content_architect.md`, `docs/AGENT_OUTPUT_CONTRACTS.md`.

## Périmètre
```
backend/app/agents/business_dna.py
backend/app/agents/mobile_strategy.py
backend/app/agents/content_architect.py
backend/app/services/context_builder.py   # sélection déterministe des faits envoyés à chaque agent (budget tokens)
backend/app/services/gap_filler.py
backend/app/services/converters.py        # llm-* -> canonique (ids, vérifications de références)
backend/tests/intelligence/…
```

## Business DNA (règles v1 conservées)
- 12 modules fixes ; séparer observed / inferred ; chaque valeur observée référence ≥ 1 fact_id existant ; chaque inférence a une justification et des faits de base.
- Ne jamais faire disparaître une contradiction ; dater les informations périssables (`valid_from/valid_to`, `is_current`).
- Complétude par module calculée par service (champs attendus par module définis dans `config/dna_expectations.json`, à créer) ; lacunes avec action recommandée ; questions à poser à l'utilisateur si une information essentielle manque.
- Ne pas inventer d'objectifs business ; distinguer concurrents directs, indirects et inspirations.
- Audiences converties en `aud_*`.

## Gap filler (1 passe, bornée)
Pour les lacunes critiques (identité, contact, offre, horaires, logo) : 1–3 requêtes ciblées (Exa/Tavily/open data selon la lacune), scrape des nouvelles pages, extraction, consolidation, puis DNA v2. Tout est tracé ; si rien n'est trouvé, la lacune reste explicite.

## Stratégie mobile (règles v1)
Pour chaque recommandation : besoin utilisateur, audience, objectif business, preuves (fact_refs), contenu disponible, priorité, effort, risque, indicateur de réussite. Aucune fonctionnalité sans besoin expliqué. Choisir un `app_archetype` et des `section_type_candidates` ; identifier les opportunités open data.

## Contenus (règles v1)
- `existing` (repris tel quel), `adapted` (reformulé, sourcé), `generated_proposal` (nouveau, à valider).
- Chaque item référence faits et documents ; un contenu généré n'introduit **aucun fait non sourcé** (prix, dates, noms, chiffres) — contrôle heuristique par service : tout nombre/date/nom propre du texte généré doit apparaître dans les faits fournis, sinon `needs_review` + avertissement.
- Champs structurés remplis dès que les faits le permettent (événement : dates ; offre : prix + devise + conditions ; lieu : adresse, géo, horaires ; contacts).
- Médias référencés par `asset_*` ; jamais un média `restricted/not_reusable`.
- Une rubrique sans contenu suffisant ⇒ `gaps` avec action (`leave_section_out` par défaut, jamais de remplissage inventé).

## Sélection de contexte
`context_builder` : faits non rejetés, triés par famille puis confiance ; plafonné par `max_input_tokens_per_call` de la policy ; la règle et les compteurs sont journalisés.

## Tests
Conversion avec fact_id inconnu ⇒ rejet ; inférence sans raison ⇒ rejet ; contenu généré contenant un prix absent des faits ⇒ `needs_review` + warning ; événement sans date ⇒ invalide ; complétude calculée correctement ; gap filler borné (max 1 passe).

## Commandes
```powershell
cd backend; uv run pytest -q tests/intelligence
cd backend; uv run python scripts/run_pipeline.py --url https://<site-du-cas-demo> --profile demo --until content_architecture
```

## Acceptation
DNA du cas démo lisible dans le Studio avec preuves cliquables ; stratégie avec archétype justifié ; contenus structurés et marqués ; aucune valeur observée sans fait.
