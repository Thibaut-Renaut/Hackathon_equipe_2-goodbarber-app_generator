# Constats GoodBarber (spike P01)

> Seule source sur les capacités GoodBarber (CLAUDE.md). Établi le 2026-12-10 à partir de la documentation officielle et d'**appels réels** sur l'app de test. Preuves brutes : `data/goodbarber/` (non versionné) ; catalogue versionné : `docs/goodbarber_catalog_snapshot.json` ; registre : `data/goodbarber/capabilities_v1.json` (valide contre `goodbarber-capabilities.schema.json`).
>
> **État** : Builder API lecture + écriture ✅ · MCP connecté (OAuth) ✅, lecture + écriture de contenu en brouillon ✅ · aperçu ✅ (lien 1 h, capture Playwright). Registre : 26 capacités, 5 testées en réel et autorisées en sync.

## 1. Trois accès, trois rôles

| Accès | Sert à | Auth | Vérifié |
|---|---|---|---|
| **Builder API** (`myappapi`) | **Structure et design** : rubriques, palette de couleurs, polices, header, nom de l'app, widgets d'accueil, navigation | `Authorization: Bearer <clé>` (module **myapp**, « Read and write ») | ✅ 17 lectures + 2 écritures relues |
| **Serveur MCP** (`mcp.goodbarber.dev/v2/<app_id>/mcp`) | **Contenus** (articles, événements, lieux, photos, vidéos), **aperçu**, et aussi pages/design en brouillon (`myapp_*`) | **OAuth 2.1** (code + PKCE + refresh), la clé brute est refusée (401) | ✅ 22 outils listés, 5 lectures + 2 écritures relues |
| Public API (`publicapi/v1`) | Utilisateurs, push, statistiques, abonnements | jeton propre | 📄 doc lue : **ne crée aucun contenu** |

Conséquence : la **charte et la structure** de l'app générée passent par la Builder API (sans humain) ; le **remplissage des contenus** passe par le MCP (une autorisation humaine unique) ou, à défaut, par des sources de rubriques (flux RSS) ou à la main.

## 2. Builder API — ce qui est prouvé

- Base : `https://classic.goodbarber.dev/myappapi/v1/apps/{app_id}` (`GOODBARBER_APP_ID`, numérique). L'API **ne redirige jamais** ; on ne suit pas les redirections (sinon l'en-tête d'auth part ailleurs).
- Modèle unique : **lire l'état** (`GET /sections/{id}`, `GET /app`, `GET /navigation/{mode}/items/{id}`) → **appeler une fonction** `POST <cible>/functions/{function_id}` avec `{"options": {…}}`.
- Catalogue : `GET /functions` = **1 355 fonctions** (1 353 activées sur l'app) ; la spec OpenAPI (20 Mo, `config/providers.json → builder_openapi_url`) donne un **JSON Schema par fonction** (`<Fonction>Options`, 1 283 trouvés) → copié tel quel dans `input_schema` du registre.
- Écritures : chaque POST est une **étape du journal** (`journal_id`), annulable par `POST /journal/{id}/undo` (sauf suppression définitive). `Idempotency-Key` sur chaque POST : renvoi avec la même clé = pas de double écriture (le client l'impose et la garde pour les retries).
- Erreurs : `{"status":"error","error":{"code","message","details"}}` ; 422 détaille les valeurs autorisées (`details.allowed`), 429 donne `Retry-After` ; **60 écritures/min/app**.
- État lu sur l'app de test : nom `testhackaton` ; 10 rubriques du template (Home, Videos, Podcasts, Blog, Calendar, About us, Contact us, Favorites, Settings, Search), toutes publiées ; palette sombre (`#1D1D1F` header) ; police Work Sans ; navigation `GBRootControllerTypeSwipe`. Le journal montre 5 réglages faits depuis le back office (`source: panel`) le 2026-12-09.

Fonctions retenues pour le blueprint (toutes présentes au catalogue réel) :

| Besoin | Fonction | Notes |
|---|---|---|
| Créer une rubrique | `content.add_section` | `type` ∈ 32 `GBModuleType*` ; `title` ; `published` ; `folder`, `position` ; sources (`rss`, `wordpress`, YouTube…) |
| Publier / masquer une rubrique | `content.set_section_status` | classé **publish** → jamais en sync auto |
| Icône, ordre | `content.set_section_icon`, `content.move_section` | |
| Couleurs | `colors.create_palette`, `colors.apply_palette` | header, `main.color_1..4`, `basic`, fond, menu, boutons |
| Polices | `fonts.apply_palette` | format `"Work Sans:700"` |
| Header / logo | `general.update_design` | logo ou titre, tailles, couleurs |
| Nom de l'app | `preview_icon.update_name` | |
| Accueil | `home.add_widget`, `home.reorder_widgets` | widget alimenté par une rubrique |
| Contenu de démo | `content.delete_demo_content` | suppression → interdit en sync auto |

## 3. MCP — ce qui est prouvé

- Endpoint par app : `https://mcp.goodbarber.dev/v2/<app_id>/mcp` (Streamable HTTP, serveur `Public_MCP` 2.0.0, protocole `2025-06-18`). La clé brute est refusée (401).
- OAuth (métadonnées `/v2/<app_id>/.well-known/oauth-authorization-server`) : `/register` (enregistrement dynamique), `/authorize` (PKCE S256), `/token` (code + **refresh_token**), `/revoke` ; client public. La page d'autorisation (back office de l'app) propose « Se connecter avec mon compte » ou « Utiliser un jeton d'API » (clé **My App**). **Une seule fois par machine** : `gb_spike.py mcp-login` (procédure pas à pas : README § « Connecter GoodBarber ») ; jetons dans `data/secrets/goodbarber_oauth.json` (ignoré par git), renouvelés automatiquement.
- Catalogue réel (`tools/list`, 22 outils, copie : `docs/goodbarber_mcp_catalog_snapshot.json`) : `content_get`, `content_add`, `content_change`, `content_remove`, `myapp_get_app`, `myapp_get_preview`, `myapp_change`, `myapp_add`, `myapp_remove`, `myapp_undo`, `push_send`, `members_get`, `bookings_get/add/remove`, `stats_get`, `studio_*` (6 outils d'édition de pages en code).
- `content_add` crée un **article, un événement, un lieu, une vidéo** ou ajoute 1 à 10 photos à une galerie (pas de son). Création : `title` + `category_ids` obligatoires (lus par `content_get type=section`) ; événement : `starts_at`/`ends_at` ; lieu : `address`, `latitude`, `longitude` (pas de géocodage) ; vidéo : `player_embed`. Blocs : `{"kind": "text" | "photo" | "quote" | "embed", …}` (≤ 10 par appel).
- ⚠️ **Un contenu `published` est visible tout de suite dans l'app en ligne**, sans « Publier » du back office. Nos écritures de contenu partent donc en **`status: draft`** ; seul l'humain publie. **Exception P04 (ADR-044)** : sur l'app de test, après approbation, les articles sont publiés. Les changements de design (`myapp_change`, Builder API) restent en brouillon jusqu'à la publication.
- Prouvé le 2026-12-10 : article `98948902` et événement `98948903` créés **en brouillon** et relus (`status: draft`). Un premier essai avec `blocks[].type` a été refusé proprement (`unknown_argument`, rien écrit) : le champ est `kind` → valider les arguments contre l'`input_schema` réel avant tout appel.
- Pas de clé d'idempotence côté MCP : le client ne renvoie jamais une écriture ; après un timeout, relire avant de réécrire.
- `content_get type=section` ne liste pas une rubrique masquée, même avec `any_source` (vérifié en P04, § 3 bis).

## 3 bis. Constats P04 (tests réels sur testhackaton, 2026-12-10)

Preuves : `data/goodbarber/tests/p04_*.json`, `write_p04_*.json`, `mcp_p04_content_add_published.json`.

- **Rubrique masquée** (`content.add_section` avec `published: false`) : invisible pour `content_get` MCP, même avec `any_source` ⇒ aucune catégorie ⇒ `content_add` impossible. **Rubrique visible** (`published: true`) : listée avec une « Catégorie principale » ; `content_add` y fonctionne.
- **Un article en brouillon n'apparaît pas dans l'aperçu** ; publié, il apparaît. D'où ADR-044 (app de test uniquement).
- La forme de la réponse de `content_add` varie (`item`, ou `items`/`id`) : vérifier en relisant la catégorie, pas en lisant la réponse. Lors du premier essai, l'article avait été créé alors que l'id n'était pas lisible : ne jamais réessayer sans relire.
- `colors.create_palette` avec `palette.apply: true` applique la palette (header vert #1F5E4B visible dans l'aperçu).
- `preview_icon.update_name` (`app.name`) ne change que le nom **sous l'icône** ; le titre du header se règle par `general.update_design` (`title.text`, 30 caractères au plus) : vérifié dans l'aperçu.
- Registre v2 (`data/goodbarber/capabilities_v2.json`) : 7 capacités autorisées en sync (`cap_content_add_section`, `cap_colors_create_palette`, `cap_general_update_design`, `cap_preview_icon_update_name`, `cap_mcp_content_get`, `cap_mcp_content_add`, `cap_mcp_myapp_get_preview`).
- ⚠️ testhackaton est publié sur le web (testhackaton.goodbarber.app) : rubriques et articles visibles y sont **publics**. Éléments de test laissés : rubriques 79736357 et 79736584 (masquées), 79736585 (visible) avec l'article 98949598 ; nom et titre « Test P04 … » (remplacés au premier run réel).

## 4. Prévisualisation — prouvée

`myapp_get_preview` (`device: phone | tablet`, `page` optionnel) renvoie un lien `https://mcp.goodbarber.dev/v2/mcp/preview/#t=<jeton>` **valable 1 h**, qui affiche le **brouillon** de l'app (titre « Draft preview »). Capture Playwright OK (`data/goodbarber/tests/preview_phone.png`). La page envoie `X-Frame-Options: DENY` et `frame-ancestors 'none'` : **pas d'iframe dans le Studio** → ouvrir dans un onglet + afficher la capture. Le lien contient un jeton : ne pas le journaliser.

## 5. Actions manuelles (durées estimées)

| Action | Pourquoi | Durée |
|---|---|---|
| Créer l'app de départ dans le back office | ADR-010 ; l'API ne crée pas d'app Classic | 10 min |
| Créer une clé API module myapp « Read and write » | montrée une seule fois | 2 min |
| Autoriser le MCP une fois (OAuth) : `gb_spike.py mcp-login` | le MCP refuse la clé brute | 2 min |
| Publier l'app / relancer les builds, publier les contenus en brouillon | jamais automatique (CLAUDE.md) | 5 min |
| Supprimer les éléments de test du spike : rubrique 79736357, palette « [spike] palette », article 98948902, événement 98948903 | aucune suppression automatique | 3 min |

## 6. Pièges

- Ne jamais suivre de redirection ; ne jamais réutiliser une `Idempotency-Key` pour une autre requête (`idempotency_key_reused`).
- Après un 5xx / timeout sur un POST : l'écriture a peut-être eu lieu → renvoyer avec la **même** clé ou lire le journal.
- Ajouter une rubrique peut **installer une extension gratuite** et demander une republication (`offsite.rebuild_platforms`).
- `content.add_section` ne crée pas de rubrique `GBModuleTypeHome` (absente de l'enum) : l'accueil vient du template.
- Une fonction dépend du **template courant** de la rubrique (`wrong_template`) : toujours relire `GET /sections/{id}` avant d'écrire.

## 7. Recommandations pour l'architecte (P08)

Privilégier les rubriques `direct` du registre : Article (actualités, services, FAQ…), Agenda, Photo, Video, Maps, About, Contact, Form, Clickto. Couleurs et polices du `mobile_theme` → `colors.create_palette` (+ `apply`) et `fonts.apply_palette`. Nom → `preview_icon.update_name`.

## Registre v3 — tests réels du 2026-12-10 (ADR-075)

Script : `backend/scripts/gb_live_tests.py --allow-write` (app de test uniquement), traces `data/goodbarber/tests/live_*.json`. Remise à zéro de l'app de test : `backend/scripts/gb_reset.py` (ADR-074).

- Catégorie d'une rubrique neuve (articles, agenda, carte) visible dans `content_get` en 0,1 à 0,4 s. L'échec du premier test complet venait de la lecture : quand l'app a été modifiée ailleurs, le MCP fait précéder le JSON de « Next step: Changed outside this conversation… » ; `myapp_get_app` met le détail en JSON dans `structuredContent.text` (le reste n'est qu'un résumé).
- `content_add` : blocs photo par URL publique (image réhébergée sur `cmsphoto.ww-cdn.com`, `is_thumbnail` → miniature) ; événement (`starts_at`/`ends_at`) ; lieu (`latitude`/`longitude`/`address`) ; galerie : **pas de catégorie**, `type: photo` + `section_id` + `photos[]` ; page À propos : `type: page`, `content_id` = id de la rubrique, blocs ajoutés après le bloc texte vide du template.
- `content.add_section` `GBModuleTypeClickto` : `link.target` est un objet (`GBLinkTypeURL`+`url`, `GBLinkTypeActionCallUs`+`phone`, `GBLinkTypeActionMail`+`email`, `GBLinkTypeSection`+`section_id`) ; une URL seule est refusée (422).
- Page `GBModuleTypeContact` : aucun contenu éditable (réglages : nom, description, SEO) ; on la remplace par une page À propos remplie.
- `fonts.apply_palette` : `"Famille:poids"` (Google Fonts) relu tel quel, sauf le poids 400 relu sans suffixe.
- `navigation.change_mode` : appliqué et relu (`side_menu` → `tab_bar`) ; redemander le mode actuel est refusé (422), d'où la relecture avant écriture.
- `content.set_section_icon`, `content.move_section` : OK (non utilisés par les règles : pas de correspondance d'icône ni d'ordre fiable).
- `home.add_widget` : OK, mais une rubrique de contenu créée reçoit **déjà** son bloc d'accueil ; en ajouter un crée un doublon.
- `myapp_add` `kind: category` : catégorie supplémentaire créée dans une rubrique articles.
- Registre v3 : 12 capacités autorisées en sync (+ `fonts.apply_palette`, `navigation.change_mode`, `home.add_widget`, `content.set_section_icon`, `content.move_section`).


## Registre v4 — design testé en réel le 2026-12-10 (ADR-077)

`scripts/gb_design_tests.py --allow-write` sur l'app de test : 15/15 réglages écrits puis relus à l'identique (`live_design_20261210T200401.json`) ; le bloc d'accueil en carrousel immersif avec défilement 4 s, plein écran et effet dégradé l'est aussi (`live_design_20261210T200450w.json`).
- Un bloc d'accueil est une rubrique Builder : son id est celui du bloc `content` de `myapp_get_app` (`page` = id de la rubrique d'origine). `get_section` et `change_template` fonctionnent sur cet id.
- Après `change_template`, le réglage du bloc passe par la fonction du gabarit courant (`widget_article.widget.<gabarit>.update_design`).
- `auto_scroll.duration` est une chaîne de « 1 » à « 10 ».
- Le MCP n'expose ni macros ni prompts (`prompts/list` répond « Method not found ») ; sa seule ressource est `ui://myapp/preview`.
