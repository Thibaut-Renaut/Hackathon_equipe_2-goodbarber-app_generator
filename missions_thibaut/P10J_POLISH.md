# P10J — Finitions de /generate : propre, épuré, ergonomique

Objectif : faire de `/generate` (formulaire, génération, validation, vue finale) une page au rendu **très propre, sobre et ergonomique**, dans l'esprit d'Apple : beaucoup d'air, une hiérarchie évidente, peu de couleurs, des alignements rigoureux, des animations discrètes. Maintenant que la page porte beaucoup d'informations, le décor doit s'effacer devant le contenu.

**Mode autonome** : Thibaut est absent pendant la mission. Ne t'arrête pas pour demander une validation de plan : décide, applique, vérifie toi-même avec des captures, et documente tes choix dans le rapport. Ne t'arrête que pour les conditions d'arrêt listées en bas.

Branche : **`dev-front-2`** (pas de nouvelle branche, pas de PR, rien dans `main`). **Commite et pousse après chaque grande partie** (1, 2, 3…), pour que le travail ne soit jamais perdu si la session s'interrompt.

Ne pas toucher : la page `/` (clone GoodBarber), le Studio, le backend, les schémas, la logique du run, les règles de données (rien d'inventé, origines affichées, champs absents gérés). Aucune nouvelle dépendance. Ne commite pas `config/providers.json` ni les snapshots de `docs/`.

## 0. État des lieux (avant de modifier)

Prends des captures **avant** de tous les états, en 1440×900 et 1366×768, dans `frontend/docs/polish/before/` :
- formulaire : chaque étape, une erreur, le récapitulatif ;
- génération : recherche, charte appliquée, longue étape avec chronomètre, écriture GoodBarber, champ e-mail ;
- carte de validation ;
- erreur (`run_failed`) ;
- vue finale (`corsica-ferries-final&view=final`), puis avec « Information to provide » et « Run details » ouverts ;
- vue finale du run incomplet ;
- mobile 390×844 : formulaire et vue finale.

Note dans le rapport, pour chaque état, les 3 défauts visuels les plus gênants.

## 1. Fond et décor

- **Supprime l'aura rouge-orangée derrière le téléphone** et calme fortement le fond Aurora : soit un fond blanc ou gris très clair uni, soit un dégradé neutre à peine perceptible. Choisis la version la plus propre ; le fond ne doit plus attirer l'œil.
- Le cylindre d'apps du formulaire reste, mais vérifie qu'il ne nuit pas à la lisibilité (voile suffisant).
- Plus aucune ombre ou lueur colorée décorative. Les ombres, s'il en reste, sont neutres, douces et cohérentes partout.
- Le téléphone (cadre « Mon app », bordure #0F1A2E) reste le point focal.

## 2. Système de design (tokens)

Regroupe dans `generate.css` (ou un fichier de tokens propre à `/generate`) des variables cohérentes, et remplace les valeurs isolées :
- **Espacements** : une échelle de 4/8 px (4, 8, 12, 16, 24, 32, 48, 64…). Plus aucun espacement arbitraire.
- **Typographie** : une échelle limitée (environ 5 tailles), deux graisses principales, interlignage confortable (≈ 1,5 pour le texte courant, plus serré pour les titres). **Corps de texte jamais en dessous de 14 px** sur bureau ; les textes secondaires (logs, légendes) jamais en dessous de 12 px.
- **Couleurs** : texte principal, texte secondaire, texte tertiaire, bordures, fond, une seule couleur d'accent (celle du bouton principal), une couleur d'erreur. Contraste WCAG AA vérifié pour tous les textes.
- **Rayons** : 2 ou 3 valeurs, cohérentes (boutons, carrés de sources, champs).
- **Animations** : 2 ou 3 durées et une seule courbe d'accélération, utilisées partout.

## 3. Mise en page et hiérarchie

N'hésite pas à réorganiser si c'est plus clair. Principes :
- **Une seule chose importante à la fois** dans chaque zone. À chaque état, l'œil doit savoir où aller en moins d'une seconde.
- **Grille** : colonnes alignées sur une grille commune ; les bords gauches des blocs de texte s'alignent ; le téléphone est centré précisément.
- **Colonne gauche** (génération et vue finale) : titre → phrase → logs → actions, avec des espacements réguliers. Largeur de ligne lisible (pas plus de ~60 caractères).
- **Colonne droite** : pendant la génération (sources, couleurs, images) et sur la vue finale (scores, accessibilité, sources), même alignement, même rythme vertical.
- **Vue finale** : vérifie que le récapitulatif est lisible d'un coup d'œil : scores en tête, « Before you publish » clair, détails repliés. Réduis tout ce qui est redondant (par exemple un chiffre affiché deux fois).
- **Points d'avancement, logs, chronomètre** : discrets, alignés, sans rien qui bouge autour d'eux.
- **Aucun défilement de page** sur bureau (1366×768, 1440×900, 1920×1080), dans tous les états. Sur mobile, défilement vertical naturel, sans débordement horizontal.

## 4. Composants et états

Pour chaque élément interactif (boutons, champ du formulaire, pastilles de liens, points d'avancement cliquables, carrés de sources, éléments repliables, champ e-mail, « Replay assembly ») :
- états **survol, focus clavier (anneau visible et propre), actif, désactivé**, cohérents entre eux ;
- zones cliquables d'au moins 40 px de haut (44 px sur mobile) ;
- un seul style de bouton principal, un seul style de bouton secondaire, un seul style de lien.
- Le bouton « Open my app in GoodBarber » désactivé doit paraître volontairement désactivé, pas cassé.
- Les éléments repliables : même chevron, même animation, même espacement.

## 5. Contenu et micro-copie

- Relis tous les textes de l'interface (anglais) : courts, cohérents, même ton, même capitalisation (« Sentence case » partout), pas de point final dans les titres et boutons.
- Les données du site (français) gardent leur langue, mais leur présentation doit être aussi propre que le reste (pas de texte tronqué au milieu d'un mot, ellipses propres).

## 6. Mouvement

- Toutes les animations sur `transform` et `opacity`, avec les durées et la courbe des tokens.
- Rien ne doit clignoter, sauter ou se superposer (vérifie particulièrement les changements de phrase, les logs, l'apparition de la vue finale).
- `prefers-reduced-motion` : simples fondus, partout.

## 7. Vérification finale (obligatoire)

- Captures **après** des mêmes états, mêmes tailles, dans `frontend/docs/polish/after/`. Compare-les une à une avec les captures « avant » et corrige ce qui n'est pas mieux.
- Vérifie à l'œil, sur les captures « après » : alignements, espacements réguliers, aucune zone surchargée, aucune collision de texte, aucun texte trop petit.
- Vérifie au clavier : tout le parcours du formulaire jusqu'à la vue finale se fait au clavier, avec un focus toujours visible.
- Suite complète des tests (3 fois de suite, pour s'assurer qu'aucun test n'est instable), build, lint, `validate_kit`.
- Mesure le poids du chunk `/generate` avant et après : il ne doit pas grossir sensiblement.

## Conditions d'arrêt

S'arrêter seulement si : une dépendance serait nécessaire ; une modification du back, des schémas ou de la logique du run serait nécessaire ; un test ne peut pas être remis au vert. Dans ce cas, commite ce qui fonctionne, pousse, et explique le blocage dans le rapport.

## Rapport de fin

Pour Thibaut, à lire en rentrant, concis :
1. Les 5 changements les plus visibles, avec une phrase chacun.
2. Les tokens retenus (espacements, tailles, couleurs, rayons, durées).
3. Ce qui a été réorganisé et pourquoi.
4. Les défauts relevés au départ qui restent, s'il y en a.
5. Les URL à ouvrir pour juger (formulaire, rejeu x4, vue finale).
6. Tests, build, lint, poids du chunk, commits poussés.
