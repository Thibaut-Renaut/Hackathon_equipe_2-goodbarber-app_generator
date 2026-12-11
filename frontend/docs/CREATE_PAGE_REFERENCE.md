# Relevé de la page de référence « Create » de GoodBarber (P10D, étape 0)

> Page : https://www.goodbarber.com/create/templates/ — relevée le 2026-12-10 avec Edge piloté par le Playwright du backend (`channel="msedge"`).
> Reproduction autorisée par l'équipe GoodBarber pour le hackathon. Le bandeau de consentement a été **masqué en CSS, sans clic** (comme l'ADR-035) : aucun consentement donné.
> Captures conservées dans `create-page-reference/` : comparaison côte à côte en 1440 × 900 et parcours complet en 1920 × 1080 (WebP, voir §6). Les captures de travail du relevé (états, autres tailles) ont été retirées pour alléger le dépôt (elles restent dans l'historique git, commit 38df005). Valeurs = styles **calculés** par le navigateur.

> **P10J (2026-12-11) : textes en français.** Les libellés du clone (étapes, titre, description, filtres, noms et descriptions des modèles, texte du téléphone vide, bouton « Suivant », titre de l'onglet) sont recopiés mot pour mot de la version française https://fr.goodbarber.com/create/templates/, relevée sans session avec Chromium (navigateur sans profil, bandeau de cookies non cliqué). Mise en page, styles et captures d'apps inchangés. Textes propres au clone, absents de la référence, traduits dans le même ton : le lien « Déjà en ligne ? Générez votre app automatiquement », les libellés accessibles (« Étapes », « Filtrer les types d’app », « Types d’app », « Aperçu de l’app », « Aperçu du modèle d’app … », « (terminée) »). Les tableaux ci-dessous gardent les valeurs anglaises du relevé d'origine.

## 1. Constats importants

| Constat | Conséquence pour le clone |
|---|---|
| La police déclarée s'appelle **« Plus Jakarta Text »**, mais les fichiers servis sont **Plus Jakarta Sans** (`PlusJakartaSans-Regular.woff2` et `-Bold.woff2`, CDN de GoodBarber). **Seules les graisses 400 et 700 sont chargées** : 300 s'affiche en 400 et 600 en 700. | Charger uniquement 400 et 700 (sinon le rendu des étapes, filtres et libellés diffère). Origine du fichier : à décider (question posée). |
| **L'ordre des cartes est aléatoire** à chaque chargement (5 ordres différents sur 5 chargements). | Pas d'ordre « de référence » : le clone mélange aussi, avec une option d'ordre fixe pour les tests et les captures. |
| Après sélection, le téléphone affiche un **`iframe` d'une app de démonstration réelle** (`…rsc.cdn77.org/portal_preview_dynamic/?json=…<data-preview-path>`), rendue à l'échelle 0,8333 (397 × 806 → 331 × 672), défilable. | Interdit à l'affichage (aucune requête externe). Remplacement proposé : capture de chaque aperçu, servie localement. |
| 19 modèles (14 « Content », 5 « eCommerce »). Chaque carte porte `data-id`, `data-type` (`classic` / `shop`), `data-preview-path`, `data-root-type`. | Repris dans `features/create/templates.ts`. |
| Le pied de page avec « Next » n'existe qu'après une sélection. « Next » est un `<button>` (pas un lien). | Clone : navigation vers https://www.goodbarber.com/create/ (mission). |

## 2. Structure et dimensions (1440 × 900)

| Élément | Mesure |
|---|---|
| `body` | fond `linear-gradient(#FFF2E3 -10.5%, rgba(255,255,255,0) 30.45%)`, `background-attachment: fixed` ; police 14 px, couleur #000 |
| En-tête `header#main-header-container` | `position: fixed`, hauteur **90 px**, fond blanc, z-index 200, contenu centré ; conteneur 1200 px, `padding: 0 20px` |
| Logo | SVG 177 × 38 (lien vers goodbarber.com), à x = 140 |
| Barre d'étapes `.steps` | 5 × 150 px (750 px) ; pastille 28 × 28, bord 2 px, rond, chiffre 18 px / 23 px ; libellé 12 px, marge haute 15 px ; trait 3 px à 13 px du haut entre pastilles |
| Conteneur principal | `margin-top: 90px`, max 1200 px, `padding: 0 20px 50px`, centré |
| Deux colonnes `.templates-preview-container` | flex, `justify-content: space-between`, `gap: 100px`, `padding-bottom: 100px` ; gauche **729 px**, droite **331 px** |
| Bloc titre `.header-block` | marge 30 px 0 ; h1 25 px / 700 / #1C2A39 ; mot « building » en `<b>` #FE6C75 ; description 14 px / 1,5 ; logos plateformes (Android 41 × 23, iOS 47 × 23, PWA 62 × 23) avec `gap: 20px`, marge haute 20 px |
| Filtres `.category-filter-bar` | flex, `gap: 10px`, marge basse 18 px ; pilule 13,5 px / 600 (rendu 700), `padding: 8px 18px`, rayon 100 px, hauteur 31,5 px |
| Grille `.categories-container` | grid **3 × 235 px**, `gap: 12px` ; carte **235 × 245** (`max-height: 245px`), fond #FFF2E3, bord 2 px #FFF2E3, rayon **15 px**, `padding: 0 10px`, `overflow: hidden`, transition `border-color .2s` |
| Titre de carte | flex centré, hauteur 60 px, `gap: 10px`, `max-width: 80%` ; icône SVG hauteur 20 px, `fill: #1C2A39` ; libellé 16 px / 700 / 24 px |
| Image de carte | conteneur 205 px de large (rognée par la carte) ; image 205 × 224 (webp 1x 205 px, 2x 410 px, repli png) |
| Téléphone `.iphone-mock` | **331 × 672**, fond blanc, rayon **26 px**, ombre `0 12px 48px -16px rgba(169,151,117,.8)`, `position: sticky; top: 110px`, `margin-top: 20px` (147 px si hauteur de fenêtre ≥ 949 px), réduit par `scale()` quand la hauteur est < 802 px |
| Téléphone vide | image de fond `bg-preview-mockup-image_placeholder.png` (squelette gris), voile blanc 80 %, icône `mobile.svg` 29 × 39, texte « Choose an app type to start » 16 px / 600 / #6A707F, `padding: 0 30px`, marge haute 10 px |
| Pied de page `.footer-next-step` (après sélection) | `position: fixed; bottom: 0`, z-index 100, `padding-bottom: 30px`, fond `linear-gradient(rgba(255,255,255,0) -77%, #fff 10%)`, ombre `0 -20px 34px #fff` ; largeur `calc(100% - 431px)` si hauteur ≤ 1002 px (bouton centré sous la colonne gauche) |
| Bouton « Next » | `.btn.btn-next-step.dark.large.next.rounded` : fond #FE6C75, **texte #1C2A39**, 18 px / 500 (rendu 400), `padding: 19px`, rayon 100 px, largeur max **300 px** (300 × 60), ombre `0 5px 10px rgba(28,42,57,.15)`, flèche 18 × 18 noire après le texte (`gap: 10px`) qui glisse de 6 px au survol |

### Autres tailles

| Fenêtre | Différences |
|---|---|
| 1920 × 1080 | même mise en page centrée (conteneur à x = 360) ; téléphone `margin-top: 147px` (y = 216) ; pied de page sur toute la largeur (hauteur > 1002 px), bouton centré dans la fenêtre |
| 1024 × 768 | conteneur pleine largeur (x = 20) ; colonne gauche 553 px, cartes **271 px** (grille 2 colonnes) ; téléphone réduit (316 × 642, `scale(0.955)`) |
| 390 × 844 | en-tête 70 px, logo 130 × 28, pastilles seules + « Step 1 of 5 · Start » ; titre 24 px / 1,5 sur deux lignes ; grille 2 colonnes, cartes 169 × 200, libellé 14 px ; **téléphone masqué** ; « Next » pleine largeur en bas |

## 3. Couleurs

| Rôle | Valeur |
|---|---|
| Texte principal | #1C2A39 |
| Accent (mot du titre, étape active, bordure de carte survolée ou sélectionnée, bouton) | #FE6C75 |
| Étape inactive : chiffre / fond et trait | #F5C389 / #FFF2E3 |
| Fond des cartes, dégradé du haut de page | #FFF2E3 |
| Filtre actif | fond #1C2A39, texte blanc, bord #1C2A39 |
| Filtre inactif | fond blanc, texte #1C2A39, bord #BFD0D7 |
| Info-bulle | fond rgba(28,42,57,.9), bord #323E4C, rayon 8 px, ombre `0 2px 8px rgba(63,73,96,.15)`, texte blanc 12 px / 16 px, `padding: 15px`, flèche 12 × 9 à 45 % |
| Texte d'attente du téléphone | #6A707F |

**Contrastes (WCAG AA), signalés sans modification** :

| Paire | Ratio | AA |
|---|---|---|
| #FE6C75 sur blanc (« building » 25 px gras, libellé « Start » 12 px) | ≈ 2,8 : 1 | ❌ (texte normal 4,5, grand texte 3) |
| #F5C389 sur #FFF2E3 (chiffres des étapes inactives) | ≈ 1,5 : 1 | ❌ |
| #1C2A39 sur #FE6C75 (bouton « Next ») | ≈ 5,3 : 1 | ✅ |
| #6A707F sur blanc (texte d'attente) | ≈ 4,9 : 1 | ✅ |
| Bord #BFD0D7 des filtres inactifs sur blanc | ≈ 1,6 : 1 | ❌ (composant non textuel, 3 : 1) — le texte reste lisible |

## 4. États

| État | Comportement mesuré | Capture |
|---|---|---|
| Survol d'une carte | bordure #FE6C75 ; `overflow` libéré ; info-bulle (description) sous la carte, `translateY(calc(100% + 9px))`, opacité 0 → 1 en 0,2 s | — |
| Filtre | « Content » ou « eCommerce » masque les autres cartes ; la pilule cliquée devient active | — |
| Carte sélectionnée | classe `selected`, bordure #FE6C75 ; téléphone : `iframe` de l'app de démo ; pied de page « Next » affiché | [`compare/side_selected_1440x900.webp`](create-page-reference/compare/side_selected_1440x900.webp) |

## 5. Contenu

Textes : titre « What kind of app are you **building**? » ; description « Pick the closest match. We'll set up the right screens and a starting look for you. You can change everything next. » ; filtres « All », « Content », « eCommerce » ; étapes « Start », « Look », « Navigation », « Name », « Account » ; téléphone « Choose an app type to start » ; bouton « Next ».

| Modèle | Filtre | `data-id` | Description (info-bulle) |
|---|---|---|---|
| Bookings | Content | 204 | Manage your scheduling and let your customers book services directly from their phone. |
| Chatbot | Content | 205 | Create an app with a built-in AI chatbot that answers questions using your own content. |
| Content Creator | Content | 203 | Unify your online presence and bring all your content together in one app. |
| Events | Content | 176 | Promote your events by distributing your agendas in an app. |
| Faith | Content | 168 | Bring your community together with an app. |
| Internal Communication | Content | 160 | Streamline communication within your company. |
| Newspaper | Content | 162 | Distribute your newspaper in an app. |
| Non-profit | Content | 171 | Create an application to promote and support your non-profit organization. |
| Online Courses | Content | 197 | Your courses and training, directly into your students' phones. |
| Other Content | Content | 177 | A ready-made app for whatever you publish. |
| Radio Station | Content | 164 | Let your audience listen to your station live on their phones. |
| School | Content | 167 | Get all the information you need about your school and ease communication with an app. |
| Services | Content | 178 | Create an application to promote your company's offerings. |
| Tourism | Content | 165 | Provide information on local destinations, events and restaurants. |
| Grocery | eCommerce | 201 | Let your customers order their groceries online and then pick them up in-store. |
| Local delivery + pickup | eCommerce | 202 | Let your customers order online and collect their purchases in-store. |
| Other Shop | eCommerce | 195 | A ready-made shop for whatever you sell. |
| Restaurant | eCommerce | 200 | Publish your restaurant's menu and let your customers order takeaway meals. |
| eCommerce | eCommerce | 198 | Create an app for your online store and sell your products. |

Ressources : images de carte `create_assets/build/img/categories/<id>/template-205.*.webp|png` et `template-410.*.webp` ; logo, icônes de carte et logos de plateformes en **SVG en ligne** ; `bg-preview-mockup-image_placeholder.png`, `mobile.svg`, flèche du bouton (variable CSS `--svg-arrow-right-solid-black`) ; polices `PlusJakartaSans-Regular.woff2` / `-Bold.woff2`.

## 6. Comparaison référence / clone (fin de P10D)

Captures prises avec Edge (Playwright, bandeau de consentement masqué en CSS, sans clic) sur la référence et sur le build servi en local, ordre des cartes forcé (`?order=` avec l'ordre relevé sur la référence).

| Capture | Contenu |
|---|---|
| [`compare/side_1440x900.webp`](create-page-reference/compare/side_1440x900.webp) | page 1 sans sélection, 1440 × 900 |
| [`compare/side_selected_1440x900.webp`](create-page-reference/compare/side_selected_1440x900.webp) | carte sélectionnée, aperçu et bouton « Next », 1440 × 900 |
| [`journey/journey_1_form_empty_1920x1080.webp`](create-page-reference/journey/journey_1_form_empty_1920x1080.webp) | `/generate` : formulaire vide |
| [`journey/journey_2_form_error_1920x1080.webp`](create-page-reference/journey/journey_2_form_error_1920x1080.webp) | erreur sous un champ |
| [`journey/journey_3_form_valid_1920x1080.webp`](create-page-reference/journey/journey_3_form_valid_1920x1080.webp) | formulaire valide |
| [`journey/journey_4_running_1920x1080.webp`](create-page-reference/journey/journey_4_running_1920x1080.webp) | génération en cours |
| [`journey/journey_5_review_1920x1080.webp`](create-page-reference/journey/journey_5_review_1920x1080.webp) | revue « Looks good » |
| [`journey/journey_6_done_1920x1080.webp`](create-page-reference/journey/journey_6_done_1920x1080.webp) | fin |
| [`journey/journey_7_studio_1920x1080.webp`](create-page-reference/journey/journey_7_studio_1920x1080.webp) | « See how it was built » → Studio |

Les mesures ci-dessous ont aussi été faites à 1024 × 768, 1920 × 1080 et 390 × 844 (captures non conservées).

Mesures (positions en px, `getBoundingClientRect`) : en-tête, logo, étapes, titre, description, cartes, téléphone et « Next » identiques à la référence aux quatre tailles. En-tête : moins de 0,6 % de pixels différents à 1024, 1440 et 1920 px, 1,8 % à 390 px (anticrénelage). Aucune requête vers un autre domaine que le serveur local.

Écarts restants :
- le bouton ajouté « Already online? Generate your app automatically » décale plateformes, filtres et grille de 58 px (1440) ;
- le téléphone affiche une **capture** de l'aperçu (pas l'app de démonstration en direct) : il ne défile pas et ne réagit pas ; l'aperçu de la référence varie lui-même d'un chargement à l'autre (barre d'onglets) ;
- le logo mène à `/` (accueil du clone) et non à goodbarber.com ; « Next » est un lien vers `https://www.goodbarber.com/create/` ;
- les cartes sont des `<button>` (la référence utilise des `div` cliquables) ; les icônes de carte ont leur couleur intégrée au SVG.
