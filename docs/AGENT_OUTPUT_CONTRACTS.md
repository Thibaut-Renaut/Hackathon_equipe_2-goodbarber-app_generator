# Contrats par nœud

Chaque nœud renvoie une enveloppe `agent-result` dont `data` est validé selon `output_type`. Les agents LLM produisent d'abord leur format `schemas/llm/*`, converti et vérifié par un service.

| Nœud | Type | Prompt runtime | Sortie LLM | Artefact canonique |
|---|---|---|---|---|
| intake | service | — | — | `project-intake` |
| source_discovery | service + agent | `agent_prompts/source_qualifier.md` | `llm-source-qualification` | `source-registry` |
| crawl | service | — | — | `crawl-report`, `source-document` |
| mechanical_extraction | service | — | — | `knowledge-fact` (json_ld/opengraph/html), `asset-inventory` |
| semantic_extraction | agent par chunk | `agent_prompts/fact_extractor.md` | `llm-fact-extraction` | `knowledge-fact`, `extraction-batch` |
| consolidation | service | — | — | faits mis à jour (doublons, contradictions, confiance) |
| business_dna | agent | `agent_prompts/business_dna.md` | `llm-business-dna` | `business-dna` |
| brand_extraction | service + agent vision | `agent_prompts/brand.md` | `llm-brand` | `brand-design` |
| mobile_strategy | agent | `agent_prompts/mobile_strategy.md` | `llm-mobile-strategy` | `mobile-strategy` |
| content_architecture | agent | `agent_prompts/content_architect.md` | `llm-content-items` | `content-package` |
| app_architect | agent | `agent_prompts/app_architect.md` | `llm-app-architect` | `app-blueprint`, `final-decision-package` |
| goodbarber_capabilities | service (spike) | — | — | `goodbarber-capabilities` |
| sync_planner | service + agent | `agent_prompts/sync_mapper.md` | `llm-sync-mapping` | `goodbarber-sync-plan` |
| sync_approval | humain | — | — | `validation-decision` |
| goodbarber_sync | service | — | — | `goodbarber-sync-plan` (mis à jour) |
| qa | service (+ agent optionnel) | `agent_prompts/qa_reviewer.md` | (checks) | `qa-report` |
| report | service | — | — | `run-metrics` + `report.md` |
| competitive (P2) | agent | à écrire | à écrire | `competitive-intelligence` |

## Le Final App Architect

Il reçoit les **JSON complets** (pas des résumés) : Business DNA, stratégie, charte (`mobile_theme`), contenus, liste des faits (id, famille, prédicat, valeur, confiance, pertinence), assets candidats, `section_type_support` du Capability Registry. Si le volume dépasse le budget de contexte, une **sélection déterministe** est appliquée (règle tracée dans `final-decision-package.context_selection`) : faits référencés par le DNA d'abord, puis par pertinence, puis par famille.

Il ne recrawle pas, ne ré-extrait pas, ne réécrit pas le DNA. Il : choisit les rubriques réalisables, justifie chaque choix (`rationale`, `decision_log`), liste les faits retenus et la raison des exclusions importantes, signale les décisions humaines nécessaires.

## Conversion LLM → canonique (services)

| Sortie LLM | Contrôles avant création de l'artefact |
|---|---|
| fact extraction | citation présente mot pour mot dans le chunk ; famille/prédicat valides ; normalisation des valeurs |
| source qualification | candidate_id connus ; officialité « confirmed » seulement si preuve |
| business DNA | fact_ids existants ; observed ⇒ ≥ 1 fait ; audiences converties en `aud_*` |
| brand | asset_ids existants ; couleurs `observed` présentes dans les mesures ; contraste calculé |
| strategy | clés converties en `obj_*` / `feat_*` ; audience_ids et fact_ids existants |
| content | fact_ids/document_ids existants ; generated ⇒ needs_review + mention ; aucun chiffre/date/nom absent des faits pour un contenu généré (contrôle heuristique) |
| app architect | content_ids/asset_ids/fact_ids existants ; section_type supporté ou fallback ; navigation ⊆ sections |
| sync mapping | capability_id existants et `allowed_in_sync` ; `arguments_json` parsé et validé contre `input_schema` |

Toute violation ⇒ une seule tentative de réparation (le message d'erreur est renvoyé au LLM), puis échec tracé.
