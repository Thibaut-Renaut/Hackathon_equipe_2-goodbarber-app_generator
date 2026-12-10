# P09 — AppBlueprint, mapping GoodBarber et synchronisation

## Mission
Construire un AppBlueprint conforme au schéma dédié, puis le mapper aux capacités GoodBarber réellement disponibles.

## Étape 1 — Blueprint indépendant
Décrire :
- identité de l'application ;
- objectifs et audiences ;
- parcours ;
- navigation ;
- sections ;
- contenu et médias ;
- design tokens ;
- justification des décisions ;
- références de faits et assets.

Le blueprint ne doit pas contenir de noms d'outils GoodBarber supposés.

## Étape 2 — Capability Registry
Inspecter les descriptions et schémas exacts des outils API/MCP GoodBarber accessibles dans l'environnement.
Enregistrer uniquement les capacités observées. Ne pas inventer tool_name, arguments, endpoints ou opérations.

## Contrainte template
Le template initial est créé manuellement dans l'interface GoodBarber. Ne pas coder une génération de template par API/MCP si cette capacité n'est pas réellement exposée.
Le système doit plutôt sélectionner et configurer les sections/composants compatibles avec le template existant.

## Étape 3 — Mapping
Pour chaque intention :
- direct ;
- approximate ;
- manual_required ;
- unsupported ;
- not_mapped.

Expliquer les compromis et proposer une alternative si nécessaire.

## Étape 4 — Sync plan
Produire un diff lisible et un dry-run. Toute écriture nécessite approbation humaine. Suppression désactivée par défaut.

## Étape 5 — Exécution et vérification
- utiliser seulement les outils dont les schémas ont été inspectés ;
- valider les arguments avant appel ;
- conserver IDs distants ;
- rendre les opérations idempotentes ;
- lire l'état distant après écriture ;
- arrêter en cas d'état ambigu.

## Acceptation
- blueprint valide ;
- capability registry sourcé ;
- aucune capacité fictive ;
- template manuel documenté ;
- dry-run fonctionnel ;
- sync approuvée seulement ;
- rapport de vérification.
