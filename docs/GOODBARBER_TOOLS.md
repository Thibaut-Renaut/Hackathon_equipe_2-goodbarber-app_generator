# Outils GoodBarber : catalogue complet et macro-outils du pipeline

Inventaire du 2026-12-10, relu **en direct** (lecture seule) :
- **API Builder** (`myappapi`) : 1355 fonctions.
- **Serveur MCP** : 22 outils.

Les deux catalogues sont identiques au spike (`data/goodbarber/catalog_raw.json`, `mcp_catalog_raw.json`).

GoodBarber n'expose **aucun outil appelé « macro »** :
- ni dans les catalogues ;
- ni dans la documentation : l'API Classic n'est qu'une page de garde, et le guide MCP ne cite aucun outil.

Ses seules opérations « composées » sont listées en §2. Les macro-outils ci-dessous (§3) sont donc **les nôtres**. Chacun enchaîne des fonctions du catalogue pour appliquer une partie du blueprint final.

Légende de l'état :
- ✅ **automatisé** : règle du `SyncPlanner`, relue par l'exécuteur, testée en réel ;
- 🧪 **testé en réel** mais pas encore branché ;
- 📋 **schéma seulement** : à tester sur l'app de test avant tout usage (CLAUDE.md, ADR-075) ;
- 🚫 **interdit en sync** : suppression ou publication.

## 1. Surface GoodBarber

### 1.1 API Builder : un seul modèle d'appel

Le principe :
- `GET <cible>/functions/<id>` lit les valeurs ;
- `POST <cible>/functions/<id>` avec `{"options": …}` et une `Idempotency-Key` écrit ;
- chaque écriture crée une étape du journal (`/journal/<id>/undo|redo`).

Les cibles sont `app`, `sections/<id>` et `navigation/<mode>/items/<id>`.

| Famille | Nb | Ce qu'elle règle | Fonctions clés |
|---|---|---|---|
| `content.*` | 8 | Rubriques | `add_section`, `copy_section`, `move_section`, `set_section_icon`, `set_section_status`, `delete_section` 🚫, `delete_demo_content` 🚫 |
| `colors.*` | 6 | Palette | `create_palette` (22 couleurs : header, `main.color_1..4`, `basic`, fond, menu, séparateurs, 3 niveaux de boutons), `apply_palette`, `save_palette`, `update_design` (image de fond) |
| `fonts.apply_palette` | 1 | Typographie | `main_title`, `heading_1..6`, `normal_text` : police, interligne, espacement, taille |
| `general.*` | 10 | Header de l'app | `update_design` : `header.template` small/medium/big, `title.strategy` logo/title/titledesc, `logo.image`, image de fond, effet de défilement ; `header_action.add/update/reorder` (bouton d'action : URL, appel, mail, rubrique) ; `menu_button`, `more_button`, dégradés |
| `design_*` | 12 | Style global | `buttons` (sharp/rounded/round), `thumbnails` (forme, rayon, survol), `spacing` (densité, marges), `background` (couleur, image, dégradé), `fields`, `icons`, `haptics`, `login`, `floating_button` (bouton flottant avec lien) |
| `navigation.*` | 4 | Menu | `change_mode` (11 modes), `reorder_items`, `add_item`, `delete_item` 🚫 |
| `navigation_<mode>.*` | ~150 | Design du menu par mode | barre (couleurs, image, titres), élément (`item.title`, `item.icon`), style propre à un élément |
| `home.*` | 6 | Accueil | `add_widget` (14 types), `copy_widget`, `reorder_widgets`, `publish_widget`, `delete_widget` 🚫 |
| `widget_<type>.*` | ~300 | Blocs d'accueil | `change_template` (10 gabarits pour les articles : Classic, Visual Cards, Immersive Story…), `update_design` par gabarit (titre de bloc, tri, nombre d'items, couleurs), `crop_image` |
| `<rubrique>.*` | ~700 | Chaque type de rubrique : article, video, maps, agenda, photo, about, contact, sound, form, custom… | `list.change_template` (9 gabarits de liste pour les articles), `page.change_template` (4 gabarits de page), `copy_design_from`, `settings` (couleurs, polices), `content_settings` (nom, description, SEO, commentaires, catégories), `add_category`, `crop_image`, `set_gradient`, accès par groupe |
| `walkthrough.*` | 7 | Écrans d'accueil (onboarding) | `change_template`, `update_design`, `add_step`, `update_step` (titre, texte, image) |
| `preview_icon.update_name` | 1 | Nom de l'app | — |
| `commerce*`, `iap_*`, `loyalty`, `couponing`, `chat`, `userslist`… | ~200 | Boutique, abonnements, fidélité, communauté | hors périmètre (plan non concerné) |

Images côté Builder (logo, fond, header, écrans d'accueil) :
- les formats acceptés sont `{"file": <champ multipart>}`, `{"recent_image_id": n}` ou `{"library": {"source": "pexels"|"unsplash", "id"}}` ;
- **une URL seule n'est pas acceptée** ;
- notre client n'envoie pas encore de multipart ; c'est à ajouter pour le logo et les fonds.

### 1.2 Serveur MCP (22 outils)

| Outil | État | Usage |
|---|---|---|
| `content_get` | ✅ | lire les rubriques, catégories, contenus et blocs de page |
| `content_add` | ✅ | article, événement, lieu, vidéo, photos de galerie, blocs de page À propos/Form ; images par **URL publique** (réhébergées) |
| `content_change` | 📋 | modifier un contenu existant (titre, blocs, ordre, statut, SEO) : utile pour la **mise à jour** au lieu de la recréation |
| `content_remove` | 🚫 | — |
| `myapp_get_app` | ✅ lecture | pages, menu, blocs d'accueil, écrans ; `include: templates, icons, fonts, gradients` + `query` pour **chercher une icône ou une police par mot-clé** |
| `myapp_get_preview` | ✅ | lien d'aperçu (contient un jeton : jamais journalisé) |
| `myapp_change` | 📋 | changements en brouillon annulables par cible (`scope` app/page/home_block/menu/menu_item/screen) et intention (`colors`, `fonts`, `layout`, `style`, `images`, `logo`, `icons`, `texts`, `link`, `order`, `menu_type`, `page_settings`, `name`, `copy_design`, `app_style`, `look`) |
| `myapp_add` | 🧪 (catégorie) | page, bloc d'accueil, élément de menu, action de header, lien de bloc, catégorie, étape d'accueil, copie de page ou de bloc |
| `myapp_remove` | 🚫 | — |
| `myapp_undo` | 📋 | annuler ou rétablir une modification du brouillon |
| `studio_*` (6) | 📋 | page en code (HTML/JS) : ouvrir, éditer, vérifier, enregistrer |
| `push_send` | 🚫 | publication |
| `members_get`, `bookings_*`, `stats_get` | — | hors génération |

## 2. Opérations composées de GoodBarber (ce qui s'approche le plus de « macros »)

| Opération | Effet en un appel | État |
|---|---|---|
| `myapp_change` intent `look` | **Look complet sur un brouillon** : `{theme, menu_type, name}` (thème, type de menu et nom d'un coup) | 📋 prioritaire à tester |
| `myapp_change` intent `copy_design` / `app_style` | un bloc ou une page reprend le design d'un autre, ou le style commun de l'app | 📋 |
| `myapp_get_app` `include: templates` | liste des gabarits disponibles (base des choix de mise en page) | lecture |
| `colors.create_palette` + `palette.apply` | 22 couleurs créées et appliquées partout | ✅ |
| `fonts.apply_palette` | toutes les polices de l'app, réglages compris | ✅ |
| `<rubrique>.copy_design_from` | une rubrique copie tout le design d'une autre | 📋 |
| `content.copy_section`, `home.copy_widget`, `myapp_add page_copy/block_copy` | duplication d'une rubrique ou d'un bloc avec son design | 📋 |
| `navigation.change_mode` | toute la navigation bascule (le menu est recalculé) | ✅ |
| `content.add_section` | rubrique + catégorie + élément de menu + **bloc d'accueil automatique** | ✅ |

## 3. Nos macro-outils, alignés sur le blueprint final

Chaque macro :
- reçoit une partie du blueprint (et du `content_package` / `asset_inventory`) ;
- produit des opérations du plan de synchronisation ;
- relit l'état avant et après ;
- ne supprime ni ne publie rien.

| # | Macro | Champs du blueprint | Fonctions GoodBarber | État |
|---|---|---|---|---|
| M1 | `gb_snapshot` | — | `list_sections`, valeurs Builder, `myapp_get_app`, `content_get` | ✅ |
| M2 | `gb_identity` | `app_identity.name`, `logo_asset_ref`, `short_description` | `preview_icon.update_name`, `general.update_design` (`title.text`, `title.strategy=logo`, `logo.image`), `home.content_settings` (description, SEO) | ✅ nom et titre · 📋 logo (multipart), description |
| M3 | `gb_theme` | `theme.colors` (toutes les clés), `theme.fonts`, `theme.corner_style` | `colors.create_palette` (header, `main.color_1..4`, fond, menu, boutons), `fonts.apply_palette`, `design_buttons.update_design` + `design_thumbnails.update_design` (forme selon `corner_style`), `design_spacing` | ✅ palette (3 couleurs) et polices · 📋 les 19 autres couleurs, formes, espacements |
| M4 | `gb_navigation` | `navigation.pattern`, `items[].label/order/icon_keyword` | `navigation.change_mode`, `navigation.reorder_items` / `content.move_section` (ordre), `content.set_section_icon` (icône trouvée par `myapp_get_app include:icons query:<icon_keyword>`), `navigation_<mode>.element_main.update_design` (libellé court) | ✅ mode · 🧪 icône, ordre · 📋 libellés, recherche d'icône |
| M5 | `gb_section` | `sections[].section_type/title/layout_hint/data_source` | `content.add_section` (+ `link.target` pour les liens), `<rubrique>.list.change_template` (selon `layout_hint` : list→Classic/Condensed, cards→VisualCard, grid→GridVisualCard, carousel→Immersive), `<rubrique>.page.change_template`, `content_settings` (description, SEO) | ✅ création, liens · 📋 gabarits, SEO |
| M6 | `gb_categories` | `content_package.categories`, `items[].category_ref` | `myapp_add kind=category` ou `article.content_settings.add_category`, puis `category_ids` des contenus | 🧪 |
| M7 | `gb_contents` | `content_refs` → `items[]` (titre, résumé, corps, `event`, `place`, `contact_points`, `asset_refs`) | `content_add` article, event, map, photo, page ; blocs texte et photo, miniature | ✅ |
| M8 | `gb_media` | `asset_refs`, `asset_inventory` (`reuse_status`) | URL publiques pour `content_add` ; multipart Builder pour le logo, le fond du header et l'image de fond de l'app | ✅ contenus · 📋 multipart |
| M9 | `gb_home` | `home.highlight_section_refs`, `hero_asset_ref`, `headline`, `subheadline` | `home.reorder_widgets` (blocs des rubriques mises en avant en premier), `widget_<type>.change_template` (gabarit visuel), `widget_*.update_design` (titre du bloc = titre de la rubrique), `home.add_widget` (`about` pour le texte d'accroche, `social`), `home.publish_widget` (masquer sans supprimer) | 🧪 ajout de bloc · 📋 le reste |
| M10 | `gb_cta` | `home.primary_cta` (`label`, `target` sec_* ou URL) | `design_floating_button.update_design` + `update_link` (bouton flottant), ou `general.header_action.add/update` (action du header) | 📋 |
| M11 | `gb_contact_links` | `contact_points` (téléphone, mail, site, réseaux) | rubriques `GBModuleTypeClickto` (`GBLinkTypeActionCallUs`/`Mail`/`URL`), bloc d'accueil `social` | 🧪 liens · 📋 réseaux |
| M12 | `gb_onboarding` | `strategy` (promesse, public) | `walkthrough.change_template`, `add_step`, `update_step` (titre, texte, image) | 📋 |
| M13 | `gb_look` | thème et type de menu d'un coup | `myapp_change` intent `look` sur le brouillon | 📋 |
| M14 | `gb_preview` | — | `myapp_get_preview` | ✅ |
| M15 | `gb_update_contents` | contenus déjà présents (re-synchronisation) | `content_change` au lieu d'une nouvelle création | 📋 |

## 4. Ordre d'exécution d'un plan complet

1. M1 snapshot
2. M2 identité
3. M3 thème et M13 look
4. M5 rubriques, puis M6 catégories
5. M7 contenus et M8 médias
6. M4 navigation : ordre et icônes
7. M9 accueil, M10 appel à l'action, M11 liens
8. M12 onboarding
9. M14 aperçu

Les rubriques passent avant la navigation et l'accueil, parce que leurs blocs d'accueil et leurs éléments de menu ne sont créés qu'avec elles.

## 5. Pour passer chaque 📋 en ✅

Pour chaque capacité :
1. Un test réel dans `backend/scripts/gb_live_tests.py` sur l'app de test.
2. La preuve enregistrée dans `data/goodbarber/tests/live_*.json`.
3. `gb_spike.py capabilities`, qui publie le registre vN+1.
4. Une règle dans le `SyncPlanner` et la relecture correspondante dans le `SyncExecutor`.
5. Un test unitaire sur le faux GoodBarber.

Priorités, par gain visible sur le design :
1. M3 : formes et 19 couleurs ;
2. M5 : gabarits de liste et de page ;
3. M9 : blocs d'accueil ;
4. M4 : icônes et ordre ;
5. M10 : appel à l'action ;
6. M8 : logo en multipart ;
7. M13 : look.

## 6. Macros MCP, effets et animations (vérifié en direct le 2026-12-10)

**Macros MCP.** Le serveur `mcp.goodbarber.dev` déclare seulement `tools` et `resources` dans ses capacités :
- `prompts/list` répond « Method not found » ;
- `resources/templates/list` répond « Method not found » ;
- `resources/list` renvoie une seule ressource : `ui://myapp/preview`, l'aperçu interactif du brouillon.

Aucun schéma des 22 outils ne contient le mot « macro ». Il n'existe donc ni prompt, ni macro, ni recette côté MCP.

**Effets, animations et images dans l'API Builder** : 78 réglages. Recherche refaite avec `effect|animat|transition|fade|parallax|autoplay|slideshow|zoom|scroll|blur|opacity|pin|fullscreen|carousel|hover`.

| Effet | Réglage | Où |
|---|---|---|
| Transition d'ouverture des pages | `list_opening_effect` (horizontal / cover) | `design_haptics.update_design` |
| Apparition animée + retour haptique | `appearance_effect.enabled`, `haptic_feedback.enabled` | `design_haptics.update_design` |
| Effet sur les images (fondu opacité / dégradé) | `image_effect.type` (opacity / gradient), `.opacity`, `.gradient_color`, `.gradient_direction` | rubriques article, vidéo, about, dossiers ; blocs d'accueil |
| Image à la une avec voile | `featured_image_effect.*` | `article.*` |
| Diaporama | `slideshow.image_effect`, `slideshow.pager_color`, `slideshow.text_alignment` | articles, vidéos, blocs d'accueil |
| Défilement automatique d'un carrousel | `auto_scroll.enabled`, `auto_scroll.duration` (1–10 s) | `widget_article`, `widget_navigation`, `article` |
| Bloc d'accueil plein écran | `fullscreen.enabled` | blocs d'accueil (article, carte, photo, événement…) |
| Survol / zoom des miniatures | `pictures.hover_effect` (zoom / dezoom / opacity) | `design_thumbnails.update_design` |
| Header au défilement | `header.scroll_effect` (hide / resizing) | header de l'app et de chaque rubrique |
| Barre d'onglets : flou, fondu, masquage au défilement | `bar.blur_intensity`, `bar_effect.type` (gradient_fade / blur_progressive), `bar_effect.fade_*`, `bar.on_scroll` | `navigation_tabbar_*` |
| Fond du menu (flou / opacité) | `background.effect` | menus grid, mosaic, slate, floating tab bar |
| Animation des écrans d'accueil | `media.animation`, `media.animation_speed`, `media.animation_loop` | `walkthrough.update_step` |
| Ombres | `shadow.enabled/type/blur/opacity/offset_*` | cartes et cellules de la plupart des rubriques |
| Dégradés | `*.set_gradient` | header, fond, boutons, barres, blocs |
| Carte | `maps.list.update_design` (`pin.style` parmi 5 formes, `pin.color`, `pin.custom_icon`) ; `maps.list_2.*` (gabarits classic / enriched / split / visual, `map_view.places_slider`, liste avant ou après la carte) ; `maps.page.*` (fiche lieu classic / grenadine, bouton itinéraire) ; `widget_map.widget.map_view` (bloc carte sur l'accueil) ; catégories de carte (cercles, menu déroulant, filtres, étiquettes, tags) | `maps.*`, `widget_map.*` |
| Galerie | `photo.list.change_template` (classic, edge, visual, pinterest, square, visual_card) ; `widget_photo.widget.*` (banner, highlight grid, grille bord à bord) | `photo.*`, `widget_photo.*` |

Côté MCP, `myapp_change` couvre les mêmes réglages en brouillon. Les intentions utiles sont `style`, `images` et `layout`, et les rôles `image_effects`, `effects`, `shadow_blur`, `fullscreen` et `image_shape`. Les adresses exactes se lisent avec `myapp_get_app` (`target` + `intent`).

**Ce que le pipeline couvre (ADR-077)** : bloc `design` du blueprint → réglages testés en réel.

| Champ du blueprint | Réglage GoodBarber | Où dans le code |
|---|---|---|
| `design.page_transition` / `appear_animation` / `haptic_feedback` | `design_haptics.update_design` | `SyncPlanner._design` |
| `design.density` | `design_spacing.update_design` (density) | idem |
| `design.thumbnail_shape` / `image_hover` | `design_thumbnails.update_design` | idem |
| `design.button_shape` | `design_buttons.update_design` | idem |
| `design.header_size` / `header_on_scroll` / `title_alignment` | `general.update_design` | idem |
| `sections[].detail_style = visual` | `article.page` / `maps.page` / `agenda.page.change_template`, `about.list.change_template` | `VISUAL_DETAIL` |
| `design.map_pin_style` (+ couleur primaire) | `maps.list.update_design` | `MAP_PINS` |
| `design.home_hero` (carrousel, défilement, plein écran, effet) | `widget_article.widget.change_template` + `…immersive_story_slide_condensed.update_design` sur le bloc d'accueil | `HERO_*`, `SyncExecutor._home_block` |

Testés en réel, mais pas encore choisis par l'IA : gabarits de liste (`article.list`, `maps.list_2`, `photo.list`, `agenda.list`). Pas encore testés : flou et fondu de la barre d'onglets, fond du menu, animations des écrans d'accueil (walkthrough), ombres, dégradés, effets d'image des rubriques.
