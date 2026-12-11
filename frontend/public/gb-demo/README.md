# Images de démonstration (mode Exemples de /generate)

En mode Exemples, il n'y a pas de backend pour servir les assets. Ces images remplacent les assets des données d'exemple
(correspondance dans `src/features/create/demoAssets.ts`), dans /generate seulement : le Studio ne les utilise pas.
Les photos de Corse servent au scénario « photos » (`src/data/demo-photos/`, mode Exemples par défaut) ;
`hero.webp` et `logo.webp` servent aussi au scénario d'origine.

| Fichier | Asset de la fixture | Source | Auteur | Licence |
|---|---|---|---|---|
| `hero.webp` | `asset_hero` (« Vue sur le golfe d'Ajaccio ») | [Unsplash, « A sea view in Ajaccio, Corsica, France »](https://unsplash.com/photos/a-stone-wall-overlooking-a-body-of-water-ZIk-1uTnbJ4) | Jon Amdall | [Licence Unsplash](https://unsplash.com/license) : usage libre, y compris commercial, sans attribution obligatoire |
| `logo.webp` | `asset_logo` | Monogramme « JG » dessiné pour le projet (Pillow), couleur primaire de la charte de la fixture (#1F5E4B) | équipe du projet | Création du projet, aucune restriction |
| `beach.webp` | `asset_beach` (scénario photos) | [Wikimedia Commons, « Cala du Chiesa - îles Lavezzi »](https://commons.wikimedia.org/wiki/File:Cala_du_Chiesa_-_%C3%AEles_Lavezzi.jpg) | Gzzz | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `oldtown.webp` | `asset_oldtown` (scénario photos) | [Wikimedia Commons, « AjaccioCentreHistorique 2018-05 »](https://commons.wikimedia.org/wiki/File:AjaccioCentreHistorique_2018-05.jpg) | Mussklprozz | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `harbour.webp` | `asset_harbour` (scénario photos) | [Wikimedia Commons, « 2024-10-05 View of Ajaccio from the ferry harbor »](https://commons.wikimedia.org/wiki/File:2024-10-05_View_of_Ajaccio_from_the_ferry_harbor.jpg) | Alexkom000 (Alexey Komarov) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `gulf.webp` | `asset_gulf` (scénario photos) | [Wikimedia Commons, « Korsika – Golf von Ajaccio – Bastelicaccia »](https://commons.wikimedia.org/wiki/File:Korsika_%E2%80%93_Golf_von_Ajaccio_%E2%80%93_Bastelicaccia_-_panoramio.jpg) (import Panoramio) | giggel | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |

Hôtel « Jardins du Golfe » : entreprise fictive de la fixture ; aucun vrai logo n'existe.

Traitement :
- `hero.webp` : redimensionnée en 960 × 720 (format 4/3 de l'emplacement d'en-tête), WebP qualité 74 (≈ 76 Ko) ;
- `logo.webp` : 256 × 256, WebP qualité 90 (≈ 9 Ko) ;
- photos Commons : vignette 1280 px de la page du fichier, recadrée au centre en 16/9 puis redimensionnée en 960 × 540,
  WebP qualité 74 (58 à 91 Ko). Ces modifications sont signalées ici, comme le demandent les licences CC BY et CC BY-SA ;
  les images modifiées restent sous la licence de l'original (CC BY-SA : même licence).

Pourquoi Commons et pas Unsplash pour les photos de Corse : le téléchargement depuis Unsplash passe par une vérification
anti-robot ; les fichiers Commons ont une licence explicite sur leur page.

## `ferries/` : génération enregistrée Corsica Ferries

Les 15 images (14 photos et le logo) référencées par `src/data/corsica-ferries-final.json` en mode démo, téléchargées le 2026-12-11 depuis `co.corsicaferries.com` (site de Corsica Ferries) et retrouvées par leur texte alternatif. Redimensionnées à 900 px de large au plus, WebP qualité 80. **Images de Corsica Ferries, utilisées pour une démo interne seulement : ne pas publier ni réutiliser hors de cette démo.**
