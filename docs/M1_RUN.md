# M1 — Premier run réel de bout en bout (P04)

Date : 2026-12-10 · Run `run_01M9G3K1ZJ2EJEMKNQZPDDWB1H` · Projet `prj_01M9G3K1X8RCGWXKWW4FJKSJ18`
Source : https://www.corsica-ferries.fr/ (« Corsica Ferries », Corse, profil `demo`) · App cible : **testhackaton** (app de test, ADR-044)

## Commandes

```powershell
cd backend
uv run python scripts/run_pipeline.py --url https://www.corsica-ferries.fr/ --name "Corsica Ferries" --location "Corse" --profile demo
# → s'arrête sur sync_approval (aucune écriture) ; relecture du plan, puis :
uv run python scripts/run_pipeline.py --resume run_01M9G3K1ZJ2EJEMKNQZPDDWB1H --approve
# → 11/14 vérifiées (voir « Incidents ») ; après correctif :
uv run python scripts/run_pipeline.py --resync run_01M9G3K1ZJ2EJEMKNQZPDDWB1H
```

## Résultat : critère d'acceptation atteint

![Aperçu GoodBarber après synchronisation](img/m1_preview_corsica.png)

| Critère P04 | Résultat |
|---|---|
| Nom de l'app visible | « Corsica Ferries » sous l'icône (`preview_icon.update_name`) et dans le header (`general.update_design`, `title.text`) |
| Couleur du thème visible | header jaune **#FFED00**, titre bleu marine **#252B6A** (couleurs du site, via Firecrawl `branding` car le site renvoie 403 au navigateur headless, ADR-049) |
| ≥ 3 rubriques avec du contenu réel et sourcé | « Embarquement » (3 articles), « Options ferry » (2), « Animaux » (1) : textes repris du site, chaque contenu relié à des faits avec citation vérifiée |
| Vérification | 14/14 opérations `verified` par relecture (Builder API ou MCP), QA `passed` (100), capture d'aperçu enregistrée |

Opérations (plan `goodbarber_sync_plan:v4`, ids distants) :

| # | Opération | Id distant |
|---|---|---|
| 1-2 | Nom de l'app et titre du header « Corsica Ferries » | — |
| 3 | Palette appliquée (header #FFED00, principale #FFED00) | palette 51928 |
| 4 | Rubrique « Embarquement » (Article, visible) | 79737379 |
| 5-7 | Articles publiés : heure limite, documents, objets interdits | 98950751, 98950752, 98950753 |
| 8 | Rubrique « Options ferry » | 79737381 |
| 9-10 | Articles : sans véhicule, sans cabine | 98950759, 98950760 |
| 11 | Rubrique « Animaux » | 79737383 |
| 12 | Article : animal de compagnie | 98950761 |
| 13-14 | Rubriques lien « Réserver mon ferry », « Horaires » (Clickto, créées vides) | 79737385, 79737386 |

À faire à la main (checklist du plan) : vérifier les polices (Montserrat) dans Design > Polices ; saisir l'URL des deux rubriques Clickto.

## Mesures (`run_metrics:v2`)

| Étape | Durée | Appels LLM |
|---|---|---|
| crawl (5 pages, Firecrawl) | 2,9 s | — |
| extraction mécanique (33 faits) | 38,6 s | — |
| charte (Playwright 403 → Firecrawl branding) | 14,4 s | — |
| extraction sémantique (5 pages en parallèle) | 60,3 s | 5 |
| Business DNA | 177,9 s | 1 |
| stratégie mobile | 43,2 s | 1 |
| architecture des contenus | 93,8 s | 2 |
| architecte de l'app | 186,5 s | 2 |
| sync GoodBarber (14 opérations) | ~23 s + 5 s (reprise) | — |
| **total machine** | **≈ 14 min** | **11** (90 665 jetons entrée, 64 266 sortie) |

Coût LLM connu : ≈ 0,49 $ (gpt-6.2-sol 0,47 $, gpt-6-luna 0,02 $) ; `cost_usd` total reste `null` car Firecrawl et GoodBarber n'ont pas de prix par appel (ADR-038). Durée murale 30 min dont l'attente de l'approbation humaine.

## Incidents et correctifs

1. **Timeout LLM** (1er run, abandonné) : Business DNA > 180 s à chaque tentative. Correctifs : `reasoning_effort` « low » pour les rôles gpt-6.2-sol, 150 faits au plus dans le contexte, timeout OpenAI 300 s.
2. **Charte fausse** : corsica-ferries.fr renvoie 403 à Chromium headless. Pas de contournement (user-agent) : secours par le format officiel `branding` de Firecrawl (ADR-049).
3. **3 articles en échec (`ambiguous_remote_state`)** : la catégorie d'une rubrique tout juste créée n'apparaît dans `content_get` (MCP) qu'après quelques secondes. Les articles n'avaient **pas** été envoyés (aucun doublon). Correctif : relectures espacées (6 × 2 s) dans `SyncExecutor._category_of`, résolution des catégories manquantes à la reprise ; test `test_new_section_category_visible_after_delay`. `--resync` n'a écrit que les 3 articles manquants.
4. **Capture d'aperçu vide** (« preview link is incomplete ») alors que la QA l'avait validée : `UrlSafety.normalize` retirait le fragment `#t=<jeton>`. Correctif : contrôle de l'URL sans fragment, navigation avec ; l'URL retourné reste normalisé. Le jeton n'apparaît dans aucun fichier du run (vérifié par recherche).

## Limites et points ouverts

- L'accueil reste celui du template (contenu de démonstration) : P04 ne le modifie pas.
- La QA `preview.captured` vérifie la présence d'une capture, pas son contenu (l'incident 4 est passé) : à durcir en P12.
- Le contenu est **public** sur testhackaton.goodbarber.app. Éléments créés listés ci-dessus ; aucune suppression automatique (à retirer à la main si besoin).
- Business DNA et architecte de l'app ≈ 3 min chacun : principal levier de vitesse (moins de faits, modèle plus rapide).
- Découverte limitée à l'URL fournie (P05), pas de consolidation des faits (P06).
