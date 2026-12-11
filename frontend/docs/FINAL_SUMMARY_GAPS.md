# Données du récapitulatif de génération

Le run Corsica Ferries `run_01M9HMQHMJ48TJR9QY55AD362T` est terminé. L’inventaire repose sur son export, sa réponse `/scores` et ses 176 événements. Les chemins commençant par `artifacts` partent de la racine de l’export.

## Champs vérifiés

| Information | Champ et valeur dans le run |
|---|---|
| Qualité | `/scores.readiness_score` et `artifacts.qa_report.readiness_score` valent **93,5/100**. La QA pondère les contrôles exécutés par sévérité et accorde un demi-crédit aux avertissements. |
| Axes | `/scores.axes[].score` et `artifacts.qa_report.axis_scores[].score` donnent identité visuelle 100, structure 70, contenu 100, fiabilité 92,9 et navigation 100. |
| Accessibilité | Aucun axe, score global ni note en lettres pour l’app. Le bloc « Accessibility » affiche donc le résultat des **3 contrôles de contraste** de la charte (`brand_design.mobile_theme.contrast_checks[]`) : « 3/3 contrast checks pass WCAG AA », avec les trois ratios, ainsi que le contrôle QA `brand.contrast_aa` en détail. Un contrôle en échec est signalé (« 2/3 … », ligne « AA fail » en rouge). Sans aucun de ces champs : « Not calculated yet ». |
| Sources retenues | `artifacts.source_registry.sources[]` dont `status` n’est pas `rejected` : 12 sources (= `coverage.qualified`), avec `url`, `domain` et `source_type`. Affichées en grille sous l’accessibilité. Aucune icône de site dans les données (pas d’actif `favicon` ni de lien `icon`) : le front charge `https://<hôte de l’url>/favicon.ico` sur le site source lui-même, et affiche l’initiale du domaine si l’icône ne charge pas. |
| Anomalies QA | `artifacts.qa_report.checks[]` contient un échec lié à **Accueil** et un avertissement sur les horaires. `related_refs[]` relie le premier à `artifacts.app_blueprint.sections[].section_id`. `blocking_issues[]` et `recommended_actions[]` fournissent les textes enregistrés. |
| Décisions | `artifacts.final_decision_package.human_decisions_required[]` contient six décisions, dont trois avec `blocking: true`. `topic` indique l’action, `related_refs[]` sa portée. Cinq questions figurent dans `unresolved_questions[]`. La demande historique `review_required` du plan de sync a son `review_resolved`. |
| Origines et lacunes | `artifacts.content_package.items[]` contient six propositions avec `origin_type: generated_proposal` et `status: needs_review`, rattachées à FAQ et Contact par `sections[].content_refs[]`. `app_blueprint.home.headline_origin` vaut `adapted`. Huit lacunes et quatre questions figurent dans `artifacts.business_dna.gaps[]` et `questions_for_user[]`, dont les horaires toujours manquants après la recherche ciblée. Neuf lacunes de contenu ont une `description` et une `proposed_action` dans `artifacts.content_package.gaps[]`. |
| Actions manuelles | `artifacts.goodbarber_sync_plan.manual_checklist[]` contient une tâche ouverte (`done: false`) pour passer le bloc Photos de l’accueil en carrousel. Aucune tâche de publication générale, de publication de brouillons ou de téléversement du logo n’est inscrite dans cette checklist. |
| Couverture | `artifacts.source_registry.coverage.qualified` vaut 12 sur 29 sources découvertes. `artifacts.qa_report.coverage_summary` compte 1 047 faits, 18 documents et 83 médias. |
| Rubriques et opérations | `artifacts.app_blueprint.sections[]` contient sept rubriques conçues. Parmi les 47 entrées de `artifacts.goodbarber_sync_plan.operations[]`, six créations `content.add_section` portent une cible distincte. Les 47 opérations sont `verified`, zéro `failed` et zéro `skipped`. |
| Temps et coût | `artifacts.run_metrics.totals.duration_ms` vaut 1 008 139 ms, soit 16 min 48 s à la seconde près. `cost_usd` vaut `null`. `cost_breakdown["llm:gpt-6-luna"]` vaut 0,183059 USD pour ce poste. |
| Aperçu et rapport | `artifacts.goodbarber_sync_plan.preview` vaut `null`. L’événement `preview_updated.data.screenshots` vaut 2. Le contrôle `preview.captured` contient deux références relatives dans `related_refs[]`. L’import contient les JSON, sans images ni fichier Markdown. |

## Accessibilité dans l’export complet

| Chemin exact (indices à partir de zéro) | Ce que mesure le champ |
|---|---|
| `artifacts.qa_report.checks[2]` | `check_id = brand.contrast_aa`, `status = passed`. Son `message` donne les ratios arrondis de deux paires. `artifacts.qa_report.axis_scores[0].check_ids[2]` rattache ce contrôle à l’identité visuelle. Dans `scores.json`, il apparaît dans `axes[0].checks[2]`. |
| `brand_design.mobile_theme.contrast_checks[0]`, `[1]`, `[2]` | Chaque objet contient `foreground`, `background`, `ratio` et `passes_aa`. Texte sur fond **12,87:1**, texte sur couleur principale **10,64:1**, texte sur barre de navigation **10,64:1**. Les trois valeurs de `passes_aa` sont vraies. Copie identique dans `artifacts.brand_design.mobile_theme.contrast_checks`. |
| `artifacts.qa_report.checks[20]` et `artifacts.qa_report.axis_scores[4].check_ids[2]` | `nav.sections_reachable`, réussi. Vérifie que le menu ou l’accueil permet d’atteindre les rubriques. Ce résultat figure dans le détail de la navigation. |
| `facts[977].predicate`, `facts[977].value`, `facts[977].verification_status` | Le site source déclare « partiellement conforme ». Le fait est marqué `unverified`. Sa citation se trouve dans `facts[977].evidence[0].quote`, issue de `documents[13].markdown`. La déclaration figure dans les documents aux indices 7 à 17 et dans `assets[32].detection_context.alt`, également présent sous `artifacts.asset_inventory.assets[32].detection_context.alt`. |

L’examen de toutes les clés et valeurs, y compris les axes QA et `artifacts.run_metrics`, ne donne aucune évaluation globale de l’accessibilité de l’app. Les autres faits de famille `accessibility` (indices 449, 450 et 990) portent sur le voyage. Les descriptions de texte alternatif des capacités GoodBarber (indices 44 et 45), l’objectif `artifacts.mobile_strategy.objectives[3].objective` et `artifacts.mobile_strategy.feature_recommendations[1].business_value` décrivent des possibilités ou des intentions.

## Données à fournir côté génération

| Manque | Évolution proposée à l’équipe backend |
|---|---|
| Score global d’accessibilité | La vue finale montre seulement les contrastes de la charte : ils ne couvrent ni les textes alternatifs, ni les tailles de cible, ni la navigation au lecteur d’écran. Au nœud QA, auditer l’app rendue, définir les critères couverts, les écrans audités et une méthode de notation versionnée. Publier dans `qa_report.accessibility` le score nullable, le périmètre et les résultats des contrôles. Renvoyer ces données dans `/scores`. Conserver les contrastes de la charte séparément. |
| Icône des sources | Ajouter au registre des sources, au moment du crawl, l’adresse de l’icône déclarée par la page (`<link rel="icon">`, ou l’actif `favicon`/`touch_icon` déjà prévu dans `asset_inventory`), servie par l’API. Le front l’utiliserait à la place de `/favicon.ico`, qui manque sur certains sites (ex. pages de réseaux sociaux). |
| Coût total | Au nœud `report`, renseigner `run_metrics.totals.cost_usd` quand chaque poste facturable a un prix connu. Si le total reste indéterminé, préciser quels postes manquent. |
| Aperçu utilisable après le run | Au nœud QA, rattacher les captures à une référence servie par l’API, par exemple une nouvelle version du plan avec `preview.screenshot_paths[]`. Pour rouvrir l’aperçu, fournir un lien temporaire à la demande. Les fixtures et l’export partageable restent sans jeton. |
| État de publication et actions associées | Si une intervention est nécessaire, la confirmer par lecture GoodBarber puis l’inscrire dans `goodbarber_sync_plan.manual_checklist[]` avec sa cible et son état. Le run actuel permet seulement d’afficher les tâches consignées. |
| Lien entre anomalie et correction | La QA fournit une liste globale de recommandations. Le frontend retrouve une correction quand la règle et le texte effectivement exporté concordent. Un champ d’action facultatif sur chaque `qa_report.checks[]` conserverait ce lien même si la formulation évolue. |
| Adresse publique de l’app (QR code, P10I) | Le QR code « Scan to open your app on your phone » est prêt mais ne s’affiche qu’avec un lien réel. L’export ne contient aucune adresse `*.goodbarber.app` : `run.run_settings.goodbarber_app_ref` vaut `null`, `goodbarber_capabilities.environment.app_ref` vaut `"GOODBARBER_APP_ID (.env)"` et `goodbarber_sync_plan.preview` vaut `null`. Ajouter au plan de synchronisation (ou au run) l’adresse publique de l’app, sans jeton, par exemple `goodbarber_sync_plan.app_public_url`. Un lien d’aperçu à jeton peut alimenter le QR en direct, jamais une fixture commitée. |
| Anciens rapports | Dans `scores_view`, traiter l’absence de `axis_scores` et renvoyer les valeurs historiquement enregistrées. La vue finale peut déjà relire le score global dans le rapport. |

## Fixture de champs absents

`run_01M9HGJ44ZN4MMS6C7B7A3K4HP` a un dernier événement `run_failed` et un export au statut `stopped`. Sa réponse `/scores` contient `available: false`. La fixture conserve ses 9 sources qualifiées (compte seulement, sans détail : pas de grille), ses 63 faits et ses contrastes mesurés. Le score de qualité affiche « Not calculated yet » ; l’accessibilité affiche les 3 contrastes mesurés avant l’interruption. La vue de développement indique que le run a été interrompu. Le lecteur ne lui ajoute aucun événement de réussite.
