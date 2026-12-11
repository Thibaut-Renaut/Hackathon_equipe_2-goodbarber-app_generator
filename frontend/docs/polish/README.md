# P10J — finition de /generate

Captures `before/` (état au début de la mission, commit `e022061`, en anglais) et `after/` (fin de mission, interface en français), mêmes noms de fichiers : 1440×900 et 1366×768, plus 390×844 pour le formulaire et la vue finale. `after/` ajoute le 1920×1080 et les pages / (`home-*`) et /studio (`studio-*`). Chaque dossier contient un `_report.txt` qui donne le défilement vertical et horizontal de chaque capture : 0 pour tous les états de /generate sur ordinateur ; / et /studio défilent verticalement, comme avant la traduction (grille de 19 modèles comme sur GoodBarber, tableau de bord) ; aucun défilement horizontal nulle part.

## Comparaison état par état

| État | Avant | Après |
|---|---|---|
| Formulaire | Cylindre trop présent, bandeau crème en haut, « Edit » corail à 2,8:1, anneau de focus épais, liens petits | Cylindre voilé, fond blanc uni, liens soulignés en texte foncé de 40 px de haut, focus fin et net |
| Génération | Aurore rose cannelée, lignes de log estompées (contraste insuffisant), champ e-mail collé à la colonne, « Notify me » foncé qui fait concurrence au bouton principal | Fond neutre, log lisible à 14 px, e-mail sous la phrase avec un bouton secondaire, une seule action principale |
| Carte de validation | Ombre de verre lourde, log, e-mail et carte affichés en même temps | Carte seule sous la phrase, ombre neutre, l'e-mail est caché pendant la validation |
| Erreur | Côté droit vide, points rouges | Points masqués, un message et deux actions (« Réessayer », « Voir ce qui s'est passé ») |
| Vue finale | Bouton désactivé qui paraît cassé, points redondants, colonnes non alignées, texte à 13 px, liste de contrastes qui répète « 3/3 », triangles par défaut | Bouton désactivé gris et assumé, colonnes alignées sur le haut du téléphone, texte d'au moins 14 px, liste de contrastes dans « Détails accessibilité », chevrons uniformes |
| Mobile | Page longue, bouton désactivé qui paraît cassé | Sections rapprochées, cibles de 44 px |

## Défaut restant

- À 1366×768, l'étape « Prêt à créer votre app ? » est placée bas (la navigation arrive vers y ≈ 733). Je ne l'ai pas changé pour que le titre ne saute pas d'une étape à l'autre.
