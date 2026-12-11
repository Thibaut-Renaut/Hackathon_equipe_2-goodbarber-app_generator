# Contrat des événements attendu par le Studio (P10B, complété en P10C)

> Destinataires : équipe backend (P04 `runs.py`, EventBus de P02, nœuds P05–P12).
> Statut : **provisoire** (ADR-069). Rien ici ne modifie `schemas/workflow-event.schema.json` : ce document précise uniquement ce que le schéma laisse libre (format SSE et clés de `data`).
> Côté Studio : `frontend/src/api/events.ts` (flux), `frontend/src/features/run/` (lecture des clés), `frontend/src/api/endpoints.ts` (chemins).

## 1. Flux SSE

**Route** (P04) : `GET /api/runs/{run_id}/events`, `Content-Type: text/event-stream`.

**Une trame par événement** :

```
id: 42
data: {"schema_version":"2.0.0","run_id":"run_demo1","seq":42,"ts":"2026-12-10T09:03:10Z","type":"facts_extracted","node":"semantic_extraction","message":"9 faits extraits de la page d'accueil (1 citation rejetée)","artifact_ref":null,"data":{"document_id":"doc_home","facts":9,"quotes_rejected":1}}

```

- `id:` = `seq` de l'événement (monotone par run, sans trou : c'est ce que garantit l'EventBus).
- `data:` = le `workflow-event` complet en JSON, sur **une seule ligne**, valide contre le schéma.
- Pas de champ `event:` (le Studio écoute le type par défaut `message` ; le type métier est dans le JSON).
- Ordre d'envoi : `seq` croissant.

**Reprise** :

| Cas | Ce que le Studio envoie | Ce que le serveur renvoie |
|---|---|---|
| Première connexion | `GET /api/runs/{id}/events` | tout l'historique (seq ≥ 1), puis le direct |
| Reconnexion du Studio (délai croissant 1 s → 15 s, 10 tentatives) | `GET /api/runs/{id}/events?last_seq=N` | les événements de seq > N, puis le direct |
| Reconnexion native du navigateur | en-tête `Last-Event-ID: N` | idem ; si les deux sont présents, prendre le plus grand |

Correspondance avec P02 : `EventBus.subscribe(run_id, last_seq=N)` fait exactement cela.

**Fin de flux** : après `run_completed` ou `run_failed`, le serveur ferme la connexion. Le Studio ne se reconnecte pas. Un run déjà terminé rejoue tout son historique, puis le flux se ferme.

Le Studio tolère les doublons (seq déjà reçu = ignoré) et les trames illisibles (comptées, non affichées). Il n'affiche jamais un événement d'un autre `run_id`.

## 2. Clés de `data` lues par le Studio

Toutes les clés sont **facultatives** : une clé absente (ou d'un autre type) s'affiche « non communiqué ». Une valeur `null` signifie « inconnu » ; pour un coût, elle s'affiche « non calculé », jamais 0 (ADR-038).
Le schéma impose un `data` plat : uniquement des chaînes, nombres, booléens ou `null`. Pas de liste, pas d'objet, pas de document complet, pas de secret.

| Type d'événement | Clé | Type | Exemple | Usage dans le Studio |
|---|---|---|---|---|
| `run_started` | `project_id` | string | `"prj_demo"` | (information) |
| | `mode` | `"live"` \| `"replay"` | `"live"` | (information) |
| | `limits_profile` | `"demo"` \| `"full"` | `"demo"` | (information) |
| `node_started` | — | | | début de l'étape `node` (frise) |
| `node_completed` / `node_failed` | `duration_ms` | integer ≥ 0 | `40000` | durée de l'étape (sinon : `ts` de fin − `ts` de début) |
| | `llm_calls` | integer ≥ 0 | `12` | appels LLM de l'étape (détail de la frise) |
| | `cost_usd` | number ≥ 0 \| null | `0.02` / `null` | coût de l'étape |
| | `error_code` | string (code `agent-result`) | `"timeout"` | (`node_failed` ; information) |
| `source_discovered` | `source_id` | string `src_…` | `"src_homonym"` | identifiant ; le registre remplace ensuite la source de même id |
| | `url` | string | `"https://jardins-du-golfe-paris.example/"` | |
| | `domain` | string | `"jardins-du-golfe-paris.example"` | nom affiché à défaut de `display_name` |
| | `display_name` | string | `"Site officiel"` | nom affiché |
| | `source_type` | enum `source_type` du source-registry | `"open_data"` | groupe de la colonne Sources |
| | `discovery_method` | enum `discovery_method` | `"tavily"` | « trouvée via … » |
| | `status` | enum `status` du source-registry | `"rejected"` | badge ; `rejected` = liste des rejetées |
| | `officiality` | enum `officiality` | `"unknown"` | |
| | `relevance` | number 0–1 | `0.05` | pertinence |
| | `reason` | string | `"Homonyme situé à Paris, sans lien avec l'entité"` | motif (pertinence ou **rejet**) |
| `document_stored` | `document_id` | string `doc_…` | `"doc_home"` | compteur « documents collectés » |
| | `source_id` | string | `"src_site"` | |
| | `url` | string | `"https://…/chambres"` | |
| `facts_extracted` | `facts` | integer ≥ 0 | `9` | compteur « faits extraits » |
| | `quotes_rejected` | integer ≥ 0 | `1` | compteur « citations rejetées » |
| | `document_id` | string | `"doc_home"` | |
| `artifact_created` | *(pas de clé : `artifact_ref` obligatoire en pratique)* | | `artifact_ref: "source_registry:v1"` | le Studio ne lit un artefact **qu'après** cet événement, à la version annoncée. P10C : `asset_inventory` doit aussi être annoncé (le blueprint ne le référence pas) |
| `review_required` / `review_resolved` | `review_id` | string, identique sur les deux | `"rev_sync1"` | apparie demande et validation (sinon : même `node`, ordre FIFO) |
| `review_resolved` | `decision` | string (`approved`, `rejected`, `needs_changes`, `deferred`) | `"approved"` | détail de l'intervention |
| `cost_update` | `cost_usd` | number ≥ 0 \| null | `0.02` / `null` | coût **cumulé du run** (provisoire) |
| | `llm_calls` | integer ≥ 0 | `20` | appels LLM cumulés |
| | `input_tokens` | integer ≥ 0 | `60000` | tokens d'entrée cumulés |
| | `output_tokens` | integer ≥ 0 | `15000` | tokens de sortie cumulés |
| `sync_operation` | `operation_id`, `action`, `status` | string | `"op_1"`, `"create"`, `"verified"` | (information ; P10C / P11) |
| `preview_updated` | `preview_url` | string, **https** uniquement | `"https://…"` | active l'onglet « App GoodBarber » ; lien « Ouvrir dans GoodBarber » (jamais affiché en clair) |
| | *`artifact_ref` (hors `data`, facultatif)* | `goodbarber_sync_plan:vN` | `"goodbarber_sync_plan:v2"` | version du plan qui porte `preview.screenshot_paths` ; sinon, dernier plan annoncé |
| `warning` | `code` | string | `"coverage_gap"` | (information) |
| `decision_explained`, `run_completed`, `run_failed` | — | | | le `message` est affiché tel quel |

Champs hors `data` également utilisés : `message` (affiché tel quel, ≤ 500 caractères, rédigé pour un humain : « J'écarte X car… »), `node` (nom d'étape de la frise) et `artifact_ref` (lien « preuve » dans le fil).

## 3. Ce qui s'affiche quand une information manque

| Information absente | Affichage |
|---|---|
| clé de `data` absente ou de mauvais type | « non communiqué » |
| `cost_usd: null` (événement ou run-metrics) | « non calculé » |
| aucun `cost_update` reçu | coût « non communiqué » |
| `duration_ms` absent | durée calculée à partir des `ts` ; si le début est inconnu : « non communiqué » |
| `source_discovered` sans `source_type` | groupe « Type non communiqué » |
| pas encore de `source_registry` | sources issues des événements, couverture marquée « provisoire » |
| pas encore de `run_metrics` | temps et coût marqués « provisoire · en direct » |

Quand l'artefact `run_metrics` est annoncé (`artifact_created`), ses valeurs font foi pour les durées et les coûts. L'attente humaine totale est la somme de `steps[].human_wait_ms`, car le schéma n'a pas de total.

## 4. Autres routes lues par le Studio (provisoires, `endpoints.ts`)

- `GET /api/projects/{project_id}/artifacts/{type}/latest`
- `GET /api/projects/{project_id}/artifacts/{type}/v{n}` : version exacte, nouvelle en P10B (ouverture d'une preuve, lecture du registre et des métriques annoncés)
- `GET /api/runs/{run_id}/events/history`
- `GET /api/projects/{project_id}/assets/{asset_id}` : fichier d'un asset téléchargé (`local_path`), images et polices de l'aperçu conçu (P10C) ; type MIME du fichier ; 404 si non téléchargé ; jamais un renvoi vers `source_url`
- `GET /api/projects/{project_id}/artifacts/goodbarber_sync_plan/v{n}/screenshots/{i}` : capture n° `i` (0…n-1) de `preview.screenshot_paths` (P10C)
- `GET /api/projects/{project_id}/facts/{fact_id}` : un `knowledge-fact`, pour ouvrir une preuve `fact_*` (P10C)
- `POST /api/projects` : saisie du projet (P10D, voir §5)
- `POST /api/runs` : lancement d'un run (P10D, voir §5)
- `POST /api/runs/{run_id}/approve` : validation humaine de la revue (P10D, voir §5)

## 5. Saisie du projet (parcours client `/generate`, P10D)

> Côté front : `frontend/src/features/create/intake.ts` (construction et validation), `frontend/src/api/runs.ts` (appels). Routes **provisoires** reprises de P04, à confirmer par le backend.

1. `POST /api/projects` — corps : un `project-intake` **sans** `project_id` ni `created_at` (le service les attribue). Réponse attendue : `{ "project_id": "prj_…" }`.
2. `POST /api/runs` — corps : `{ "project_id": "prj_…" }`. Réponse attendue : `{ "run_id": "run_…" }`. Le front ouvre ensuite le flux SSE du §1.
3. `POST /api/runs/{run_id}/approve` — corps : `{ "review_id": "…" }` (id lu dans `data.review_id` de `review_required`) ou `{}` si l'id est absent. Seul appel d'écriture après le lancement ; il est isolé dans `approveReview()` pour passer à `/decisions` (P11) en ne changeant que cette fonction.

Contenu du corps de `POST /api/projects` :

| Champ | Valeur envoyée |
|---|---|
| `name` | nom saisi, s'il existe |
| `description` | description saisie, **obligatoire** depuis P10G (20 à 4000 caractères, espaces de bord retirés) |
| `urls` | **convention : `urls[0]` = site web du client s'il l'a fourni**, puis les « Other references » dans l'ordre de saisie ; `https://` ajouté si le schéma manque, doublons retirés, 20 au plus |
| `references` | non envoyé |
| `mode` | `live` |
| `autonomy` | `review_before_sync` |
| `limits_profile` | `demo` |

Formulaire valide = au moins un nom ou une URL (règle du schéma) **et une description** d'au moins 20 caractères (P10G : le sujet du hackathon la compte parmi les entrées du client ; le formulaire demande aussi le nom à sa première étape). Le backend peut donc compter sur une `description` non vide venant de `/generate`, sans la rendre obligatoire dans le schéma. Le backend ne doit pas supposer qu'un site web est présent : sans site, `urls` ne contient que des références (ou rien si seul le nom est fourni).

Erreurs : un 404 au lancement affiche « Automatic generation is not available yet on this server. » ; les autres erreurs, un message générique avec « Try again ».

## 6. Assemblage en direct (`/generate`, P10F)

Le téléphone de la génération s'assemble **uniquement** avec ce qui est déjà au contrat (aucune nouvelle clé lue) :

| Élément montré | Source |
|---|---|
| Cartes de sources (6 au plus, rejetées exclues) | `source_discovered` (`domain`, `url`, `status`, `source_type`), puis `source_registry` annoncé (type, statut) |
| Pastilles, couleurs et police du téléphone | `brand_design.mobile_theme` annoncé, puis `app_blueprint.theme` (même résolution que le BlueprintPhone) |
| Logo du header | `app_blueprint.app_identity.logo_asset_ref`, sinon `brand_design.logos.primary_logo_ref` → `asset_inventory` (téléchargé, réutilisable), servi par `GET /api/projects/{id}/assets/{asset_id}` ; `alt` = `detection_context.alt` |
| Phrase d'accueil | `app_blueprint.home.headline` (guillemets si `headline_origin = existing`) |
| Rubriques | `app_blueprint.navigation.items` (ordre), sinon `sections` |
| Indicateur GoodBarber | `sync_operation` avec `status: verified`, dédoublonnées par `operation_id` |

Donnée absente (artefact non annoncé ou non servi, logo en erreur) : l'élément n'est pas affiché, sans emplacement vide.

### Prévenir par e-mail (non disponible)

« We'll email you when it's ready » est prévu derrière `CLIENT_CAPABILITIES.emailWhenReady` (`features/create/capabilities.ts`), **désactivé** : aucun champ e-mail n'est affiché tant que le backend n'envoie rien. Pour l'activer, le front aurait besoin de :

- une route `POST /api/runs/{run_id}/notify` avec `{ "email": "<adresse>" }` → `202` (ou `409` si le run est déjà terminé), l'adresse n'étant ni journalisée ni copiée dans les événements ou les artefacts ;
- un événement `notification_scheduled` (puis `notification_sent` / `notification_failed`) avec `data: { channel: "email" }` sans l'adresse, pour confirmer au client que l'envoi est bien prévu ;
- une capacité annoncée par le backend (par exemple `GET /api/health` → `features.email_notifications: true`) pour que le front n'affiche le champ que si l'envoi existe.

Préparé côté front en P10I (`components/create/NotifyEmail.tsx`) : sous le texte de la scène, pendant la génération seulement. **Mode Exemples : toujours affiché, envoi simulé** (aucun appel réseau, aucune adresse gardée ; confirmation « Done, we'll email you when it's ready. »). **Mode API : masqué** tant que `emailWhenReady` est faux. Appel prévu `POST /api/runs/{run_id}/notify` (`api/runs.ts` → `requestReadyEmail`), corps `{ "email": "<adresse>" }`, format vérifié côté front (le backend reste juge). Réponses attendues :

| Code | Sens | Affichage |
|---|---|---|
| `202` | envoi prévu | « Sent. We'll email you when your app is ready. » |
| `409` | run déjà terminé | message d'erreur générique (le client voit déjà l'app) |
| `422` | adresse refusée | message d'erreur générique |

Vérification du rendu en développement seulement : `/generate?capabilities=email` (envoi simulé, aucun appel réseau).

## 7. Logs simplifiés et silences du backend (`/generate`, P10I)

Sous la phrase de la scène, une ligne courte par événement réel (`features/create/liveLog.ts`) ; quand rien n'arrive, l'étape en cours et son chronomètre (« Organizing your content · 2:41 »), calculé depuis le `ts` de son `node_started`. Aucune ligne n'est ajoutée pendant un silence.

Clés de `data` lues en plus de la section 2 : `sync_operation.data.tool` et `.target` (`section_id` pour `content.add_section`), `facts_extracted.data.unique_facts` (consolidation), `decision_explained.data.create|update|manual` (sync_planner), `decision_explained.data.readiness_score` (qa). Absentes : la ligne est plus générale (« Creating a section ») ou omise.

### Silences mesurés (run `run_01M9HMQHMJ48TJR9QY55AD362T`, `data/imports/events.json`)

| Étape (`node`) | Nom affiché | Durée sans aucun événement |
|---|---|---|
| `app_architect` | Designing your app | **194 s** (`node_started` → `decision_explained`) |
| `content_architecture` | Organizing your content | **164 s** |
| `semantic_extraction` | Extracting the details | **129 s**, puis 24 `facts_extracted` en 2 s (émis à la fin, pas au fil de l'eau) |
| `business_dna` | Understanding your business | 49 s |
| `gap_filler` | Filling the gaps | 42 s |
| `mobile_strategy` | Planning your app | 41 s |
| `goodbarber_sync` | Building it in GoodBarber | 31 s, 32 s, 26 s (trois fois, entre deux `sync_operation`) |
| `source_discovery` | Looking for you online | 29 s, puis 12 `source_discovered` en 0,1 s |
| `crawl` | Reading your pages | 28 s, puis 10 `document_stored` en 0,1 s |

(`sync_approval` : 131 s, attente du client, pas un silence du backend.) Au total, environ 12 minutes du run se passent sans événement.

### Événements de progression demandés au backend

Sans nouveau type si possible (types existants, `data` enrichi) ; le front les traduit en lignes courtes :

1. **Par page lue** (`crawl`, `source_discovery`) : émettre `document_stored` / `source_discovered` au moment où chaque page ou source est obtenue, pas en lot à la fin.
2. **Par lot d'extraction** (`semantic_extraction`) : un `facts_extracted` par document **dès qu'il est traité** (`data: { document_id, facts }`), au lieu des 24 événements émis ensemble après 129 s.
3. **Par appel IA** (`business_dna`, `mobile_strategy`, `content_architecture`, `app_architect`, `gap_filler`) : un événement au début et à la fin de chaque appel, par exemple `decision_explained` (ou un futur type `llm_call`) avec `data: { phase: "started" | "completed", step: "<sous-étape>", index, total }` — jamais de prompt, de contenu ni de secret. Avec `index/total`, le front afficherait « Designing your app · 2 of 4 ».
4. **Par sous-étape longue** d'`app_architect` et `content_architecture` (194 s et 164 s) : au moins un événement intermédiaire (plan des rubriques choisi, contenus rédigés par rubrique).
5. **`goodbarber_sync`** : un événement au démarrage de chaque opération lente (`sync_operation` avec `status: "running"`), pour expliquer les attentes de 30 s.
