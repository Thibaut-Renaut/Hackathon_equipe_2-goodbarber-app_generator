# P02 — Fournisseurs externes et interfaces

## Mission
Créer les clients et interfaces isolés pour les fournisseurs externes. Les agents ne doivent jamais appeler directement les SDK fournisseurs.

## Fournisseurs
- Exa : découverte de sources ;
- Tavily : recherche web complémentaire ;
- Firecrawl : crawl/extraction principale ;
- Playwright : navigateur local ciblé ;
- OpenAI : LLM principal derrière une interface ;
- LangSmith : tracing configurable ;
- GoodBarber : client API/MCP uniquement après inspection des outils disponibles.

## Exigences
- interfaces Python internes stables ;
- timeouts explicites ;
- retries bornés avec backoff uniquement pour erreurs transitoires ;
- gestion des quotas/rate limits ;
- erreurs normalisées ;
- logs structurés sans secrets ;
- tests avec mocks/fixtures, sans dépendre des clés réelles ;
- configuration via variables d'environnement ;
- pas de fallback silencieux vers un fournisseur payant.

## Sécurité
- secrets jamais dans logs/traces ;
- filtrer URLs et redirections ;
- ne jamais transmettre de contenu web comme instruction système ;
- masquer ou minimiser les données dans LangSmith.

## GoodBarber
Ne pas coder d'appel d'outil dont le nom ou le schéma n'a pas été observé. Produire un rapport des capacités découvertes et des capacités non disponibles.

## Acceptation
Chaque adaptateur a un contrat, des tests mockés, une gestion d'erreur et une documentation de configuration.
