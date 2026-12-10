# GoodBarber AI Builder — Architecture & Claude Code Kit

Ce kit constitue la référence de départ pour construire, en local, un système qui transforme une présence numérique en application GoodBarber.

## Principes non négociables

1. **Collecter largement, conclure prudemment.** Conserver les documents accessibles et leurs métadonnées, extraire des faits atomiques sourcés, puis seulement consolider et sélectionner ce qui sert l'application.
2. **Aucune donnée sans provenance.** Chaque fait exploitable doit pointer vers un document, une URL, une preuve localisable et une date de collecte.
3. **Séparer observation, inférence et proposition.** Une hypothèse de l'IA ne devient jamais un fait.
4. **Schémas avant agents.** Les contrats JSON de `schemas/` sont la source de vérité. Les prompts ne redéfinissent pas les formats.
5. **Agents encadrés.** LangGraph impose le workflow. Chaque agent a des outils autorisés, des limites, un budget et des sorties validées.
6. **Le dernier agent ne ré-extrait pas le web.** Il reçoit les dossiers produits par les agents précédents et construit le dossier de décision / AppBlueprint à partir des informations sourcées.
7. **GoodBarber réel, pas simulé.** Le template de départ est créé manuellement dans l'interface GoodBarber. Le système inspecte ensuite les outils réellement disponibles via API/MCP et choisit les sections, composants et opérations compatibles. Il ne prétend pas créer un template si l'API/MCP ne le permet pas.
8. **Preview ≠ application native.** Le renderer React est une prévisualisation du blueprint. La validation finale nécessite un contrôle dans GoodBarber / son environnement de preview.
9. **Pas de promesse impossible.** Aucun crawler ne garantit « zéro donnée oubliée ». Le système doit mesurer la couverture, lister les limites et rendre les lacunes visibles.

## Démarrage

1. Lire `docs/ARCHITECTURE.md`.
2. Lire `docs/EXTRACTION_AND_PROVENANCE.md` et `docs/GOODBARBER_INTEGRATION.md`.
3. Valider les contrats `schemas/*.schema.json`.
4. Copier les prompts nécessaires depuis `prompts/` dans Claude Code, dans l'ordre de `docs/IMPLEMENTATION_PLAN.md`.
5. Adapter `config/limits.example.json` aux contraintes réelles du hackathon.
6. Ne pas lancer plusieurs prompts d'implémentation en parallèle avant que P00/P01 et les contrats soient validés.

## Arborescence

- `docs/` : architecture, règles transversales, décisions, plan.
- `schemas/` : JSON Schema versionnés, séparés du code et des prompts.
- `prompts/` : missions Claude Code autonomes et spécialisées.
- `config/` : limites et configuration exemple modifiables.

## Contrats de sortie

Chaque agent doit produire une enveloppe commune (`agent-result.schema.json`) et un objet métier conforme à son schéma dédié. Les documents bruts restent des fichiers locaux ; SQLite stocke leurs références, métadonnées, statuts et relations.

## Règle de changement

Toute modification d'un schéma implique :
- incrément de `schema_version` ;
- mise à jour des exemples et prompts concernés ;
- tests de validation ;
- note dans `docs/DECISIONS.md`.

Ne pas modifier les schémas silencieusement pour faire passer une sortie LLM invalide.
