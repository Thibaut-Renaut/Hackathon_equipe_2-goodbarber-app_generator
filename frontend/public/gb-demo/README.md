# Images de démonstration (mode Exemples de /generate)

En mode Exemples, il n'y a pas de backend pour servir les assets. Ces images remplacent, pour la seule fixture,
les assets de `asset_inventory` (correspondance dans `src/features/create/demoAssets.ts`). Le Studio ne les utilise pas.

| Fichier | Asset de la fixture | Source | Auteur | Licence |
|---|---|---|---|---|
| `hero.webp` | `asset_hero` (« Vue sur le golfe d'Ajaccio ») | [Unsplash, « A sea view in Ajaccio, Corsica, France »](https://unsplash.com/photos/a-stone-wall-overlooking-a-body-of-water-ZIk-1uTnbJ4) | Jon Amdall | [Licence Unsplash](https://unsplash.com/license) : usage libre, y compris commercial, sans attribution obligatoire |
| `logo.webp` | `asset_logo` | Monogramme « JG » dessiné pour le projet (Pillow), couleur primaire de la charte de la fixture (#1F5E4B) | équipe du projet | Création du projet, aucune restriction |

Hôtel « Jardins du Golfe » : entreprise fictive de la fixture ; aucun vrai logo n'existe.

Traitement : `hero.webp` redimensionnée en 960 × 720 (format 4/3 de l'emplacement d'en-tête), WebP qualité 74 (≈ 76 Ko) ;
`logo.webp` 256 × 256, WebP qualité 90 (≈ 9 Ko).
