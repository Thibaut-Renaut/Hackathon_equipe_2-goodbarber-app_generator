# Intégration GoodBarber : capacités réelles, templates et synchronisation

## 1. Contrainte fondamentale

Le template initial doit être créé manuellement dans l'application GoodBarber, car l'API et le MCP disponibles dans le contexte du projet ne permettent pas de générer librement ce template.

Le système ne doit jamais prétendre qu'une capacité existe sans l'avoir vérifiée dans la documentation ou dans le schéma des outils réellement disponibles.

## 2. Deux temps distincts

### Temps A — Préparation humaine du template
1. Créer un ou plusieurs templates de départ dans l'interface GoodBarber.
2. Définir les sections et composants de base.
3. Configurer les éléments qui ne sont pas exposés par API/MCP.
4. Documenter les limites et les variantes disponibles.
5. Fournir au système l'identifiant de l'application/template si applicable.

### Temps B — Adaptation intelligente
1. Lire le catalogue des outils API/MCP disponible.
2. Inspecter les schémas d'entrée et les descriptions.
3. Construire un `GoodBarberCapabilityRegistry`.
4. Mapper chaque intention AppBlueprint à une capacité réellement supportée.
5. Identifier les actions manuelles nécessaires.
6. Présenter un plan de synchronisation et un diff.
7. Exécuter uniquement après approbation.
8. Vérifier l'état réel après opération.

## 3. Capability Registry

Chaque capacité doit avoir :
- `capability_id`
- `tool_name` exact
- `source` (`api`, `mcp`, `manual`)
- `description`
- `input_schema`
- `read_or_write`
- `supports_create`
- `supports_update`
- `supports_delete`
- `idempotency_strategy`
- `required_permissions`
- `known_constraints`
- `verified_at`
- `verification_status`

Ne pas inventer le nom d'un outil. Les noms et arguments doivent provenir du catalogue réellement disponible.

## 4. Mapping intelligent

Le Final App Architect produit une intention indépendante de GoodBarber :
- type de section ;
- rôle UX ;
- contenus ;
- navigation ;
- médias ;
- design tokens ;
- interactions attendues.

Le `GoodBarberMapper` compare cette intention au registre des capacités et propose :
- correspondance directe ;
- correspondance approximative ;
- alternative acceptable ;
- action manuelle ;
- fonctionnalité non supportée.

Le modèle peut recommander le meilleur outil parmi les capacités découvertes, mais un validateur déterministe vérifie le schéma et les permissions avant exécution.

## 5. Modèle de décision

Pour chaque section candidate, évaluer :
- adéquation au besoin métier ;
- adéquation au contenu disponible ;
- adéquation à l'audience ;
- compatibilité avec les composants GoodBarber disponibles ;
- effort de configuration ;
- cohérence avec la navigation ;
- qualité de l'expérience mobile.

Ne pas sélectionner un composant uniquement parce que son nom semble correspondre.

## 6. Synchronisation sûre

- Toujours générer un plan/diff avant les opérations d'écriture.
- Conserver les IDs GoodBarber retournés.
- Maintenir un mapping `blueprint_id` → `goodbarber_id`.
- Rendre les opérations idempotentes autant que possible.
- Lire l'état distant avant de créer si l'opération peut produire un doublon.
- Ne pas supprimer automatiquement un élément existant.
- Prévoir dry-run.
- Enregistrer requêtes, réponses, erreurs et timestamps sans secrets.
- Vérifier l'état après écriture.
- Arrêter si le résultat est ambigu.

## 7. Ce qui doit rester manuel si non exposé

Le système doit produire une checklist explicite pour les éléments impossibles à automatiser :
- création ou modification du template initial ;
- choix visuel dans l'éditeur si non exposé ;
- configuration d'éléments natifs non exposés ;
- publication ou opérations irréversibles non autorisées.

## 8. Preview

Le React renderer reproduit l'intention du blueprint, pas nécessairement chaque comportement natif GoodBarber. Après synchronisation, l'équipe contrôle l'application réelle dans GoodBarber et note les divergences.
