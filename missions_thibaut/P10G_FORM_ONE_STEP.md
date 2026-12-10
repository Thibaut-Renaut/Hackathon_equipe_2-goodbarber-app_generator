# P10G — Formulaire en une question à la fois

Objectif : un formulaire `/generate` bien plus épuré. Une seule question à l'écran, un grand titre qui change à chaque étape, un champ animé au centre et des points d'avancement dessous. En fond, un cylindre d'apps GoodBarber qui tourne lentement.

Frontend uniquement. Ne pas toucher : la page `/` (clone GoodBarber), le Studio, la scène de génération de P10F (`GenerationScene`, `AssemblyPhone`, `DeviceIphone`), la logique du run, les schémas, le backend.

Branche : `p10g-form-one-step`, créée depuis `p10f-live-assembly`. Pas de pull request, rien dans `main` : commit et push de cette branche uniquement, avec ce fichier de mission.

## Lire d'abord

- `CLAUDE.md`
- `pages/Generate.tsx`, `components/create/FormPhone.tsx`, `TagInput.tsx`, `features/create/` (validation, `scene.ts`, `showcase.ts`)
- Le composant des 5 points d'avancement de la scène de génération (à réutiliser tel quel)
- `frontend/public/gb-create/` (captures des 19 aperçus GoodBarber)

## Composants repris

1. **Fond : Cylinder Carousel** de Vengeance UI : https://www.vengenceui.com/components/cylinder-carousel (source : https://raw.githubusercontent.com/Ashutoshx7/VengeanceUI/main/public/r/cylinder-carousel.json). C'est de la 3D en CSS.
2. **Champ : Placeholders And Vanish Input** d'Aceternity UI : https://ui.aceternity.com/components/placeholders-and-vanish-input. Ses placeholders défilent, et le texte se dissout à la validation.

Pour chacun, l'intégrer comme composant local dans `components/create/`, avec en en-tête la provenance et la licence. **Vérifier la licence avant de copier** : si elle n'autorise pas l'usage dans notre projet, ou si elle n'est pas claire, s'arrêter et me le dire. Aucune nouvelle dépendance (motion est déjà présent) ; s'il en faut une, demander.

## 1. Le fond

- Le formulaire de P10E-P10F (colonne de gauche, iPhone, inclinaison, carrousel du téléphone) est remplacé par une page centrée. `FormPhone` et le code qui ne sert plus sont supprimés. `DeviceIphone` reste, puisque la génération l'utilise.
- Le cylindre tourne lentement en fond, sur toute la largeur, avec les 19 captures de `gb-create/` comme écrans d'app (format portrait, coins arrondis), en vitesse lente (≈ 40 s par tour).
- La lisibilité passe avant tout : un voile (dégradé ou flou léger) sépare le cylindre de la zone centrale, pour que le titre et le champ restent nets. Le cylindre est décoratif (`aria-hidden`).
- Il s'arrête quand l'onglet est caché. Avec `prefers-reduced-motion`, il reste immobile. Sur petit écran, les cartes sont plus petites et rien ne déborde.
- Le titre et le champ gardent la palette de `/generate` (P10E-P10F), pour que le passage du formulaire à la génération reste cohérent. L'arrière-plan aussi, à moins qu'un autre fond ne soit nettement plus lisible : dans ce cas, le justifier dans le rapport.

## 2. Une question à la fois

Au centre, de haut en bas :
- un **grand titre** qui pose la question de l'étape et change avec une transition douce (glissement et fondu) ;
- le **champ** Vanish Input, avec des placeholders d'exemple propres à l'étape, qui défilent ;
- les **points d'avancement**, le même composant que sur la scène de génération : un point par étape, l'étape en cours allongée. Les points des étapes déjà remplies sont cliquables pour y revenir.

Étapes (reprendre les champs, les règles et l'ordre du formulaire actuel ; titres en anglais comme le reste de la page) :

| Étape | Titre (proposition) | Placeholders d'exemple | Règle |
|---|---|---|---|
| Nom | « What's your app called? » | « Corsica Ferries », « Le Petit Café »… | obligatoire |
| Description | « Tell us about your business » | « A ferry company linking Corsica and the mainland »… | **obligatoire** (voir plus bas) |
| Site web | « Where can we find you online? » | « corsica-ferries.fr »… | règle actuelle (`urls[0]` = site web) |
| Autres liens | « Any other links? » (réseaux sociaux, références, données ouvertes) | « instagram.com/… »… | facultatif, plusieurs valeurs |

- **Entrée** ou la flèche valident l'étape : le texte se dissout (effet Vanish), puis le titre suivant arrive. Si la valeur est invalide, pas de dissolution : un message court sous le champ, et le focus reste dans le champ.
- **Étape à plusieurs valeurs** (les liens) : chaque Entrée ajoute la valeur en pastille sous le champ (réutiliser `TagInput` ou sa logique). Entrée sur un champ vide, ou un bouton discret « Continue », passe à l'étape suivante. L'étape peut être passée.
- **Récapitulatif final** : une ligne compacte par réponse, chacune cliquable pour revenir à son étape. Les réglages existants qui ont une valeur par défaut (langue, pays, etc., si le formulaire actuel en a) ne deviennent pas des étapes : ils restent modifiables ici, de façon discrète. Un bouton principal « Create my app » lance la génération exactement comme aujourd'hui (même appel, même navigation vers la scène).
- Retour en arrière : un bouton discret « Back » (et Maj+Tab dans le champ ne doit pas casser la navigation). Les réponses déjà saisies sont conservées quand on revient sur une étape.

## 3. La description devient obligatoire

Le sujet du hackathon liste la description parmi les entrées du client, et `POST /api/projects` l'attend. Elle devient donc obligatoire :
- longueur minimale raisonnable (environ 20 caractères), avec un message clair ;
- mettre à jour la validation, les types de formulaire, les tests, et toute mention « optional » (interface, `EVENTS_CONTRACT.md` §5).

## 4. Qualité

- Animations sur `transform` et `opacity`. Le canvas du Vanish Input ne tourne que pendant la dissolution. Avec `prefers-reduced-motion`, ni dissolution ni glissement : un simple fondu.
- Accessibilité : le titre de l'étape sert de `label` au champ ; le changement d'étape est annoncé (`aria-live="polite"`, « Step 2 of 4: Tell us about your business ») ; les points ont des noms accessibles ; le canvas est `aria-hidden` ; tout se fait au clavier.
- Aucun défilement aux 3 tailles (1366×768, 1440×900, 1920×1080), et utilisable sur mobile (390×844).
- Poids : mesurer le chunk `/generate` avant et après. La page `/` et le Studio ne doivent pas changer.

## Tests

- Parcours complet au clavier jusqu'au lancement : la génération démarre avec les mêmes données qu'avant.
- Description vide ou trop courte : refusée, message affiché, pas de passage à l'étape suivante.
- Nom et site web : mêmes règles qu'avant.
- Liens : ajout en pastilles, suppression, étape passée sans lien.
- Points : retour à une étape remplie, valeurs conservées ; points des étapes futures non cliquables.
- Récapitulatif : chaque ligne ramène à la bonne étape.
- `prefers-reduced-motion` : pas d'animation du cylindre ni de dissolution.
- Tests existants de P10E-P10F verts, en adaptant ceux qui visaient l'ancien formulaire.

## Commandes

```
cd frontend; npm run build
cd frontend; npm run lint
cd frontend; npm test
```

## Acceptation

- Formulaire centré, une question à la fois, titre qui change, Vanish Input, points d'avancement, cylindre d'apps en fond, description obligatoire.
- La génération (P10F) démarre et fonctionne comme avant.
- Captures en WebP dans `frontend/docs/form-one-step/` : chaque étape, une erreur de validation, le récapitulatif, en 1920×1080 et 1366×768, plus une en mobile.
- Build, lint, tests et `tools/validate_kit.py` verts.

## Conditions d'arrêt

S'arrêter et demander si : une licence ne permet pas de reprendre un composant ou n'est pas claire ; une dépendance est nécessaire ; le lancement de la génération demande de modifier la logique du run.

## Rapport de fin

Fichiers modifiés et supprimés, composants repris (avec leur licence), choix effectués, poids du chunk `/generate`, tests et résultats, captures, limites. Puis commit et push de `p10g-form-one-step`.
