# P05 — Run réel découverte + open data + crawl (Corsica Ferries)

Commande :

```powershell
uv run python scripts/run_pipeline.py --url https://www.corsica-ferries.fr/ --name "Corsica Ferries" --location "Bastia, Corse" --profile demo --until crawl
```

Run `run_01M9G6PD8ZVE0X2Q1YVFGHYQ4X`, projet `prj_01M9G6PD71J3D4HR9FPGRTBKDZ` (2026-12-10).

## Critères d'acceptation

| Critère | Résultat |
|---|---|
| Site officiel qualifié | `corsica-ferries.fr`, `confirmed_official` (URL fournie), 15 pages collectées |
| ≥ 1 source tierce qualifiée | 11 qualifiées : Facebook, X, Instagram (`likely_official`, lien depuis le site), TripAdvisor, Trustpilot, Corse Net Infos (presse), CCI port de Bastia, Office de tourisme de Bastia, Visit Corsica… ; 4 pages tierces collectées |
| ≥ 1 jeu open data qualifié | « GTFS - Programme des rotations Corsica Ferries » (data.corsica, Licence Ouverte 2.0), 60 lignes → document `open_data_record` |
| Coverage lisible | `discovered 29 / qualified 12 / rejected 17 / crawled 6 / failed 1`, 8 requêtes, aucun type manquant, 3 requêtes suggérées |
| Homonymes | CORSICA linea, Cors'Express : rejetés avec motif |
| Aucune requête réseau privé | Toutes les URL passent par la policy et `UrlSafety` |
| Temps par nœud mesuré | découverte 26 s, plan 2 s, crawl 75 s (`cost_state.json`) |

Contribution des fournisseurs : Exa 20 résultats (dont 17 trouvés par lui seul), Tavily 19 (16 seul).
Coût LLM de la qualification : environ 0,002 $.

## Limites

- Firecrawl limite le débit (429, 13 req/min sur le plan actuel) : 1 source tierce (Visit Corsica) en échec. Le motif est gardé et le run continue.
- Deux jeux « Noms de domaine .corsica » remontent par la recherche texte. Ils sont écartés par le plafond de sources, pas par une règle.
- Les réseaux sociaux ne sont pas collectés en priorité (plafond de 5 pages tierces). Quand ils le sont, seules les métadonnées Open Graph sont gardées.
- Pas de Crawl4AI : c'est une dépendance à valider. Pas de secours Playwright pour les tiers.

## Sans site web, avec plateformes exclues

```powershell
uv run python scripts/run_pipeline.py --name "Corsica Ferries" --location "Bastia, Corse" --profile demo --until crawl --exclude youtube.com,x.com,twitter.com
```

- Le site corsica-ferries.fr est retrouvé par la recherche et désigné `likely_official`. La règle est que son domaine contient le nom de l'entité.
- Aucun résultat YouTube ni X.
- Résultat : 28 sources découvertes, 12 qualifiées, 7 collectées ; découverte en 22 s, crawl en 88 s.
