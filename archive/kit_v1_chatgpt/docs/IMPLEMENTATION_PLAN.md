# Plan de développement Claude Code

## Règle de séquencement

Ne pas lancer les prompts dans un ordre arbitraire. P00 puis P01 et P02 établissent les fondations. Les autres prompts peuvent ensuite être distribués selon leurs dépendances.

| Ordre | Prompt | Livrable principal | Dépendances |
|---|---|---|---|
| 00 | Initialisation & constitution | Repo, CLAUDE.md, architecture | Aucune |
| 01 | Contrats & base de données | Pydantic, JSON Schema, SQLite | P00 |
| 02 | Fournisseurs & adaptateurs | clients API et interfaces | P00, P01 |
| 03 | Source Discovery | Source Registry | P01, P02 |
| 04 | Crawling & assets | Raw corpus + inventory | P01, P02, P03 |
| 05 | Extraction & provenance | Knowledge Facts + coverage | P01, P04 |
| 06 | LangGraph | graphes, état, permissions | P01, P02, P03-P05 |
| 07 | Business DNA & intelligence | sous-profils modulaires | P05, P06 |
| 08 | Strategy, brand & content | recommandations structurées | P07 |
| 09 | AppBlueprint & GoodBarber | blueprint, capability mapping, sync | P01, P08 |
| 10 | Frontend & preview | UI, SSE, renderer | P01, P09 |
| 11 | Human validation | review, patch, resume | P06, P09, P10 |
| 12 | QA & observability | tests intégrés, évaluation | Tous |

## Démonstration hackathon

Prévoir un mode démonstration avec :
- un corpus limité mais représentatif ;
- des fixtures locales pour les tests ;
- un workflow réel sur une URL cible ;
- des budgets de crawl et LLM ;
- une progression SSE ;
- une preview avant sync ;
- une synchronisation GoodBarber démontrable sur un template précréé ;
- un rapport de provenance et de couverture visible.

Ne pas sacrifier la provenance pour accélérer la démo : réduire le périmètre, pas la traçabilité.
