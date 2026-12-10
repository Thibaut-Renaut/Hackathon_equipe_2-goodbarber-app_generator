# Registre des décisions d'architecture

| ID | Décision | Statut | Motif |
|---|---|---|---|
| ADR-001 | React + TypeScript + Vite | Adopté | UI rapide et renderer partagé |
| ADR-002 | FastAPI + Python | Adopté | Services, intégrations et IA |
| ADR-003 | LangGraph | Adopté | Workflow contrôlé, checkpoint et human-in-the-loop |
| ADR-004 | Business DNA modulaire | Adopté | Sous-profils indépendants et évolutifs |
| ADR-005 | Extraction large puis sélection | Adopté | Limiter les pertes prématurées |
| ADR-006 | SQLite + fichiers locaux | Adopté | Simplicité locale pour le hackathon |
| ADR-007 | Qdrant et Redis différés | Adopté | Pas de besoin démontré au départ |
| ADR-008 | n8n écarté | Adopté | Orchestration déjà assurée par le backend/LangGraph |
| ADR-009 | Firecrawl principal, Crawl4AI fallback | À valider quotas | Éviter les crawlers redondants |
| ADR-010 | Template GoodBarber créé manuellement | Contrainte projet | API/MCP ne le génèrent pas dans le périmètre retenu |
| ADR-011 | Capability Registry GoodBarber | Adopté | N'utiliser que les outils réellement exposés |
| ADR-012 | React preview alimentée par AppBlueprint | Adopté | Une source de vérité produit |
| ADR-013 | Images existantes prioritaires | Adopté | Contrôle et rapidité ; génération non systématique |
| ADR-014 | LangSmith avec minimisation des données | Adopté | Observabilité sans fuite de secrets |
