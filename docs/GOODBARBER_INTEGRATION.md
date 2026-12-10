# Intégration GoodBarber

## 1. Ce qu'on sait / ce qu'on ne sait pas

| Point | Statut |
|---|---|
| Le template initial est créé à la main dans le back-office | **Contrainte projet** (ADR-010) |
| Accès et documentation GoodBarber fournis par les organisateurs | Annoncé dans le sujet |
| Existence d'un serveur MCP et d'API (Builder/Content…) | **Vérifié** (P01) : Builder API + MCP OAuth, voir `docs/GOODBARBER_FINDINGS.md` |
| Liste exacte des outils, arguments, permissions, effets | **Inconnue** : produit du spike P01 |
| Possibilité de modifier couleurs/polices/icône par API/MCP | **Oui** pour couleurs, polices, header, nom (Builder API) ; icône non testée |
| Types de rubriques créables et contenus remplissables | Rubriques : 32 types (Builder API) ; contenus : articles et lieux via MCP (à tester) |
| URL de prévisualisation intégrable (iframe) ou non | **Inconnue** |

Tant qu'une ligne est « inconnue », aucun code ne doit la supposer.

## 2. Spike P01 (H0–H4) — à faire avant tout le reste

1. Créer le template de départ à la main ; noter chaque étape et sa durée (c'est l'intervention humaine à présenter).
2. Se connecter au MCP (et/ou API) avec les accès fournis ; **dumper le catalogue brut** (`tools/list` ou doc) dans `data/goodbarber/catalog_raw.json`.
3. Pour chaque outil pertinent : lire description + `input_schema`, classer (read/create/update/delete/publish), noter l'objet ciblé.
4. Tester **en vrai** sur le template, dans cet ordre : lire l'app → lire les rubriques → créer une rubrique → ajouter un contenu (article/lieu/événement selon ce qui existe) → modifier un réglage de design (couleur) → relire pour vérifier → ouvrir la prévisualisation. Conserver chaque réponse dans `data/goodbarber/tests/`.
5. Remplir `goodbarber-capabilities` (v1) : capacités, `section_type_support` (pour chaque `SectionType` interne : direct / approximate / manual_required / unsupported), `theme_support`, `manual_constraints`.
6. Écrire `docs/GOODBARBER_FINDINGS.md` : ce qui marche, ce qui ne marche pas, limites de quotas, pièges, format des identifiants, et la liste des **actions manuelles** restantes avec leur durée.
7. **Point d'arrêt équipe** : ajuster si besoin l'enum `SectionType`, le `mobile_theme` et le périmètre de la démo selon ce qui est réellement possible.

## 3. Capability Registry

Schéma : `schemas/goodbarber-capabilities.schema.json`. Règles :
- `tool_name` et `input_schema` copiés du catalogue réel ; le dump brut est conservé comme preuve (`raw_catalog_path`).
- `allowed_in_sync = false` pour delete/publish et pour tout ce qui n'a pas été testé.
- `section_type_support` et `theme_support` sont la passerelle entre le blueprint interne et GoodBarber ; ils sont donnés à l'`app_architect` pour qu'il choisisse des rubriques réalisables (avec `fallback_section_types`).

## 4. Du blueprint au plan de synchronisation

1. `SyncPlanner` lit l'état distant (snapshot) pour éviter les doublons.
2. Règles déterministes d'abord (mapping direct via `section_type_support`), agent `sync_mapper` pour les cas approximatifs et pour proposer les arguments (`arguments_json`).
3. Chaque opération est validée contre l'`input_schema` de la capacité ; invalide ⇒ rejetée (jamais corrigée en silence).
4. Clé d'idempotence par opération (`<project>:<element>:<action>`) ; lookup par clé naturelle avant création.
5. Sortie : `goodbarber-sync-plan` (statut `dry_run_ok`) + diff lisible (créations, mises à jour, actions manuelles).

## 5. Exécution

- Uniquement après `validation-decision` humaine `approved` (le schéma impose `approval` dès `approved`).
- Exécution dans l'ordre, dépendances respectées ; chaque réponse conservée ; `remote_id_map` mis à jour.
- Relecture après chaque écriture ; état ambigu ⇒ arrêt (`aborted_ambiguous_state`) et message clair.
- Jamais de suppression ni de publication automatique.
- Capture de la prévisualisation après la sync (Playwright) pour le Studio et le rapport.

## 6. Checklist manuelle générée

Le plan produit `manual_checklist` : tout ce qui n'est pas automatisable (template, réglages non exposés, icônes, publication). Chaque tâche a une durée estimée ; le total est affiché dans le rapport final (« intervention humaine limitée et explicitée »).

## 7. Prévisualisation

L'aperçu léger du Studio montre l'intention ; la preuve finale est la prévisualisation GoodBarber réelle. Les écarts entre les deux sont listés par le QA.
