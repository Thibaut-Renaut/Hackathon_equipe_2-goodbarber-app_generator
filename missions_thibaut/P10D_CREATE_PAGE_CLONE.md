# P10D — Parcours client : clone de la page « Create » de GoodBarber et génération en direct

Objectif : montrer au jury notre outil **comme s'il était intégré au site de GoodBarber**, compréhensible par un client non technique. On reproduit à l'identique la page https://www.goodbarber.com/create/templates/ (reproduction autorisée par l'équipe GoodBarber pour le hackathon), on y ajoute un bouton qui mène à une page jumelle contenant notre formulaire, puis on montre la génération de l'app en direct.

Le Studio existant (P10A–P10C) n'est pas supprimé : il devient la vue « coulisses », destinée au jury et à l'équipe (provenance, décisions, coût). Le client, lui, ne voit que le parcours décrit ici.

Prérequis : branches `p10-studio`, `p10b-live-run`, `p10c-app-preview`.

Branche : `p10d-create-page`, créée depuis `p10c-app-preview`. Pas de pull request, rien dans `main` : commit et push de cette branche uniquement, avec ce fichier de mission.

## Lire d'abord

- `CLAUDE.md`, `docs/DECISIONS.md` (jusqu'à ADR-044), `docs/DEMO_AND_JURY.md`
- `missions/P04_VERTICAL_SLICE.md` et `missions/P11_REVIEW_VALIDATION.md` (routes de lancement d'un run et de validation)
- Schémas : `project-intake`, `workflow-event`, `app-blueprint` ; `frontend/docs/EVENTS_CONTRACT.md`
- Le code de P10A–P10C, en particulier `useRunEvents`, le lecteur de scénario, `features/run/` et `BlueprintPhone`

## 0. Relevé de la page de référence (avant tout code)

Ouvrir https://www.goodbarber.com/create/templates/ avec le navigateur déjà utilisé pour les captures (Edge piloté par le Playwright du backend, sans rien installer) et relever, à 1440×900, 1920×1080, 1024×768 et 390×844 :
- structure et dimensions : conteneur centré, colonne gauche, colonne de droite avec le téléphone (position collante), grille des cartes (colonnes, gouttière), pied de page fixe avec le bouton ;
- styles calculés : police(s), tailles, graisses, couleurs, arrondis, bordures, ombres, espacements ;
- états : carte survolée (info-bulle de description), carte sélectionnée, bouton « Next » qui apparaît après sélection, téléphone qui affiche le modèle sélectionné ;
- contenu : pour chaque modèle d'app, le titre, l'icône, la description et les images de la carte ; libellés des filtres et des étapes.

Repères déjà mesurés (à confirmer) : police « Plus Jakarta Text » ; texte principal #1C2A39 ; accent corail #FE6C75 (mot « building », étape active, bordure de carte sélectionnée, bouton) ; étapes inactives #F5C389 ; cartes 235 px de large, fond #FFF2E3, arrondi 15 px, bordure 2 px (corail si sélectionnée) ; grille 3 colonnes, gouttière 12 px ; filtres en pilule (actif : fond #1C2A39, texte blanc ; inactif : fond blanc, bordure #BFD0D7) ; téléphone 331×672, arrondi 26 px ; bouton « Next » 300×60, pilule corail, ombre légère, dans un pied de page fixe avec dégradé blanc ; texte d'attente du téléphone 16 px, graisse 600, #6A707F.

Produire un court relevé (`frontend/docs/CREATE_PAGE_REFERENCE.md`) avec les mesures et les captures de référence, pour pouvoir comparer.

## 1. Ressources de la page

- Images des cartes, logo, icônes : les télécharger dans `frontend/public/gb-create/` (pas de chargement depuis le CDN de GoodBarber au moment de l'affichage : la démo doit marcher hors connexion). Ajouter un `README.md` dans ce dossier : « Ressources de GoodBarber, reproduites avec leur autorisation pour le hackathon. Ne pas réutiliser ni publier en dehors de ce projet. »
- Police : vérifier d'où vient « Plus Jakarta Text ». **Demander** avant d'ajouter une dépendance (par exemple Fontsource pour une police proche) ou de télécharger le fichier de police.
- Contenu des cartes (titres, descriptions, chemins d'images) dans un fichier de données typé (`features/create/templates.ts`), jamais en dur dans les composants.

## 2. Page 1 — clone de la page « Create » (`/`)

- Reproduction **identique** de la page de référence : en-tête avec logo et barre d'étapes (Start, Look, Navigation, Name, Account), titre, texte d'introduction, icônes des plateformes, filtres (All / Content / eCommerce, fonctionnels), grille des modèles, téléphone à droite avec le texte « Choose an app type to start », sélection d'une carte qui met à jour le téléphone et fait apparaître « Next ». Mêmes textes, en anglais comme la page de référence.
- Le parcours classique n'est pas reproduit au-delà de cette page : « Next » ouvre la vraie page de création GoodBarber (https://www.goodbarber.com/create/) dans le même onglet.
- **Seul ajout** : un bouton qui mène à notre parcours, placé sous le texte d'introduction (avant les icônes des plateformes), dans le style de la page (pilule, bordure corail, texte #1C2A39, flèche) : « Already online? Generate your app automatically → ». Il mène à `/generate`.
- Les styles de ces pages sont isolés du design system du Studio (portée CSS dédiée, par exemple une classe racine `gb-create`) : rien ne doit changer dans le Studio.

## 3. Page 2 — page jumelle avec le formulaire (`/generate`)

Même mise en page que la page 1, avec ces différences :
- **Barre d'étapes** : 5 étapes de génération, avec des mots simples pour un client : « Your info », « Research », « Design », « Building », « Ready ». Pendant la saisie, l'étape 1 est active.
- **Titre** dans le même style (un mot en corail) : « Tell us who you are, we'll **build** your app ». Introduction courte : « Give us a name, a link or a few references. We'll find what's online about you and create your app. »
- Lien discret « ← Back to templates » vers `/`.
- **À la place des filtres et de la grille : le formulaire**, aligné sur le schéma `project-intake` :
  - Name (nom de l'organisation ou de la personne) ;
  - Description (zone de texte, quelques phrases) ;
  - Website (URL) ;
  - Other references : liste d'URL (réseaux sociaux, annuaires, articles…) avec « + Add a reference » et suppression ;
  - au moins un des champs Name / Website / Other references est obligatoire ; URL vérifiées ; messages d'erreur clairs sous chaque champ ;
  - les autres champs de `project-intake` (autonomie, profil, mode…) ne sont pas montrés au client : valeurs par défaut documentées dans le code.
  - Champs et cartes du formulaire dans le style de la page (fond #FFF2E3, arrondi 15 px, police et couleurs relevées).
- **Téléphone à droite** : même maquette, texte d'attente « Send the form to start the generation ».
- **Pied de page fixe** : même bouton pilule corail que « Next », libellé « Generate my app → », actif seulement quand le formulaire est valide.

## 4. Génération en direct (même page, après envoi)

- Envoi : en mode API, lancement du run par la route prévue dans P04 (sinon route provisoire dans `endpoints.ts`, signalée) ; en mode Exemples, rejeu du scénario de P10B. En mode Exemples, une mention discrète « Demo data » reste visible (pas le grand bandeau du Studio).
- **Barre d'étapes** : elle avance au fil des événements (`useRunEvents`). Table de correspondance `node` → étape client dans un seul fichier, documentée.
- **Colonne gauche** : le formulaire est remplacé par une liste des 5 étapes, chacune avec une phrase simple et des chiffres issus des événements, par exemple : « We found your website and 4 other sources », « We picked your colors and fonts », « We organised your app into 6 sections ». Jamais de jargon (pas de « node », « artifact », « SSE », identifiants techniques). Aucune phrase avec un chiffre inventé : si une donnée manque, la phrase reste générale.
- **Téléphone** : dès que le blueprint est disponible, il affiche l'app conçue avec `BlueprintPhone` (P10C), dans la maquette de téléphone de la page GoodBarber. Les badges d'origine sont masqués par défaut pour le client.
- **Validation humaine** (`review_required`) : une carte simple « Your app is ready for review » avec un bouton « Looks good » qui valide (route de P11 en mode API ; en mode Exemples, le scénario continue). Si la route n'existe pas encore, le signaler et proposer une solution avant de coder.
- **Fin** (`run_completed`) : l'étape « Ready » est active ; message « Your app has been created in GoodBarber » ; bouton principal « Open my app in GoodBarber » (lien de prévisualisation s'il existe, sinon désactivé avec une explication) ; lien secondaire « See how it was built » vers le Studio de ce run.
- **Erreur** (`run_failed`) : message simple, bouton « Try again ».

## 5. Studio : correction pour l'écran de projection

Le Studio devient la vue « coulisses ». Corriger le défaut relevé en P10C : en 1920×1080, les colonnes doivent commencer dans la moitié haute de l'écran. Utiliser aussi sur grand écran la version compacte (une ligne, dépliable) de la frise et de la carte temps et coût.

## 6. Routes du frontend

- `/` : page 1 (clone) ; `/generate` : page 2 et génération ; `/studio` (et les pages existantes) : vue coulisses, accessible par le lien « See how it was built » et par l'adresse directe. Mettre à jour la navigation du Studio en conséquence ; les pages client n'affichent pas la navigation du Studio.

## Règles

- Fidélité : à chaque étape, comparer avec les captures de référence (même taille de fenêtre) ; les écarts restants sont listés dans le rapport.
- Lisibilité pour un client : aucun terme technique dans les pages 1 et 2.
- Accessibilité : formulaire utilisable au clavier, libellés associés aux champs, erreurs annoncées, contrastes AA (signaler si une couleur de la référence ne passe pas AA, sans la changer).
- Aucune requête vers un domaine extérieur au moment de l'affichage (hors le lien « Next » et « Open my app in GoodBarber », qui sont des navigations).

## Tests

- Page 1 : rendu, filtres, sélection d'une carte (téléphone mis à jour, « Next » visible), bouton vers `/generate`.
- Page 2 : validation du formulaire (aucun champ rempli, URL invalide, ajout et suppression de références), bouton désactivé puis actif.
- Génération en mode Exemples : la barre d'étapes avance, les phrases s'affichent avec les bons chiffres, le téléphone affiche l'app, la validation fonctionne, l'écran de fin apparaît ; le lien vers le Studio ouvre le bon run.
- Table de correspondance `node` → étape : chaque `node` du scénario est associé à une étape.
- Studio : en 1920×1080, les colonnes commencent dans la moitié haute.

## Commandes

```
cd frontend; npm run build
cd frontend; npm run lint
cd frontend; npm test
```

## Acceptation

- Captures côte à côte (référence / clone) à 1440×900 et 1920×1080 : la page 1 est visuellement identique, en dehors du bouton ajouté.
- Le parcours complet fonctionne en mode Exemples : page 1 → bouton → formulaire → génération en direct → validation → écran de fin → lien vers le Studio.
- Build, lint et tests verts ; `tools/validate_kit.py` vert.

## Conditions d'arrêt

S'arrêter et demander si : une dépendance est nécessaire (police notamment) ; la route de lancement d'un run ou de validation n'est pas définie ; un champ du formulaire ne correspond à rien dans `project-intake` ; la reproduction d'un élément de la page demanderait du code ou des ressources qu'on ne peut pas récupérer.

## Rapport de fin

Fichiers modifiés, choix effectués, tests et résultats, captures côte à côte et du parcours complet, écarts restants avec la référence, table node → étape, routes d'API attendues (liste à jour), limites, points à valider. Puis commit et push de `p10d-create-page`.
