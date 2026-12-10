# P04 — Crawling et Digital Asset Intelligence

## Mission
Collecter les documents et médias accessibles depuis le Source Registry, puis produire un corpus brut et un inventaire média.

## Outils
Firecrawl principal ; Playwright pour rendu/capture ciblés ; BeautifulSoup pour HTML ; tinycss2 pour CSS ; Pillow et ImageHash pour médias ; Crawl4AI en fallback explicite uniquement.

## Collecte documentaire
- pages HTML pertinentes ;
- métadonnées, Open Graph, JSON-LD, microdata ;
- titres, headings, paragraphes, listes, tableaux, liens ;
- URL canonique, redirections, statut HTTP, langue ;
- dates, auteurs et métadonnées disponibles ;
- PDF et documents accessibles autorisés ;
- captures d'écran représentatives.

## Extraction de charte graphique complète
Inventorier et conserver les preuves pour :
- logo principal, variantes, versions monochromes, favicon, SVG, formats raster ;
- polices déclarées, sources, poids, fallbacks ;
- palette et rôles des couleurs ;
- tailles/graisses/line-height typographiques ;
- spacing, grille, conteneurs, breakpoints ;
- boutons, cartes, bordures, rayons, ombres ;
- fonds, icônes, séparateurs ;
- styles photographiques, ratios et règles de recadrage ;
- états hover/focus/disabled si observables ;
- captures desktop/mobile.

Distinguer :
- CSS déclaré ;
- valeur calculée via navigateur ;
- observation visuelle ;
- inférence vision.

## Inventaire médias
Pour chaque asset : URL source, document parent, type, mime, dimensions, taille, alt, filename, hash, groupe de doublons, labels sémantiques, statut de réutilisation, attribution et usages possibles.

## Vision
Ne pas analyser toutes les images avec un LLM. Utiliser métadonnées et contexte d'abord ; vision sur cas ambigus ou échantillon limité. Les labels vision sont des inférences.

## Sécurité et droits
- bloquer localhost, IP privées/réservées et redirections vers réseaux internes ;
- HTTP/HTTPS uniquement ;
- limites taille, profondeur, concurrence et timeout ;
- respecter règles d'accès et conditions applicables ;
- ne pas contourner authentification/CAPTCHA/paywall ;
- ne pas intégrer une image de licence inconnue sans validation ;
- garder les assets non réutilisables dans l'inventaire mais exclus du package de publication.

## Livrables
SourceDocuments, fichiers locaux, AssetInventory, BrandDesign observations, Coverage Ledger.

## Acceptation
- tous les documents ont source_id et retrieved_at ;
- chaque média est traçable ;
- les omissions ont un motif ;
- les styles sont sourcés ;
- les erreurs et pages bloquées sont visibles ;
- tests sur HTML/CSS/images fixtures.
