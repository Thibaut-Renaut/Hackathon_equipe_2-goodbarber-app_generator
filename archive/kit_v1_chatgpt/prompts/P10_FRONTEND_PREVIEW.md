# P10 — Frontend React et Live App Preview

## Mission
Construire le dashboard React et un renderer mobile alimenté exclusivement par AppBlueprint versionné.

## Stack
React, TypeScript, Vite, Tailwind, shadcn/ui, TanStack Query, Zustand.

## Écrans
- création de projet ;
- progression workflow (SSE) ;
- registre des sources et couverture ;
- Business DNA modulaire ;
- charte graphique et inventaire assets ;
- review/validation ;
- éditeur AppBlueprint ;
- preview mobile ;
- plan de synchronisation GoodBarber ;
- rapport QA.

## Live Preview
- renderer React générique ;
- composants basés sur les types de sections supportés par le blueprint ;
- navigation interactive ;
- responsive frame mobile ;
- thèmes basés sur design tokens ;
- données d'exemple clairement identifiées ;
- version draft / approved / synced ;
- toute modification crée une nouvelle version.

## Édition
- édition directe des champs autorisés ;
- demande de modification IA via endpoint séparé ;
- les patchs IA sont prévisualisés avant application ;
- pas de mutation silencieuse du blueprint ;
- TanStack Query pour données serveur, Zustand pour état d'édition local.

## SSE
Afficher les événements de workflow, gérer reconnexion et progression. Les actions utilisateur passent par REST.

## Acceptation
- renderer fonctionne avec fixture AppBlueprint ;
- changements de version visibles ;
- SSE résilient ;
- erreurs et états vides traités ;
- tests composants et parcours E2E essentiels.
