# P06 — Run réel extraction + consolidation (Corsica Ferries)

```powershell
uv run python scripts/run_pipeline.py --url https://www.corsica-ferries.fr/ --name "Corsica Ferries" --location "Bastia, Corse" --profile demo --until consolidation
```

Run `run_01M9GA0VTEXK7F4JKR462GSTNJ` (2026-12-10). 19 documents : 15 pages officielles, 3 pages tierces et 1 jeu open data.

| Mesure | Valeur |
|---|---|
| Chunks créés / traités | 137 / 40 (budget demo `max_chunks_per_run` = 40, premier chunk de chaque document d'abord) |
| Faits vérifiés | 1 025 (sémantiques 938, avec citation retrouvée mot pour mot) |
| Citations rejetées | 80 (≈ 8 % : citation introuvable ⇒ fait écarté et compté) |
| Faits uniques après dédoublonnage | 846 (179 doublons rattachés, rien de supprimé) |
| Corroborés (≥ 2 sources) / périmés | 3 / 3 |
| Contradictions | 0 |
| Confiance moyenne | 0,70 |
| Familles | offerings 238, operations 186, locations 70, pricing 48, digital_features 45, content 44, digital_presence 38, languages 38, audiences 30, positioning 25… |
| Temps | extraction sémantique 160 s (40 appels, 6 en parallèle), consolidation 6 s |
| Coût | ≈ 0,08 $ (extraction sémantique) |

## Correctif de performance

L'extraction mécanique durait 131 s : la page HTML était re-normalisée pour chaque lien. Le résultat est maintenant mis en cache (`lru_cache`) : 3 s pour les 19 pages.

## Limites

- En demo, 97 chunks ne sont pas lus. Ils sont comptés par document dans `processing`. Le profil `full` en lit 200.
- Le rappel ≥ 0,8 est mesuré sur 3 pages annotées pour l'extraction **mécanique** (tests). Le rappel de l'extraction par LLM n'a pas de jeu annoté automatisé.
- Pertinence (labels `identity`, `mobile_goal`…) non attribuée à ce stade : elle reste à faire par les agents aval (P08).
