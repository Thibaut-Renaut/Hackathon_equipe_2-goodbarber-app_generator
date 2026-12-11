# Données du récapitulatif de génération

Le run Corsica Ferries `run_01M9HMQHMJ48TJR9QY55AD362T` est terminé. L’inventaire repose sur son export, sa réponse `/scores` et ses 176 événements. Les chemins commençant par `artifacts` partent de la racine de l’export.

## Champs vérifiés

| Information | Champ et valeur dans le run |
|---|---|
| Qualité | `/scores.readiness_score` et `artifacts.qa_report.readiness_score` valent **93,5/100**. La QA pondère les contrôles exécutés par sévérité et accorde un demi-crédit aux avertissements. |
| Axes | `/scores.axes[].score` et `artifacts.qa_report.axis_scores[].score` donnent identité visuelle 100, structure 70, contenu 100, fiabilité 92,9 et navigation 100. |
| Accessibilité | Score global absent. `brand_design.mobile_theme.contrast_checks[]` contient `foreground`, `background`, `ratio` et `passes_aa`. Les ratios de la charte sont 12,87, 10,64 et 10,64. Les trois paires passent AA. |
| Anomalies QA | `artifacts.qa_report.checks[]` contient un échec lié à **Accueil** et un avertissement sur les horaires. `related_refs[]` relie le premier à `artifacts.app_blueprint.sections[].section_id`. `blocking_issues[]` et `recommended_actions[]` fournissent les textes enregistrés. |
| Décisions | `artifacts.final_decision_package.human_decisions_required[]` contient six décisions, dont trois avec `blocking: true`. `topic` indique l’action, `related_refs[]` sa portée. Cinq questions figurent dans `unresolved_questions[]`. La demande historique `review_required` du plan de sync a son `review_resolved`. |
| Origines et lacunes | `artifacts.content_package.items[]` contient six propositions avec `origin_type: generated_proposal` et `status: needs_review`, rattachées à FAQ et Contact par `sections[].content_refs[]`. `app_blueprint.home.headline_origin` vaut `adapted`. Huit lacunes et quatre questions figurent dans `artifacts.business_dna.gaps[]` et `questions_for_user[]`, dont les horaires toujours manquants après la recherche ciblée. Neuf lacunes de contenu ont une `description` et une `proposed_action` dans `artifacts.content_package.gaps[]`. |
| Actions manuelles | `artifacts.goodbarber_sync_plan.manual_checklist[]` contient une tâche ouverte (`done: false`) pour passer le bloc Photos de l’accueil en carrousel. Aucune tâche de publication générale, de publication de brouillons ou de téléversement du logo n’est inscrite dans cette checklist. |
| Couverture | `artifacts.source_registry.coverage.qualified` vaut 12 sur 29 sources découvertes. `artifacts.qa_report.coverage_summary` compte 1 047 faits, 18 documents et 83 médias. |
| Rubriques et opérations | `artifacts.app_blueprint.sections[]` contient sept rubriques conçues. Parmi les 47 entrées de `artifacts.goodbarber_sync_plan.operations[]`, six créations `content.add_section` portent une cible distincte. Les 47 opérations sont `verified`, zéro `failed` et zéro `skipped`. |
| Temps et coût | `artifacts.run_metrics.totals.duration_ms` vaut 1 008 139 ms, soit 16 min 48 s à la seconde près. `cost_usd` vaut `null`. `cost_breakdown["llm:gpt-6-luna"]` vaut 0,183059 USD pour ce poste. |
| Aperçu et rapport | `artifacts.goodbarber_sync_plan.preview` vaut `null`. L’événement `preview_updated.data.screenshots` vaut 2. Le contrôle `preview.captured` contient deux références relatives dans `related_refs[]`. L’import contient les JSON, sans images ni fichier Markdown. |

## Données à fournir côté génération

| Manque | Évolution proposée à l’équipe backend |
|---|---|
| Score global d’accessibilité | Au nœud QA, auditer l’app rendue, définir les critères couverts, les écrans audités et une méthode de notation versionnée. Publier dans `qa_report.accessibility` le score nullable, le périmètre et les résultats des contrôles. Renvoyer ces données dans `/scores`. Conserver les contrastes de la charte séparément. |
| Coût total | Au nœud `report`, renseigner `run_metrics.totals.cost_usd` quand chaque poste facturable a un prix connu. Si le total reste indéterminé, préciser quels postes manquent. |
| Aperçu utilisable après le run | Au nœud QA, rattacher les captures à une référence servie par l’API, par exemple une nouvelle version du plan avec `preview.screenshot_paths[]`. Pour rouvrir l’aperçu, fournir un lien temporaire à la demande. Les fixtures et l’export partageable restent sans jeton. |
| État de publication et actions associées | Si une intervention est nécessaire, la confirmer par lecture GoodBarber puis l’inscrire dans `goodbarber_sync_plan.manual_checklist[]` avec sa cible et son état. Le run actuel permet seulement d’afficher les tâches consignées. |
| Lien entre anomalie et correction | La QA fournit une liste globale de recommandations. Pour associer une correction à la bonne ligne sans rapprochement textuel, fournir une action facultative sur chaque `qa_report.checks[]`. |
| Anciens rapports | Dans `scores_view`, traiter l’absence de `axis_scores` et renvoyer les valeurs historiquement enregistrées. La vue finale peut déjà relire le score global dans le rapport. |

## Fixture de champs absents

`run_01M9HGJ44ZN4MMS6C7B7A3K4HP` a un dernier événement `run_failed` et un export au statut `stopped`. Sa réponse `/scores` contient `available: false`. La fixture conserve ses 9 sources qualifiées, ses 63 faits et ses contrastes mesurés. Les deux scores affichent « Not calculated yet ». La vue de développement indique que le run a été interrompu. Le lecteur ne lui ajoute aucun événement de réussite.
