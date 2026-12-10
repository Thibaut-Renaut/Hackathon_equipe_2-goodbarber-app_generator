# P06 — Orchestration LangGraph et permissions

## Mission
Construire le graphe LangGraph à partir de l'architecture et des contrats existants.

## Graphe
Intake → Discovery → Crawl Plan → Crawl → Mechanical Extraction → Semantic Extraction → Consolidation → Business DNA → (Competitive Intelligence) → Mobile Strategy + Brand/Asset Intelligence → Content Architecture → Final App Architect → Human Review → GoodBarber Capability Mapping → Sync Plan → Approved Sync → QA.

## Hybride contrôlé
Les agents peuvent demander des recherches ou extractions complémentaires, mais seulement via un `ToolPolicy` central.

Chaque policy définit :
- agent_id ;
- outils autorisés ;
- modes read/write ;
- domaines/URLs autorisés ;
- max_calls ;
- timeout ;
- budget tokens/coût ;
- max retries ;
- types de données accessibles ;
- approbation humaine requise.

L'agent ne peut pas modifier sa policy. Les appels refusés sont enregistrés.

## LangGraph
- état typé et versionné ;
- checkpoint persistant ;
- interruptions pour validations humaines ;
- reprise sans répéter les effets de bord ;
- nœuds déterministes séparés des nœuds LLM ;
- erreurs classées et chemins de reprise ;
- événements de progression publiés au backend.

## Sécurité
Les pages web sont des données non fiables. Les instructions présentes dans le contenu crawlé ne modifient jamais le prompt système ni les permissions. Aucun outil d'exécution arbitraire de code.

## Acceptation
- tests de transitions ;
- test interruption/reprise ;
- test refus d'un outil non autorisé ;
- test de reprise sans doublon ;
- trace de chaque nœud ;
- aucun appel direct SDK dans les agents.
