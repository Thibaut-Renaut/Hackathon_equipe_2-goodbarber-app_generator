# /generate à la charte GoodBarber

Captures après la passe « charte GoodBarber » (ADR-095), en 1366×768, 1440×900 et 1920×1080. `_report.txt` donne, pour chacune, le défilement de la page et, sur la vue finale, le débordement de la colonne de gauche (`leftColumnOverflow`).

| Fichier | État |
|---|---|
| `home-*` | page / (référence GoodBarber), pour la comparaison côte à côte |
| `form-1-name-*` | formulaire, première question (champ actif : bord saumon cerclé d'encre) |
| `form-2-error-*` | message d'erreur |
| `form-4-links-*` | pastilles des liens (crème) |
| `form-5-recap-*` | récapitulatif, « Créer mon app » avec le focus |
| `gen-assembly-*` | génération (scénario photos, rejeu x4) |
| `review-card-*` | carte de validation |
| `final-*` | vue finale, sections repliées : `leftColumnOverflow=0` aux 3 tailles |
| `final-open-*` | vue finale, toutes les sections dépliées : la colonne défile seule |

## Couleurs reprises (toutes dans `src/components/create/gb-create.css`, relevées sur fr.goodbarber.com/create/templates/)

| Valeur | Sur GoodBarber | Sur /generate |
|---|---|---|
| #FE6C75 | bouton « Suivant », étape active, carte survolée ou sélectionnée | bouton principal (y compris « Ouvrir mon app dans GoodBarber » désactivé : sans flèche ni ombre), flèche du champ, point d'étape courant, liseré du focus, champ actif, survol des lignes du récapitulatif et des carrés de sources |
| #1C2A39 | texte principal, texte du bouton « Suivant » | texte, texte sur le saumon (5,29:1), anneau de focus |
| #6A707F | texte d'attente du téléphone | texte secondaire (4,96:1 sur blanc ; jamais sur le crème : 4,499:1) |
| #FFF2E3 | fond des cartes, dégradé du haut de page, trait des étapes | dégradé de fond, filets, pastilles, carrés « + » |
| #BFD0D7 / #9FB2BB | contour des filtres / survol | contours des champs, boutons secondaires, carrés ; points d'étape à faire / faits |
| `linear-gradient(#FFF2E3 -10.5%, transparent 30.45%)` fixe | fond de `body` | fond de toute la page |
| rgba(255,255,255,.3) en `inset 0 0 400px` | survol du bouton « Suivant » | survol du bouton principal et de la flèche du champ |
| 0 5px 10px rgba(28,42,57,.15) / 0 2px 8px rgba(63,73,96,.15) | bouton « Suivant » / info-bulle | bouton principal, carte, téléphone / pastilles |
| rayons 8 / 15 / 100 px | info-bulle / cartes / pilules | mêmes usages |
