# P12 — QA, tests, évaluation et observabilité

## Mission
Mettre en place les contrôles de qualité de bout en bout et l'observabilité des agents.

## Tests déterministes
- validation JSON/Pydantic ;
- provenance obligatoire ;
- couverture de tous les chunks ;
- cohérence des références ;
- déduplication sans perte de source ;
- SSRF / URL validation ;
- permissions outils ;
- reprise LangGraph ;
- idempotence GoodBarber ;
- diff blueprint ;
- SSE reconnect ;
- preview rendering.

## Évaluation IA
Créer un petit jeu de référence annoté :
- sources attendues ;
- faits attendus ;
- contradictions ;
- extraction charte ;
- rubriques recommandées ;
- contenus adaptés.

Mesurer précision, rappel, taux de faits sans preuve, taux de JSON valide, pertinence de sélection, latence et coût. Ne pas présenter un score de confiance comme précision mesurée.

## LangSmith
Tracer les étapes utiles, prompts versionnés, latences, erreurs, coûts/tokens. Masquer clés, données sensibles et contenus bruts non nécessaires. Garder les documents complets localement.

## Rapport QA final
- coverage ;
- erreurs ;
- données manquantes ;
- faits non corroborés ;
- assets à droits inconnus ;
- contradictions ;
- compatibilité GoodBarber ;
- sync status ;
- vérifications post-sync.

## Acceptation
Tests automatisés reproductibles, fixtures, rapport de couverture et procédure de diagnostic.
