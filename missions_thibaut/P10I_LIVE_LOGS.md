# P10I — Logs simplifiés en direct, e-mail et QR code préparés

Objectif : garder l'attention pendant la génération. Le client voit en direct ce que fait le système, en mots simples, au lieu d'attendre devant une animation. En plus, deux fonctions sont préparées côté front et restent invisibles tant que le back ne fournit pas ce qu'il faut : l'e-mail « prévenez-moi » et le QR code de l'app.

Branche : **`dev-front-2`** (pas de nouvelle branche, pas de PR, rien dans `main`). Commit et push à la fin, avec ce fichier.
Pas de nouvelle génération (clé OpenAI épuisée) : travailler sur les runs enregistrés (`corsica-ferries-final`, `photos`, `corsica-ferries-incomplete`).
Ne pas toucher : le backend, les schémas, la logique du run (`useRunEvents`, lecteur de scénario), la page `/`.

## Lire d'abord

- `CLAUDE.md`
- `components/create/GenerationScene.tsx`, `features/create/` (`scene.ts`, `usePacedBeats.ts`, `useAssemblyReveal.ts`, `useLongWait.ts`, `capabilities.ts`)
- `frontend/docs/EVENTS_CONTRACT.md` (§6 : besoin e-mail déjà décrit)
- Les événements réels du run Corsica Ferries (fixture `corsica-ferries-final` et `data/imports/events.json`) : liste des `type`, `node`, `message` et `data` réellement émis, et les intervalles de temps entre eux.

## 1. Logs simplifiés (à faire entièrement)

### Ce qu'on affiche
Sous la phrase principale de la scène (colonne de gauche), une ligne de « log » courte qui change à chaque événement réel, avec l'historique des 2 ou 3 précédentes qui s'estompent au-dessus ou en dessous :

- 1 à 4 mots, en anglais, sans jargon : « Reading corsica-ferries.fr », « 12 sources found », « Picking your colors », « Font: Montserrat », « Writing the FAQ », « Creating section Lignes », « 47 changes in GoodBarber »…
- **Uniquement à partir d'événements réels** : chaque ligne correspond à un événement du run. Jamais de ligne inventée, jamais de fausse progression.
- Une table de traduction `événement → texte` dans `features/create/liveLog.ts` (fonctions pures, testées) : par `type` et `node`, avec les données utiles (domaine, nombre, nom de rubrique, police). Les événements trop techniques ou répétitifs sont regroupés (« Reading 8 pages » plutôt que 8 lignes) ou ignorés.
- Les données venant du site (noms de rubriques, domaines) gardent leur langue d'origine.

### Quand rien n'arrive
Pendant les longues étapes d'IA, le back peut ne rien émettre pendant plusieurs minutes. Dans ce cas :
- la dernière ligne reste, et **l'étape en cours s'affiche avec un chronomètre qui tourne** (« Extracting facts · 1:12 »), basé sur l'heure du `node_started` de l'étape ;
- aucune ligne fictive n'est ajoutée pour « occuper » ;
- le message d'attente longue de P10F (après 60 s) reste.
Liste dans `frontend/docs/EVENTS_CONTRACT.md` les étapes où le back n'émet rien pendant longtemps (mesurées sur `data/imports/events.json`), et les événements de progression qu'il pourrait émettre (par page lue, par lot d'extraction, par appel IA) : c'est la demande que je transmettrai au back.

### Rythme
- Mode API : chaque ligne apparaît dès que son événement arrive (règle de P10F : aucun ralentissement artificiel).
- Mode Exemples : réduire la file d'affichage de P10E/P10F de 1,5 s à environ 0,6 s par élément en x1, pour que l'enchaînement soit vivant. Les vitesses x4 et instantané restent.
- Les logs ne doivent pas retarder les animations d'assemblage (couleurs, images, rubriques) : ce sont deux canaux indépendants.

### Style et accessibilité
- Sobre, comme le reste de `/generate` : petite taille, couleur secondaire, la ligne courante un peu plus marquée, transition courte (glissement vertical + fondu, ≈ 200 ms). Pas de police « terminal » ni d'effet machine à écrire.
- Rien ne bouge verticalement dans le reste de la colonne quand une ligne change (hauteur réservée).
- `aria-live="polite"` sur la ligne courante, mais **limité** : n'annoncer qu'un événement marquant toutes les quelques secondes, pas chaque ligne, pour ne pas saturer les lecteurs d'écran.
- `prefers-reduced-motion` : simple remplacement du texte, sans glissement.

## 2. E-mail « prévenez-moi » (préparé, invisible)

- Composant sous le bloc de texte, en bas de la colonne de gauche, visible seulement pendant la génération : « Leave your email, we'll let you know when your app is ready. » + champ e-mail + bouton.
- **Masqué tant que `CLIENT_CAPABILITIES.emailWhenReady` est à `false`** (c'est le cas aujourd'hui). Aucune adresse n'est collectée tant que l'envoi n'existe pas côté back.
- Quand il sera activé : appel `POST /api/runs/{run_id}/notify` avec `{ email }` (forme décrite dans `EVENTS_CONTRACT.md` §6 : la compléter si besoin), validation du format, état « Sent » ou erreur, phrase d'information courte (« Used only to send this notification. »).
- En développement uniquement, un paramètre (par exemple `?capabilities=email`) permet de l'afficher pour vérifier le rendu, sans envoi réel (l'appel est simulé et clairement indiqué comme tel dans le code).

## 3. QR code de l'app (préparé, invisible)

- Sur la vue finale, à côté ou sous le bouton GoodBarber : un QR code « Scan to open your app on your phone ».
- **Affiché seulement si un lien réel existe dans les données** (adresse publique de l'app `*.goodbarber.app` dans le plan de synchronisation ou le run, ou lien d'aperçu). Vérifie d'abord dans l'export réel si l'adresse publique y figure, et indique le chemin. Sinon, rien ne s'affiche, et le besoin va dans `FINAL_SUMMARY_GAPS.md`.
- Ne jamais mettre dans le QR un lien contenant un jeton s'il doit être commité dans une fixture.
- **Génération du QR code : arrête-toi et demande-moi avant d'ajouter une bibliothèque.** Propose-moi deux options : une petite bibliothèque sans dépendance (nom, taille, licence) ou un générateur écrit par nous (estimation de taille). N'implémente pas cette partie avant ma réponse.
- En développement uniquement, un paramètre (par exemple `?qr=https://exemple.goodbarber.app`) permet de vérifier le rendu.

## Tests

- `liveLog.ts` : traduction des principaux types d'événements, regroupements, événements ignorés, aucune ligne sans événement.
- Chronomètre d'étape : démarre au `node_started`, s'arrête au `node_completed` (faux minuteurs).
- Rythme du mode Exemples raccourci, mode API inchangé.
- E-mail : masqué par défaut ; visible avec le paramètre de développement ; validation du format.
- QR : absent sans lien ; présent avec le paramètre de développement (après choix de la bibliothèque).
- Mouvement réduit, aucun défilement de page aux 3 tailles, tests existants verts.

## Commandes

```
cd frontend; npm run build
cd frontend; npm run lint
cd frontend; npm test
uv run --no-project --python 3.12 --with "jsonschema[format-nongpl]" python tools/validate_kit.py
```

## Captures

Dans `frontend/docs/live-logs/` (WebP) : la scène pendant la recherche, pendant une longue étape (chronomètre visible), pendant l'écriture GoodBarber ; l'e-mail en mode développement ; en 1366×768.

## Conditions d'arrêt

S'arrêter et demander si : une bibliothèque est nécessaire (QR code) ; les événements réels ne permettent pas de produire des logs compréhensibles ; un changement du back ou des schémas semble nécessaire.

## Rapport de fin

Liste des événements réels et de leur traduction, durées sans événement mesurées, fichiers modifiés, choix effectués, tests, captures, ce qui est demandé au back. Puis commit et push de `dev-front-2`.
