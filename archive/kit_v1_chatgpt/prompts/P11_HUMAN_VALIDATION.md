# P11 — Confidence, validation humaine et reprise

## Mission
Construire le système de validation humaine aux étapes Business DNA, Brand/AppBlueprint et synchronisation GoodBarber.

## Confiance
Ne pas utiliser le score auto-déclaré du LLM comme vérité. Calculer un indicateur explicable à partir de :
- qualité/officialité de la source ;
- qualité de la preuve ;
- corroboration indépendante ;
- fraîcheur ;
- cohérence temporelle.

Le score est heuristique, pas une probabilité garantie. Conserver les facteurs.

## UI
Pour chaque élément :
- valeur proposée ;
- observed/inferred/generated ;
- source et preuve ;
- confiance et facteurs ;
- contradiction éventuelle ;
- statut de validation ;
- actions approve / reject / needs_changes / defer ;
- commentaire et patch.

## LangGraph
Une validation approuvée reprend le checkpoint. Une demande de changement crée un patch/version et renvoie vers le nœud approprié. Un rejet ne doit pas supprimer les données brutes.

## Acceptation
- décision persistée ;
- audit trail ;
- version approuvée enregistrée ;
- reprise correcte du workflow ;
- tests approbation/rejet/correction/interruption.
