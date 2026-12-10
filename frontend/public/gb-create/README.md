# Ressources de la page « Create » de GoodBarber

Ressources de GoodBarber, reproduites avec leur autorisation pour le hackathon. Ne pas réutiliser ni publier en dehors de ce projet.

Récupérées une fois le 2026-12-10 depuis https://www.goodbarber.com/create/templates/ (P10D). Rien n'est chargé depuis le CDN de GoodBarber au moment de l'affichage : la démo marche hors connexion.

| Fichier | Origine |
|---|---|
| `logo-goodbarber.svg`, `platform-*.svg`, `icons/<id>.svg` | SVG intégrés à la page (logo, logos Android / iOS / PWA, icône de chaque modèle) |
| `cards/<id>.png`, `cards/<id>@1x.webp`, `cards/<id>@2x.webp` | images des cartes de modèles (`<id>` = `data-id` de la carte) |
| `preview-placeholder.png`, `mobile.svg` | téléphone vide (« Choose an app type to start ») |
| `arrow-right.svg` | flèche du bouton « Next » (Font Awesome Free 6.7.2, licence indiquée dans le fichier) |
| `previews/<id>.webp` | **captures d'aperçus GoodBarber** : l'aperçu de l'app de démonstration de chaque modèle, que la page affiche dans un `iframe` après sélection, capturé avec Edge (fenêtre 397 × 806, densité 2) puis converti en webp. Images fixes : l'aperçu ne défile pas comme sur la page de référence. Aussi utilisées par le carrousel du téléphone de /generate (P10F, `features/create/showcase.ts`). |

La police (Plus Jakarta Sans, licence OFL) vient du paquet `@fontsource/plus-jakarta-sans`, pas de ce dossier.
