# P10E — Refonte de l'expérience `/generate` : formulaire sans défilement et génération animée

Objectif : rendre la page de génération digne d'un produit grand public. Deux changements, **frontend uniquement** :
1. le formulaire tient sur un seul écran, sans défilement ;
2. la génération n'est plus une liste d'étapes avec une barre : c'est **une scène animée, épurée, dans l'esprit d'Apple**, qui évolue selon l'avancement du run.

Ne pas toucher : la page `/` (clone de la page Create de GoodBarber), le Studio (`/studio`), la logique du run (`useRunEvents`, scénario, `features/run/`, `clientSteps.ts` hors besoins d'affichage), les schémas, le backend.

Branche : `p10e-generate-experience`, créée depuis `p10d-create-page`. Pas de pull request, rien dans `main` : commit et push de cette branche uniquement, avec ce fichier de mission.

## Lire d'abord

- `CLAUDE.md`, `docs/DECISIONS.md`, `frontend/docs/CREATE_PAGE_REFERENCE.md` (charte de la page Create : Plus Jakarta Sans, #1C2A39, #FE6C75, #FFF2E3, #F5C389, arrondis, pilule)
- Le code de P10D : `pages/Generate.tsx`, `components/create/`, `features/create/` (dont `clientSteps.ts`, table node → étape client)
- `components/phone/` (BlueprintPhone, variante `bare`, `audience: 'client'`)

## 1. Formulaire sur un seul écran

Contrainte : **aucun défilement** à 1366×768, 1440×900 et 1920×1080 (fenêtre de navigateur, barre d'adresse comprise), avec le formulaire vide comme avec 5 références saisies et des messages d'erreur affichés.

- Garder l'en-tête de la page Create (logo), le style de la page (police, couleurs, pilules, cartes #FFF2E3 arrondies 15 px) et le téléphone d'attente à droite (« Send the form to start the generation »).
- Titre plus court, sur une ligne : par exemple « Tell us who you are ». Une phrase d'introduction maximum.
- Champs : Name et Website **côte à côte** ; Description en zone de texte de 3 lignes ; Other references en **champ à étiquettes** (on colle une URL, Entrée ou virgule l'ajoute comme pastille supprimable ; les pastilles passent à la ligne dans une hauteur bornée, puis « +N » au-delà).
- Le bouton « Generate my app → » (même pilule corail que « Next ») est placé sous le formulaire, dans le flux, pas dans un pied de page fixe.
- Règles de validation inchangées (au moins un nom ou une URL ; URL vérifiées) ; messages d'erreur courts, sous le champ, sans faire grandir la page au-delà de l'écran.
- Accessibilité : libellés associés, navigation au clavier, erreurs annoncées.

## 2. Génération : une scène animée

Au clic sur « Generate my app », le formulaire disparaît (fondu + léger déplacement) et laisse place à une scène plein écran, sous l'en-tête. Plus de liste d'étapes, plus de barre de progression.

### Principes de design
- Très peu d'éléments à l'écran à la fois. Beaucoup d'espace. Une seule phrase principale.
- Typographie : Plus Jakarta Sans, grande taille pour la phrase principale (≈ 40–56 px selon la largeur), graisse 700 ; une ligne secondaire plus petite et plus claire.
- Mouvements doux et lents (ressorts amortis ou courbes ease-out, 400–900 ms), jamais d'effets tape-à-l'œil. Les transitions s'enchaînent, rien ne « saute ».
- Couleurs de la page Create : fond clair, corail #FE6C75 en accent, bleu nuit #1C2A39 pour le texte, pêche #FFF2E3 et ambre #F5C389 en touches.

### Fond : Aurora Hero (Vengeance UI, licence MIT)
- Source : https://www.vengenceui.com/components/aurora-hero (registre : `https://raw.githubusercontent.com/Ashutoshx7/VengeanceUI/main/public/r/aurora-hero.json`). Composant de ~170 lignes, sans dépendance : dégradés CSS animés + filtre SVG `#fluted` appliqué en `backdrop-filter`.
- L'intégrer comme composant local (`components/create/AuroraBackground.tsx`), avec en en-tête la provenance et la licence MIT. Le helper `cn` qu'il importe peut être remplacé par une simple concaténation (pas de dépendance `clsx`).
- Adaptations obligatoires :
  - **couleurs** : remplacer la palette arc-en-ciel codée en dur par la palette GoodBarber (corail, pêche, ambre, et un peu de bleu nuit très dilué), passée par variables CSS ; version claire uniquement ;
  - **intensité** : l'effet reste un fond discret (opacité réduite, flou) ; le texte et le téléphone doivent rester parfaitement lisibles (contraste AA du texte vérifié sur le fond) ;
  - **le fond réagit à l'étape** : par exemple teinte et vitesse légèrement différentes selon l'étape (Research plus froid et lent, Building plus chaud), transition douce entre les états ;
  - **`prefers-reduced-motion`** : animation du fond arrêtée, image fixe ;
  - **compatibilité** : `backdrop-filter: url(#…)` ne fonctionne que dans les navigateurs Chromium. Détecter la prise en charge et proposer un repli propre (dégradé doux flouté, sans l'effet cannelé) sur Safari et Firefox. Vérifier le rendu dans Edge et dans un navigateur sans prise en charge.
- Retirer le paramètre inutilisé `showSwitch` et l'import `useState` non utilisé.

### Chorégraphie par étape
La table node → étape client de P10D reste la source de l'avancement. Pour chaque étape :

| Étape | Phrase principale (exemple) | Ce qui bouge |
|---|---|---|
| Your info | « Getting to know you » | Le formulaire se replie ; le nom saisi apparaît en grand puis s'efface |
| Research | « Looking for you online » | Des pastilles discrètes (domaines ou types de sources trouvées, d'après les événements) apparaissent une à une autour du centre puis se rassemblent |
| Design | « Designing your app » | Le téléphone entre au centre-droit ; les couleurs et la police du thème s'y installent en fondu dès que le blueprint est disponible |
| Building | « Building it in GoodBarber » | Les rubriques apparaissent une par une dans le téléphone (léger décalage entre elles) ; la ligne secondaire compte les opérations réelles |
| Ready | « Your app is ready » | Le téléphone se pose au centre, léger rebond ; boutons « Open my app in GoodBarber » et lien discret « See how it was built » |

- La ligne secondaire n'affiche que des chiffres présents dans les événements (même règle qu'en P10D : rien d'inventé ; si une donnée manque, phrase générale).
- Indicateur d'avancement minimal : 5 petits points sous la phrase (le point courant légèrement allongé, en corail), sans libellés. C'est le seul rappel de progression.
- Transition entre deux phrases : fondu croisé avec un léger déplacement vertical ; la phrase ne change jamais plus vite qu'une fois toutes les ~1,5 s (file d'attente si les événements arrivent vite, en mode replay instantané y compris).
- **Validation humaine** (`review_required`) : la scène se met en pause ; une carte en verre dépoli apparaît au-dessus du téléphone : « Your app is ready for review » + bouton « Looks good ». Après validation, reprise de la chorégraphie.
- **Erreur** (`run_failed`) : la scène se calme (fond figé), message simple, bouton « Try again » qui ramène au formulaire pré-rempli.
- Mention « Demo data » discrète conservée en mode Exemples.

### Bibliothèque d'animation
L'orchestration (entrées et sorties, rubriques qui apparaissent une à une, ressorts) est bien plus simple et fluide avec la bibliothèque `motion` (ex-Framer Motion). **Demander avant de l'ajouter**, en proposant l'alternative en CSS pur et en indiquant le poids ajouté au bundle de la page `/generate`. La page doit rester chargée à la demande (pas d'impact sur `/` ni sur le Studio).

## 3. Qualité

- Fluidité : animations sur `transform` et `opacity` uniquement ; pas de saccade visible à 1920×1080 ; aucune animation JavaScript en boucle quand l'onglet est en arrière-plan.
- `prefers-reduced-motion` : toutes les entrées deviennent de simples fondus courts ; fond figé.
- Accessibilité : la phrase principale est annoncée (`aria-live="polite"`), les points d'avancement ont un équivalent textuel (« Étape 3 sur 5 : Design ») pour les lecteurs d'écran ; focus placé sur la carte de validation quand elle apparaît.
- Responsive : 1366×768 à 1920×1080 en priorité ; tablette 820×1180 lisible (téléphone sous la phrase).

## Tests

- Formulaire : pas de défilement (hauteur du contenu ≤ hauteur de la fenêtre) aux 3 tailles, vide et avec 5 références + erreurs ; ajout et suppression de pastilles au clavier ; validation inchangée.
- Scène : en mode Exemples (`?replay=instant`, `x4`, `x1`), les 5 étapes s'enchaînent dans l'ordre ; la phrase change au bon moment ; file d'attente respectée en instantané ; la carte de validation apparaît et reprend après « Looks good » ; écran Ready avec ses boutons ; écran d'erreur.
- `prefers-reduced-motion` simulé : pas d'animation de fond, transitions en fondu.
- Repli du fond quand `backdrop-filter: url()` n'est pas pris en charge.
- Les tests P10D existants restent verts (adapter ceux qui visaient l'ancienne liste d'étapes).

## Commandes

```
cd frontend; npm run build
cd frontend; npm run lint
cd frontend; npm test
```

## Acceptation

- Formulaire visible en entier sans défilement aux 3 tailles.
- Parcours complet en mode Exemples : formulaire → scène animée → validation → Ready → lien vers le Studio, fluide et lisible.
- Captures : formulaire (1366×768, 1920×1080), chaque étape de la scène (1920×1080), carte de validation, écran Ready ; et une courte vidéo ou GIF du parcours si l'outil de capture le permet.
- Build, lint et tests verts ; `tools/validate_kit.py` vert.

## Conditions d'arrêt

S'arrêter et demander si : une dépendance est nécessaire (`motion` notamment) ; une animation demande de modifier la logique du run ; le fond Aurora ne peut pas atteindre un contraste AA sous le texte.

## Rapport de fin

Fichiers modifiés, choix effectués (dont adaptations d'Aurora Hero), dépendances ajoutées, tests et résultats, captures, limites (navigateurs, performances), points à valider. Puis commit et push de `p10e-generate-experience`.
