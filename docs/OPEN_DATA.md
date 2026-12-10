# Open data (critère I)

## 1. Portail data.corsica — vérifié le 2026-12-10

- Plateforme : **Data Fair** (Koumoul). L'ancienne API compatible Opendatasoft (`/api/explore/v2.1/…`) répond `410` : ne pas l'utiliser.
- Catalogue : `GET https://data.corsica/data-fair/api/v1/datasets?q=<texte>&size=<n>&select=id,title,license` → `{count, results[]}` (887 jeux au moment de la vérification).
- Lignes d'un jeu : `GET https://data.corsica/data-fair/api/v1/datasets/<id>/lines?q=<texte>&size=<n>` → `{total, next, results[]}` (pagination par `after`).
- Exemple utile : `ghtwns803tm5tleerlhqnwdx` « Hébergements collectifs classés en France » (classement officiel des hôtels, Licence Ouverte 2.0).
- Les autres paramètres (filtres par champ, géo, `qs`…) sont à vérifier dans la doc d'API de chaque jeu (`/datasets/<id>/api-docs.json`) avant usage.

## 2. Trois usages dans le pipeline

| Usage | Exemple | Effet |
|---|---|---|
| **Corroboration** | Le site dit « 3 étoiles » ; le jeu de classement aussi | facteur `open_data_match` dans la confiance ; fait `observed` avec `extraction_method=open_data_api` |
| **Enrichissement de contenu** | Lieux, événements, patrimoine, équipements autour de l'entité | rubrique `open_data_discovery` / `map_locations`, contenus `open_data_record` avec licence |
| **Compréhension du contexte** | Capacité touristique de la commune, population… | faits de contexte pour la stratégie (jamais présentés comme des faits sur l'entité) |

## 3. Service `OpenDataService`

- `search_datasets(query, location_hint) -> list[DatasetCandidate]` (titre, id, licence, thèmes).
- `find_entity_records(dataset_id, entity_name, location_hint) -> list[Record]` (recherche `q`, puis filtrage déterministe : similarité du nom + commune).
- `nearby_records(dataset_id, geo, radius_km)` si le jeu a des coordonnées (à vérifier jeu par jeu).
- Chaque jeu utilisé devient une source `open_data` dans le Source Registry (portail, dataset_id, licence, URL d'API) ; chaque ligne utilisée devient un document `open_data_record`.
- Liste de jeux « connus utiles » par type d'organisation dans `config/open_data.json` (à compléter pendant le hackathon) ; la recherche libre complète cette liste.

## 4. Extensions possibles

data.gouv.fr (API udata), API Recherche d'entreprises (SIREN, NAF, adresse), Base Adresse Nationale (géocodage), DATAtourisme. À n'ajouter qu'une fois data.corsica intégré et démontré.
