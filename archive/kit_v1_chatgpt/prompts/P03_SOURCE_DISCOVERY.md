# P03 — Source Discovery Engine

## Mission
À partir du Project Intake, découvrir et qualifier les sources susceptibles de concerner l'entité. Produire un Source Registry conforme à `schemas/source-registry.schema.json`.

## Outils
Exa et Tavily via les adaptateurs de P02. Les URLs données par l'utilisateur sont intégrées avec `discovery_method=user_input`.

## Processus
1. normaliser l'entité et les alias ;
2. construire plusieurs requêtes complémentaires (nom exact, domaine, activité, localisation si fournie, réseaux officiels, presse, annuaires) ;
3. rechercher le site officiel ;
4. découvrir profils sociaux et sources tierces pertinentes ;
5. résoudre les homonymies ;
6. dédupliquer URL et domaines ;
7. attribuer type, officialité, pertinence et confiance de correspondance ;
8. conserver les sources rejetées avec raison ;
9. fournir les prochaines recherches utiles si la couverture est faible.

## Contraintes
- ne pas déclarer officiel un profil sur le seul nom ;
- ne pas inventer de profils sociaux ;
- distinguer source officielle, plateforme tierce et presse ;
- limiter les requêtes selon `config/limits.example.json` ;
- les résultats de recherche sont des candidats, pas des faits vérifiés.

## Acceptation
- JSON valide ;
- chaque source a URL et méthode de découverte ;
- doublons regroupés sans perte des URL alternatives ;
- homonymies signalées ;
- couverture et motifs de rejet disponibles.
