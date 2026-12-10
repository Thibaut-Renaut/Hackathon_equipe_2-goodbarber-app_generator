# P07 — Business DNA modulaire et intelligence

## Mission
Consolider les Knowledge Facts en sous-profils Business DNA conformes à `business-dna.schema.json`.

## Modules
identity ; activity_and_offerings ; locations_and_contact ; audiences ; positioning_and_value_proposition ; brand_personality_and_voice ; digital_presence ; content_inventory ; history_and_events ; competitors_and_market ; business_goals ; operational_information.

## Règles
- séparer observed et inferred ;
- chaque donnée observée référence des fact_ids ;
- ne pas faire disparaître les contradictions ;
- dater les informations périssables ;
- mesurer le niveau de couverture par module ;
- signaler les lacunes et suggérer une recherche ciblée ;
- ne pas inventer des objectifs business ;
- distinguer les concurrents directs, indirects et inspirations.

## Sortie
Business DNA modulaire versionné + rapport de couverture + contradictions + lacunes + questions à poser à l'utilisateur si une information essentielle est absente.

## Acceptation
Chaque valeur observée est traçable vers des faits. Les inférences ont une justification. Les modules incomplets sont explicitement marqués.
