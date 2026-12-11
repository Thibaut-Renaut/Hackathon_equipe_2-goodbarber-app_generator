# P10H — Récapitulatif final sur /generate

Objectif : quand la génération est terminée et que le bouton « Open my app in GoodBarber » est apparu, la vue finale de `/generate` affiche un récapitulatif exploitable :
- le score d'accessibilité ;
- le score de qualité de l'app ;
- les éléments que la personne doit vérifier ou valider ;
- les autres informations utiles déjà présentes dans le JSON final.

**Règle absolue : aucune valeur ni recommandation inventée.** Un champ absent s'affiche proprement (« Not calculated yet ») et il est listé dans un document des manques à ajouter à la génération.

## Contexte de travail

- **Tout se fait sur la branche `dev-front-2`** (créée depuis `main` après la fusion de la PR #5). Pas de nouvelle branche, pas de PR, rien dans `main`. Commit et push de `dev-front-2` à la fin, avec ce fichier de mission.
- **Travail en local, sans clé OpenAI** (elle est épuisée) : **ne lance aucune nouvelle génération**. Travaille à partir des runs déjà présents en local qui sont allés jusqu'à la synchronisation GoodBarber (dossier `data/`, lu via les routes en lecture de l'API locale, ou via `GET /api/runs/{run_id}/export`).
- Périmètre : le frontend. Ne modifie ni le backend, ni les schémas, ni la logique du run. Si une donnée manque et ne peut venir que du back, ne la calcule pas côté front : note-la dans le document des manques.

## Lire d'abord

- `CLAUDE.md`
- **Ce qu'a ajouté la PR #5** (Application Readiness Score) : `schemas/qa-report.schema.json`, `config/qa_rules.json`, `backend/app/services/qa_rules.py` (`scores_view`), la route `GET /api/runs/{run_id}/scores` dans `backend/app/api/runs.py`, `frontend/src/api/scores.ts`, `frontend/src/components/create/ScoresPanel.tsx`, et l'ADR-090 dans `docs/DECISIONS.md`.
- La vue finale actuelle : `components/create/GenerationScene.tsx`, `generate.css`.
- Les schémas des artefacts de fin de run : `qa-report`, `goodbarber-sync-plan`, `app-blueprint`, `review`/`workflow-event` (événement `review_required`), et le rapport final s'il existe (nœud `report`).

## 1. Inspecter le JSON final réel (avant de coder)

1. Trouve en local les runs terminés qui ont atteint la synchronisation GoodBarber. Prends le plus récent et le plus complet.
2. Récupère son JSON final : l'export du run, `/scores`, et les derniers artefacts (`qa_report`, `goodbarber_sync_plan`, `app_blueprint`, rapport final).
3. Dresse un **inventaire** : pour chaque information demandée, le chemin exact dans le JSON (ou « absent »).

| Information demandée | Où la trouver (vérifier) |
|---|---|
| Score de qualité | probablement l'Application Readiness Score de la PR #5 |
| Score d'accessibilité | peut-être l'un des 5 sous-scores, ou les contrastes AA de la charte (`brand_design`). Ne pas confondre : un contraste n'est pas un score d'accessibilité global. Dire exactement ce que le champ mesure |
| À vérifier / valider | anomalies du `qa_report`, éléments `generated_proposal` ou `inferred` du blueprint (origine), sorties du gap filler, actions manuelles (publier l'app, publier les contenus en brouillon, logo à téléverser…), opérations de sync en échec ou ignorées |
| Autres infos utiles | nombre de sources retenues, faits, rubriques créées, opérations GoodBarber réussies / échouées, durée et coût du run, lien d'aperçu ou capture |

4. **Attention aux anciens runs** : un run fait avant la PR #5 n'a peut-être pas de scores. Vérifie si `/scores` les recalcule à partir du `qa_report` existant. Sinon, ce sera « Not calculated yet » pour ce run, et c'est normal.

**Présente-moi cet inventaire avec ton plan, puis attends ma validation avant de coder.**

## 2. La vue finale

Placement : dans la vue de fin de `GenerationScene`, **après l'apparition du bouton GoodBarber**, dans la colonne de gauche sous le bouton (le téléphone reste visible au centre, comme aujourd'hui). Sur mobile : sous le téléphone.

- **Réutilise et complète `ScoresPanel`** de la PR #5, ne le duplique pas.
- Style : celui de `/generate` (épuré, sobre, pas de tableau de bord de développeur). Une hiérarchie claire :
  1. **Les deux scores** en tête, chacun avec une phrase courte qui dit ce qu'il mesure. Les sous-scores sont accessibles en dépliant, pas tous affichés d'emblée.
  2. **« To review »** : la liste des éléments à vérifier ou valider, triés par importance, chacun en une ligne claire avec, si le JSON le donne, l'endroit concerné (rubrique, contenu) et l'action attendue. Badge d'origine (`OriginBadge`) quand c'est pertinent.
  3. **Le reste** (sources, faits, rubriques, opérations, durée, coût) en une ligne compacte ou un bloc repliable.
- Si tout est vide pour une section, elle ne s'affiche pas. Si un score manque : « Not calculated yet », sans valeur par défaut, sans 0 trompeur.
- Pas de défilement de toute la page sur bureau : si le récapitulatif est long, c'est lui qui défile dans sa colonne, ou ses parties se replient.
- Le texte reste en anglais, comme le reste de `/generate`. Les éléments venant du JSON gardent leur langue d'origine.

## 3. Données de test

- Crée une fixture à partir du JSON final réel (dans `frontend/src/data/` ou `fixtures/`), **en retirant tout ce qui ressemble à un secret** : le lien d'aperçu GoodBarber contient un jeton (`#t=…`), et rien d'autre de sensible ne doit être commité (clés, jetons OAuth, chemins personnels).
- Une deuxième fixture « champs absents » (pas de scores, pas d'éléments à vérifier) pour tester l'affichage dégradé.
- Le mode Exemples doit pouvoir montrer la vue finale avec le récapitulatif, sans backend.

## 3 bis. Tester sans attendre

Je ne veux pas attendre plusieurs minutes à chaque essai pour voir la vue finale. Le temps réel ne m'intéresse pas pendant les tests.

- Le run réel choisi doit pouvoir être **rejoué en mode Exemples** (ses événements et artefacts, sans backend ni clé), avec les vitesses existantes du lecteur de scénario : `?replay=instant` doit amener à la vue finale en moins de 2 secondes, `x4` doit rester disponible pour regarder l'assemblage.
- Ajoute un raccourci de développement pour **ouvrir directement la vue finale** d'un run déjà terminé, sans rejouer l'assemblage (par exemple `?view=final`, ou `?run=<run_id>&view=final` en mode API sur un run local terminé). Il n'apparaît que dans le build de développement (`import.meta.env.DEV`), jamais en production.
- Utilise ces raccourcis pour tes propres captures et vérifications, et indique dans le rapport les URL exactes à ouvrir.
- Ne modifie pas le rythme du mode API pour un vrai run (règle de P10F : aucun ralentissement artificiel, mais pas d'accélération non plus, puisqu'il suit les vrais événements).

## 4. Document des manques

Crée `frontend/docs/FINAL_SUMMARY_GAPS.md` : pour chaque information demandée qui n'existe pas dans le JSON, ce qu'il faudrait ajouter à la génération (quel nœud, quel artefact, quel champ, quel calcul), sans l'inventer côté front. C'est ce document que je transmettrai à l'équipe back.

## Tests

- Fixture réelle : les scores, les éléments à vérifier et les infos utiles s'affichent avec les bonnes valeurs.
- Fixture « champs absents » : « Not calculated yet », sections vides masquées, aucune erreur.
- Le récapitulatif n'apparaît qu'après le bouton GoodBarber (pas pendant la génération, pas sur la carte de validation).
- Accessibilité : titres de section, listes sémantiques, éléments repliables au clavier, scores lisibles par un lecteur d'écran (valeur et ce qu'elle mesure).
- Tests existants (dont ceux de la PR #5) verts.

## Commandes

```
cd frontend; npm run build
cd frontend; npm run lint
cd frontend; npm test
uv run --no-project --python 3.12 --with "jsonschema[format-nongpl]" python tools/validate_kit.py
```

## Captures

Dans `frontend/docs/final-summary/` (WebP) : vue finale avec la fixture réelle, puis avec la fixture « champs absents », en 1920×1080 et 1366×768, plus une en mobile.

## Conditions d'arrêt

S'arrêter et demander si : une information demandée ne peut venir que d'une modification du back ou des schémas ; une dépendance est nécessaire ; aucun run local n'est allé jusqu'à la synchronisation.

## Rapport de fin

Inventaire des champs (trouvés / absents), fichiers modifiés, choix effectués, tests, captures, contenu du document des manques. Puis commit et push de `dev-front-2`.
