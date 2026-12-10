# Contrats JSON par agent

Chaque agent possède un artefact de sortie dédié. Tous les artefacts sont référencés par l'enveloppe `agent-result.schema.json` et stockés/versionnés séparément.

| Agent / étape | Sortie dédiée | Contrat |
|---|---|---|
| Research Agent | Source Registry | `source-registry.schema.json` |
| Crawl Service | Crawl Report + Source Documents | `crawl-report.schema.json`, `source-document.schema.json` |
| Asset Intelligence | Asset Inventory | `asset-inventory.schema.json` |
| Extraction Agent | Knowledge Facts + Extraction Batch | `knowledge-fact.schema.json`, `extraction-batch.schema.json` |
| Consolidation | Knowledge Facts dédupliqués + groupes de contradictions | `knowledge-fact.schema.json` + tables relationnelles |
| Business Intelligence | Business DNA modulaire | `business-dna.schema.json` |
| Competitive Intelligence | Competitive Report | `competitive-intelligence.schema.json` |
| Mobile Strategy | Mobile Strategy | `mobile-strategy.schema.json` |
| Brand Agent | Brand & Design System | `brand-design.schema.json` |
| Content Agent | Content Package | `content-package.schema.json` |
| Final App Architect | Final Decision Package + AppBlueprint | `final-decision-package.schema.json`, `app-blueprint.schema.json` |
| GoodBarber Mapper | Capability Registry + mapping blueprint | `goodbarber-capabilities.schema.json`, mapping dans AppBlueprint |
| Human Validation | Validation Decision | `validation-decision.schema.json` |
| QA Agent | QA Report | `qa-report.schema.json` |

## Dernier agent : rôle précis

Le Final App Architect reçoit des références versionnées vers les artefacts précédents. Il ne refait pas le crawling, ne ré-extrait pas les documents et ne réécrit pas le Business DNA.

Il :
1. compare les besoins et les faits ;
2. choisit les informations utiles à l'application ;
3. conserve les références de provenance ;
4. justifie les faits importants non retenus ;
5. compose le blueprint ;
6. signale les lacunes et décisions humaines requises.

Le dernier agent ne doit pas recevoir uniquement un résumé texte. Il reçoit des objets JSON validés ou leurs références récupérables, avec une sélection de contexte déterministe pour respecter la fenêtre du modèle.
