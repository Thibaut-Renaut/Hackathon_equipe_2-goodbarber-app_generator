# P10F — Téléphone vivant sur le formulaire et génération « assemblage en direct »

Objectif : rendre la page `/generate` marquante sans tomber dans l'excès.
1. Sur le formulaire, le téléphone de droite devient un vrai objet : un iPhone réaliste qui présente des apps GoodBarber et se personnalise pendant la saisie.
2. Pendant la génération, on ne fait plus patienter avec une animation qui tourne en rond : **l'app s'assemble sous les yeux du client, avec ses vraies données**, à chaque événement du run.

Frontend uniquement. Ne pas toucher : la page `/` (clone GoodBarber), le Studio, la logique du run (`useRunEvents`, lecteur de scénario, `features/run/`), les schémas, le backend. Le formulaire de P10E (sans défilement, pastilles) est conservé tel quel, seul le téléphone change.

Branche : `p10f-live-assembly`, créée depuis `p10e-generate-experience`. Pas de pull request, rien dans `main` : commit et push de cette branche uniquement, avec ce fichier de mission.

## Lire d'abord

- `CLAUDE.md`, `docs/DECISIONS.md` (dont l'ADR de P10E sur motion)
- Le code de P10E : `pages/Generate.tsx`, `components/create/GenerationScene.tsx`, `AuroraBackground.tsx`, `TagInput.tsx`, `features/create/scene.ts`, `usePacedBeats.ts`, `aurora.ts`
- `components/phone/` (BlueprintPhone, `audience: 'client'`), `frontend/public/gb-create/` (captures des 19 aperçus GoodBarber et leur README)
- `frontend/docs/EVENTS_CONTRACT.md` et les schémas `workflow-event`, `brand-design`, `app-blueprint`, `source-registry`

## 1. Le téléphone du formulaire

### Maquette réaliste
- Utiliser le composant iPhone de Magic UI (licence MIT) : https://magicui.design/docs/components/iphone (ou « iPhone 15 Pro », au choix selon le rendu). L'intégrer comme composant local `components/create/DeviceIphone.tsx`, avec en en-tête la provenance et la licence. Pas de dépendance supplémentaire autre que `motion`, déjà présent ; si le composant en demande une autre, **demander**.
- Taille et position cohérentes avec la colonne de droite actuelle ; aucune régression de la règle « sans défilement » de P10E aux 3 tailles.

### Contenu : les apps GoodBarber, puis la sienne
- Au repos, l'écran du téléphone fait défiler lentement les captures des 19 aperçus GoodBarber (`public/gb-create/`), avec une transition douce (fondu ou glissement, une capture toutes les ~3 s). Derrière le téléphone, optionnellement, 2 ou 3 captures en perspective qui suggèrent un carrousel 3D (inspiration : Cult UI « 3D Carousel », Vengeance UI « Perspective Carousel ») ; rester sobre, pas de mur d'images.
- **Personnalisation en direct** : dès que le champ Name contient du texte, le carrousel s'arrête sur un écran d'app générique (header + quelques cartes en squelette, couleurs GoodBarber) et **le nom saisi apparaît dans le header du téléphone**, mis à jour à chaque frappe (petite animation de texte, sans clignotement). Si Name est vidé, le carrousel reprend.
- Si un site est renseigné, afficher son domaine en petit sous le nom dans le header (« corsica-ferries.fr »), sans requête réseau.
- Aucun élément inventé : pas de faux contenu présenté comme celui du client ; les cartes restent des squelettes neutres.

### Profondeur
- Légère inclinaison 3D qui suit la souris sur le téléphone (inspiration : Aceternity « 3D Card Effect »), amplitude faible (≤ 8°), retour en douceur quand la souris sort. Désactivée sur écran tactile et avec `prefers-reduced-motion`.

## 2. La génération : assemblage en direct

### Mise en scène
- Le téléphone (BlueprintPhone en `audience: 'client'`, dans le cadre iPhone ci-dessus) est **au centre dès le lancement**, vide (squelette neutre). À la fin, il n'a plus besoin de « se recentrer ».
- La phrase principale de P10E est conservée mais plus discrète (au-dessus ou à gauche du téléphone, taille réduite) ; les 5 points d'avancement restent.
- Le fond Aurora est conservé, un peu plus calme.

### Chaque événement réel produit quelque chose de visible
Toutes les données viennent des événements et des artefacts annoncés (règle inchangée : rien d'inventé ; si une donnée manque, on n'affiche pas l'élément).

| Moment | Source de la donnée | Ce qui apparaît |
|---|---|---|
| Sources trouvées | `source_discovered` (`url` → domaine), puis `source_registry` quand il est annoncé | Petites cartes (domaine + type de source si connu) qui apparaissent autour du téléphone, 6 maximum à l'écran, les plus anciennes s'effacent ; les sources rejetées n'apparaissent pas côté client |
| Charte extraite | `artifact_created` `brand_design` → `mobile_theme` | Les couleurs apparaissent en pastilles près du téléphone, puis **glissent dans le téléphone** (transition d'élément partagé avec `layoutId` de motion) : le header prend la couleur, le fond change ; le nom de la police s'affiche brièvement puis le texte du téléphone passe à cette police (pile de secours de P10C) |
| Logo | `brand_design.logos.primary_logo_ref` → asset | Le logo se pose dans le header du téléphone s'il peut être affiché (route d'assets) ; sinon le nom de l'app reste en texte, sans emplacement vide |
| Phrase forte | `app_blueprint.home.headline` (avec son origine) | Affichée quelques secondes en grand, entre guillemets si l'origine est `existing`, puis elle rejoint l'accueil du téléphone |
| Rubriques | `app_blueprint.sections` | Elles se posent une à une dans le téléphone (navigation puis accueil), léger décalage entre elles |
| Écriture GoodBarber | `sync_operation` | La ligne secondaire compte les opérations réelles ; un petit indicateur discret dans le téléphone (pas de liste) |
| Fin | `run_completed` | Le téléphone se met en valeur (léger zoom + ombre), boutons « Open my app in GoodBarber » et « See how it was built » |

- La validation humaine (`review_required`) garde la carte en verre dépoli de P10E, posée au-dessus du téléphone déjà assemblé : le client valide ce qu'il voit.
- L'erreur (`run_failed`) garde le comportement de P10E.

### Rythme
- **Run réel (mode API)** : supprimer tout ralentissement artificiel. Seul un délai minimal de lisibilité est conservé pour la phrase principale (≈ 600 ms) ; les éléments visuels apparaissent dès que leur événement arrive.
- **Mode Exemples** : les vitesses x1 / x4 / instantané du lecteur de scénario restent la référence ; la file d'affichage de P10E peut être conservée pour ce mode uniquement.
- Plafonner le nombre d'animations simultanées (pas plus de 3 éléments en mouvement à la fois) pour rester lisible.

### Attente longue
- Si le run dure plus de 60 s, afficher sous la phrase un message calme : « This can take a few minutes. Your app keeps building, you can leave this tab open. »
- Prévoir l'option « We'll email you when it's ready » derrière un indicateur de capacité désactivé par défaut (le backend n'envoie pas encore d'e-mail) : **ne pas afficher de champ e-mail tant que l'envoi n'existe pas**, pour ne pas collecter une adresse inutilisée ni faire une promesse non tenue. Documenter dans `EVENTS_CONTRACT.md` ce dont le front aurait besoin (route et événement).

## 3. Qualité

- Animations sur `transform` et `opacity` (et transitions de layout de motion) ; fluide à 1920×1080 ; rien ne tourne quand l'onglet est en arrière-plan.
- `prefers-reduced-motion` : pas d'inclinaison, pas de carrousel animé (une capture fixe), apparitions en simples fondus, couleurs appliquées sans glissement.
- Accessibilité : la phrase principale reste annoncée (`aria-live="polite"`) ; les cartes de sources et pastilles sont décoratives pour les lecteurs d'écran (un résumé textuel suffit : « 4 sources found », « Colors and font applied ») ; le texte alternatif du logo vient de l'inventaire.
- Poids : mesurer le chunk `/generate` avant et après ; la page `/` et le Studio ne doivent pas changer.

## Tests

- Formulaire : le carrousel tourne au repos ; taper un nom l'arrête et met le nom dans le header du téléphone à chaque frappe ; vider le champ relance le carrousel ; domaine affiché si un site est saisi ; toujours aucun défilement aux 3 tailles.
- Génération (mode Exemples, `?replay=instant` et `x4`) : les cartes de sources apparaissent (6 max, sans les rejetées) ; les couleurs du `brand_design` arrivent dans le téléphone ; la phrase du `home.headline` s'affiche ; les rubriques se posent dans l'ordre ; les opérations sont comptées ; la carte de validation et l'écran de fin fonctionnent.
- Données absentes (artefact non annoncé, logo non servi) : l'élément correspondant n'apparaît pas, aucune erreur.
- Message d'attente longue affiché après 60 s (faux minuteurs) ; aucun champ e-mail affiché.
- `prefers-reduced-motion` simulé.
- Tests P10E existants verts (adapter ceux qui visaient le recentrage du téléphone).

## Commandes

```
cd frontend; npm run build
cd frontend; npm run lint
cd frontend; npm test
```

## Acceptation

- Formulaire : iPhone réaliste, carrousel des apps GoodBarber, nom en direct, inclinaison discrète, sans défilement.
- Génération en mode Exemples : on voit l'app se construire avec les sources, la charte, la phrase d'accueil et les rubriques, jusqu'à l'écran de fin.
- Captures : formulaire au repos et avec un nom saisi (1920×1080, 1366×768) ; génération à 3 moments (sources, charte appliquée, rubriques posées) ; carte de validation ; écran de fin.
- Build, lint, tests et `tools/validate_kit.py` verts.

## Conditions d'arrêt

S'arrêter et demander si : une dépendance est nécessaire ; une donnée demandée n'existe ni dans les événements ni dans les artefacts annoncés ; l'assemblage demande de modifier la logique du run.

## Rapport de fin

Fichiers modifiés, choix effectués (composants repris, adaptations, licences), poids du chunk `/generate`, tests et résultats, captures, limites, points à valider. Puis commit et push de `p10f-live-assembly`.
