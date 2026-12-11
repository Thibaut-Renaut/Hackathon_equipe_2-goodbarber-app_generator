# P10C — Colonne App : aperçu mobile du blueprint (BlueprintPhone) et prévisualisation GoodBarber

Troisième tranche de la mission P10 (missions/P10_STUDIO_FRONTEND.md). Elle remplit la colonne « App » du Studio : un aperçu mobile fidèle au blueprint (l'app telle qu'elle a été conçue), puis la bascule vers la prévisualisation GoodBarber réelle une fois la synchronisation faite (ADR-022).

Prérequis : P10A et P10B, sur les branches `p10-studio` et `p10b-live-run`.

Branche : `p10c-app-preview`, créée depuis `p10b-live-run`. Pas de pull request, rien dans `main` : commit et push de cette branche uniquement.

## Lire d'abord

- `CLAUDE.md`, `docs/ARCHITECTURE.md` (§9), `docs/DECISIONS.md` (jusqu'à ADR-043), `docs/DEMO_AND_JURY.md` §3
- `missions/P10_STUDIO_FRONTEND.md`, `missions/P09_ARCHITECT_GOODBARBER_SYNC.md` (blueprint, sync plan, capture de prévisualisation)
- Schémas : `app-blueprint`, `content-package`, `asset-inventory`, `brand-design`, `goodbarber-sync-plan`, `common` (notamment `SectionType`, `ContentOrigin`, `ReuseStatus`) ; fixtures correspondantes
- Le code de P10A et P10B (réutiliser composants, couche de données, `OriginBadge`, `EvidenceLink`, `Drawer`)

## Périmètre

Uniquement `frontend/` (plus des lignes dans `docs/DECISIONS.md` si une décision structurante est prise).

```
frontend/src/features/blueprint/        # résolution blueprint + content-package + asset-inventory, fonctions pures
frontend/src/components/phone/
  BlueprintPhone.tsx                    # cadre mobile + navigation + écrans
  PhoneFrame.tsx
  PhoneThemeScope.tsx                   # applique le thème du blueprint dans le cadre uniquement
  navigation/                           # un composant par navigation.pattern
  home/HomeScreen.tsx
  sections/                             # rendus de rubriques (voir §3)
  SectionRationale.tsx                  # « Pourquoi cette rubrique ? »
frontend/src/components/studio/
  AppColumn.tsx                         # bascule BlueprintPhone / GoodBarberPreview
  GoodBarberPreview.tsx
```

## 0. Préalables (issus du rapport de P10B)

- **Découpage du bundle** : charger chaque page avec `React.lazy` + `Suspense` (squelette pendant le chargement). L'avertissement Vite « > 500 kB » doit disparaître. Le BlueprintPhone sera lui aussi chargé à la demande.
- **Tablette** : sous 1024 px, la frise et la carte temps et coût passent en version compacte (une ligne : étape en cours, durée, coût), dépliable. Les colonnes doivent commencer au-dessus de la ligne de flottaison sur 820×1180.

## 1. Résolution des données (`features/blueprint/`)

Fonctions pures, testées, qui assemblent ce que le téléphone affiche :
- le blueprint (`app-blueprint`) donne l'identité, le thème, la navigation, l'accueil et les rubriques ;
- chaque `content_refs` (`cnt_*`) est résolu dans `content-package` ; chaque `asset_refs` / `hero_asset_ref` / `logo_asset_ref` / `icon_asset_ref` (`asset_*`) dans `asset-inventory` ;
- une référence introuvable n'est jamais inventée : la rubrique affiche un emplacement vide explicite (« contenu manquant : cnt_… ») et l'écart est remonté dans une liste de problèmes affichée sous le téléphone ;
- un asset dont le `reuse_status` ne permet pas la publication (`unknown`, `restricted`, `not_reusable`) s'affiche en emplacement neutre avec la mention « image non réutilisable sans validation », jamais en clair ;
- l'origine de chaque contenu (`ContentOrigin` : existing / adapted / generated_proposal) est conservée pour l'affichage.

## 2. Cadre et thème

- `PhoneFrame` : cadre de téléphone sobre (proportions ~390×844), sans imitation d'une marque de téléphone. Taille adaptée à la colonne, lisible en 1920×1080.
- `PhoneThemeScope` : les couleurs (`theme.colors` : au minimum primary, background, text, plus les rôles supplémentaires présents), les polices (`theme.fonts.heading` / `body`) et `corner_style` sont injectés en variables CSS **limitées au cadre**. Rien ne doit déborder sur le Studio.
- Polices du thème : ce sont des noms (ex. une police Google Fonts). **S'arrêter et proposer une stratégie avant de coder** (voir « Conditions d'arrêt ») ; en attendant, utiliser une pile de secours générique et afficher le nom de la police prévue.
- Contrastes : calculer le contraste texte/fond et texte/primaire du thème (WCAG). Sous AA, un indicateur discret « contraste insuffisant » apparaît à côté du téléphone, avec les valeurs.

## 3. Navigation, accueil et rubriques

- Navigation selon `navigation.pattern` : `tab_bar`, `tab_bar_with_more` (au-delà de 4–5 entrées, un onglet « Plus »), `side_menu`, `grid_home`, `unknown` (repli sur `tab_bar`, signalé). Entrées triées par `order`. Icônes : table `icon_keyword` → icône Phosphor, avec une icône neutre par défaut. Navigation interactive (clic = changement d'écran), utilisable au clavier.
- Accueil (`home`) : image d'en-tête (`hero_asset_ref`), titre avec son `OriginBadge` (`headline_origin`), sous-titre, rubriques mises en avant (`highlight_section_refs`), bouton d'action (`primary_cta` vers une rubrique `sec_*` ou une URL, une URL ne quitte jamais le Studio : elle s'affiche comme lien).
- Rubriques : un **registre de rendus** qui associe chaque `section_type` à un rendu, en s'appuyant d'abord sur `layout_hint` :
  - rendus génériques par `layout_hint` : list, cards, grid, carousel, map (liste de lieux avec adresse, sans carte interactive ni dépendance), calendar (liste chronologique), detail_page, form (aperçu non fonctionnel des champs), webview (cadre avec l'URL, sans iframe externe) ;
  - quelques rendus spécifiques quand ils apportent de la clarté : `opening_hours`, `contact`, `menu` / `products` / `services` (prix si présents), `rooms_accommodation`, `faq`, `testimonials`, `social_links`, `open_data_discovery` (avec la mention de la source open data) ;
  - repli : rendu générique `detail_page` pour tout type non couvert, signalé dans la liste de problèmes ;
  - le registre doit être **exhaustif sur l'énumération `SectionType`** (contrôle à la compilation, comme `ORIGIN_META`).
- Chaque contenu affiché porte son `OriginBadge` en version compacte (activable / désactivable par un interrupteur « Afficher les origines » au-dessus du téléphone, activé par défaut).
- Les rubriques avec `contains_generated_content: true` portent une mention visible « contient du contenu généré à valider ».

## 4. « Pourquoi cette rubrique ? »

- Sur chaque écran de rubrique, un bouton ouvre `SectionRationale` dans le `Drawer` existant : `purpose`, `rationale`, `data_source` (type, URL, source open data), `fact_refs` (ouvrables comme preuves via `EvidenceLink`), `fallback_section_types`.
- En tête de la colonne App : l'archétype (`strategy.archetype`), le `pitch`, le statut du blueprint (`draft` / `in_review` / `approved` / `superseded`) et sa version ; le `decision_log` est accessible dans le `Drawer` (décision, justification, alternatives écartées, `decided_by`).

## 5. Bascule vers la prévisualisation GoodBarber

- `AppColumn` affiche deux onglets : « Aperçu conçu » (BlueprintPhone) et « App GoodBarber ».
- « App GoodBarber » est désactivé tant que le run n'a pas d'information de prévisualisation (événement `preview_updated` et/ou section de prévisualisation du `goodbarber-sync-plan`). Lire le schéma pour savoir quels champs existent (URL, capture, statut) ; ne rien supposer.
- Quand une URL existe : tentative d'affichage en iframe ; si l'URL ne peut pas être intégrée (ou en cas de doute), afficher la dernière capture et un lien « Ouvrir dans GoodBarber ». Le message d'aide explique pourquoi.
- Au moment de l'événement `preview_updated` dans le rejeu, la colonne propose de basculer (sans bascule automatique forcée pendant la lecture).

## Règles

- Aucun contenu inventé : tout texte, image ou libellé du téléphone vient du blueprint, du content-package ou de l'asset-inventory (ou d'une fixture, avec le bandeau).
- Aucune requête réseau vers un domaine extérieur sans validation (polices, images distantes, iframes) : voir les conditions d'arrêt.
- Le blueprint est indépendant de GoodBarber : aucun nom de composant GoodBarber dans l'aperçu conçu.
- États vides, chargement, erreur ; responsive (colonne en 1920×1080, onglet sur tablette).
- Accessibilité : navigation du téléphone au clavier, textes alternatifs des images issus de l'asset-inventory (`alt`) quand ils existent.

## Tests

- Résolution : références de contenu et d'asset résolues ; référence manquante signalée sans plantage ; asset non réutilisable masqué.
- Registre : chaque valeur de `SectionType` a un rendu (test qui lit l'énumération dans le schéma).
- BlueprintPhone sur la fixture `app-blueprint` : navigation (changement d'écran), thème appliqué dans le cadre et pas en dehors, badges d'origine, mention de contenu généré, `tab_bar_with_more` au-delà du seuil.
- Contraste : un thème à faible contraste déclenche l'indicateur.
- AppColumn : onglet GoodBarber désactivé avant `preview_updated`, actif après ; repli sur capture + lien si l'URL n'est pas intégrable.
- Bundle : chaque page est un chunk séparé.

## Commandes

```
cd frontend; npm run build
cd frontend; npm run lint
cd frontend; npm test
```

## Acceptation

- En mode « Exemples », le Studio rejoue le run et la colonne App montre l'app conçue : thème appliqué, navigation fonctionnelle, accueil, rubriques avec contenus et origines, justification de chaque rubrique ouvrable.
- À `preview_updated`, l'onglet « App GoodBarber » devient disponible et fonctionne (iframe ou capture + lien).
- Plus d'avertissement de taille de bundle ; sur tablette 820×1180, les colonnes commencent au-dessus de la ligne de flottaison.
- Build, lint et tests verts ; `tools/validate_kit.py` vert.

## Conditions d'arrêt

S'arrêter et proposer des options avant de coder si :
- **polices du thème** : il faut décider comment les charger (lien Google Fonts au moment de l'affichage, police de secours seulement, ou autre) ;
- **images des assets** : il faut décider d'où elles viennent (URL d'origine sur le site de l'organisation, fichier servi par le backend, ou emplacement neutre) — le schéma `asset-inventory` dira ce qui est disponible ;
- **iframe GoodBarber** : si l'intégration demande une exception de sécurité (en-têtes, sandbox) ;
- une dépendance non installée est nécessaire, ou un schéma ne permet pas d'afficher une information demandée (le signaler, ne pas modifier le schéma).

## Rapport de fin

Fichiers modifiés, choix effectués, tests et résultats, captures (Studio 1920×1080 avec l'aperçu conçu, navigation ouverte, justification d'une rubrique, onglet GoodBarber ; tablette 820×1180), routes d'API attendues (mise à jour de la liste), écarts trouvés dans les fixtures, limites, points à valider. Puis commit et push de `p10c-app-preview`.
