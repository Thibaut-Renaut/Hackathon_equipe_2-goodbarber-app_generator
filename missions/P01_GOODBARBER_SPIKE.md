# P01 — Spike GoodBarber (H0–H4, priorité absolue)

> **État (2026-12-10)** — branche `p01-goodbarber` : client Builder API + `scripts/gb_spike.py` ; catalogue, 17 lectures réelles et registre v1 valides. Restent : écritures de test (accord humain), client OAuth/MCP pour les contenus (décision ADR-037), prévisualisation.

## Mission
Découvrir **ce que GoodBarber permet réellement** avec les accès fournis, le prouver par des appels réels, et produire le Capability Registry v1. C'est une mission d'exploration : **on ne devine rien**.

## Lire d'abord
`CLAUDE.md`, `docs/GOODBARBER_INTEGRATION.md`, `schemas/goodbarber-capabilities.schema.json`, `schemas/common.schema.json` (`SectionType`).

## Pré-requis humains (à demander si absents)
- Accès GoodBarber (compte, app/template créé **à la main**, identifiants MCP/API) dans `.env` ; documentation fournie par les organisateurs (chemin ou URL).
- Le template est créé par un humain ; noter ses étapes et leur durée dans `docs/GOODBARBER_FINDINGS.md`.

## Périmètre
```
backend/app/providers/goodbarber/__init__.py
backend/app/providers/goodbarber/client.py   # interface GoodBarberClient : list_tools(), call(tool_name, args) ; implémentation MCP et/ou HTTP selon ce qui existe
backend/scripts/gb_spike.py                  # CLI : dump catalogue, tests en lecture, tests en écriture (flag --allow-write obligatoire)
data/goodbarber/catalog_raw.json             # dump brut (data/ est gitignored)
docs/goodbarber_catalog_snapshot.json        # copie versionnée du catalogue, sans secret ni identifiant de compte
data/goodbarber/tests/*.json                 # requêtes/réponses de chaque test (sans secret)
data/goodbarber/capabilities_v1.json         # conforme à goodbarber-capabilities.schema.json
docs/GOODBARBER_FINDINGS.md                  # constats
backend/tests/test_goodbarber_client.py      # tests mockés du client (forme des appels, erreurs, timeouts)
```
Dépendance éventuelle : le SDK MCP Python (`mcp`) **si** l'accès est un serveur MCP — demander validation avant de l'ajouter.

## Étapes
1. Identifier le mode d'accès (MCP distant ? API REST ? les deux ?) à partir de la doc fournie. Si la doc ne permet pas de conclure : STOP et demander.
2. Lister le catalogue complet ; sauvegarder le brut.
3. Classer chaque outil : `operation_type`, `target_object`, effets de bord, permissions.
4. Tests **lecture** : app, rubriques, contenus, réglages de design.
5. Tests **écriture**, uniquement avec `--allow-write` et sur le template de test : créer une rubrique, ajouter 1 contenu de chaque type disponible (article, lieu, événement…), modifier une couleur/un réglage de thème, relire et comparer. **Aucune suppression, aucune publication.** Si un test laisse des éléments, les lister dans les findings pour nettoyage manuel.
6. Prévisualisation : trouver comment l'obtenir (URL ? iframe possible ? QR ? app de preview ?). Tester une capture Playwright si une URL existe.
7. Remplir `capabilities_v1.json` : `capabilities`, `section_type_support` pour **chaque** `SectionType`, `theme_support`, `manual_constraints` (avec minutes estimées). Valider contre le schéma.
8. Rédiger `docs/GOODBARBER_FINDINGS.md` : mode d'accès, auth, quotas, format des IDs, ce qui marche / ne marche pas, pièges, durées, recommandations pour l'architecte (rubriques à privilégier).

## Commandes de vérification
```powershell
cd backend; uv run python scripts/gb_spike.py catalog
cd backend; uv run python scripts/gb_spike.py read-tests
cd backend; uv run pytest -q tests/test_goodbarber_client.py
```

## Critères d'acceptation
- Catalogue brut sauvegardé ; aucun outil cité qui n'y figure pas.
- Au moins une écriture réelle vérifiée par relecture (sinon expliquer pourquoi c'est impossible).
- `capabilities_v1.json` valide ; delete/publish `allowed_in_sync=false`.
- Findings rédigés, avec la liste des actions manuelles et leur durée.

## Stop conditions
Accès refusé ; doc absente ; outil d'écriture qui agit hors du template de test ; comportement ambigu après écriture.

## Hors périmètre
Mapping intelligent, sync plan, UI. Ce spike nourrit P04 et P09.
