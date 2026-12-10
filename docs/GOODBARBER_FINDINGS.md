# Constats GoodBarber (spike P01)

> Seule source sur les capacités GoodBarber (CLAUDE.md). Établi le 2026-12-10 à partir de la documentation officielle et d'**appels réels** sur l'app de test. Preuves brutes : `data/goodbarber/` (non versionné) ; catalogue versionné : `docs/goodbarber_catalog_snapshot.json` ; registre : `data/goodbarber/capabilities_v1.json` (valide contre `goodbarber-capabilities.schema.json`).
>
> **État** : lectures vérifiées ✅ · écritures Builder API **en attente d'accord** (`gb_spike.py write-tests --allow-write`) · MCP contenu **en attente de décision** (OAuth, voir §3).

## 1. Trois accès, trois rôles

| Accès | Sert à | Auth | Vérifié |
|---|---|---|---|
| **Builder API** (`myappapi`) | **Structure et design** : rubriques, palette de couleurs, polices, header, nom de l'app, widgets d'accueil, navigation | `Authorization: Bearer <clé>` (module **myapp**, « Read and write ») | ✅ 17 lectures réelles OK |
| **Serveur MCP** (`mcp.goodbarber.dev/v2/<app_id>/mcp`) | **Contenus** : articles, lieux (cartes)… (`content_add`, `content_get`, `content_change`) ; boutique, membres, push, stats | **OAuth 2.1** (code + PKCE + refresh), la clé brute est refusée (401) | 🟡 découverte OAuth seulement |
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

## 3. MCP — ce qui est établi et ce qui manque

- Endpoint par app : `https://mcp.goodbarber.dev/v2/<app_id>/mcp` (Streamable HTTP). `initialize` sans jeton **ou avec la clé brute** → `401`, `WWW-Authenticate: Bearer … scope="myapp:read myapp:write"`.
- Métadonnées OAuth (lues) : `authorization_endpoint` `/authorize`, `token_endpoint` `/token`, **`registration_endpoint` `/register`** (enregistrement dynamique), `grant_types` `authorization_code` + **`refresh_token`**, PKCE `S256`, client public (`none`).
- Donc : **une** autorisation humaine dans le navigateur (coller la clé sur la page GoodBarber), puis le backend renouvelle seul le jeton. Pas de mode serveur-à-serveur documenté.
- Outils cités par la doc (non encore listés par nous) : `content_get`, `content_add` (`type: article | map`, `status: published | draft | stock`, blocs texte/photo/citation/embed ; lieux : `latitude`/`longitude` obligatoires, pas de géocodage), `content_change`, `myapp_get_app`. Événements, photos, vidéos : **non confirmés**. Le MCP « ne touche pas au design ».
- **À faire après décision** : implémenter le client OAuth + MCP, lister `tools/list` (preuve brute), compléter le registre (`source: "mcp"`).

## 4. Prévisualisation

Non trouvée dans la doc lue (ni URL, ni iframe, ni QR). La Builder API mentionne un « preview token » (codes d'erreur `preview_token_invalid`, `unknown_target`) sans endpoint documenté dans les pages lues. **Inconnu** : à chercher dans l'OpenAPI complète ou à demander aux organisateurs. En attendant : aperçu du Studio + captures du back office.

## 5. Actions manuelles (durées estimées)

| Action | Pourquoi | Durée |
|---|---|---|
| Créer l'app de départ dans le back office | ADR-010 ; l'API ne crée pas d'app Classic | 10 min |
| Créer une clé API module myapp « Read and write » | montrée une seule fois | 2 min |
| Autoriser le MCP une fois (OAuth) | le MCP refuse la clé brute | 2 min |
| Publier l'app / relancer les builds | jamais automatique (CLAUDE.md) | 5 min |

## 6. Pièges

- Ne jamais suivre de redirection ; ne jamais réutiliser une `Idempotency-Key` pour une autre requête (`idempotency_key_reused`).
- Après un 5xx / timeout sur un POST : l'écriture a peut-être eu lieu → renvoyer avec la **même** clé ou lire le journal.
- Ajouter une rubrique peut **installer une extension gratuite** et demander une republication (`offsite.rebuild_platforms`).
- `content.add_section` ne crée pas de rubrique `GBModuleTypeHome` (absente de l'enum) : l'accueil vient du template.
- Une fonction dépend du **template courant** de la rubrique (`wrong_template`) : toujours relire `GET /sections/{id}` avant d'écrire.

## 7. Recommandations pour l'architecte (P08)

Privilégier les rubriques `direct` du registre : Article (actualités, services, FAQ…), Agenda, Photo, Video, Maps, About, Contact, Form, Clickto. Couleurs et polices du `mobile_theme` → `colors.create_palette` (+ `apply`) et `fonts.apply_palette`. Nom → `preview_icon.update_name`.
