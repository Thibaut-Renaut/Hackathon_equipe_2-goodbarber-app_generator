# P07 — Charte graphique complète et Digital Asset Intelligence

> **État (2026-12-10)** — Fait sur la branche `p07-brand` : `services/color.py`, `services/style_sampler.py` (ComputedStyleSampler + `derive_design_tokens`), `services/assets.py` (AssetInventoryService + LogoRanker), `agents/brand.py` (agent vision + contrôles + réparation + repli sans IA, ADR-061), `config/brand.json`, `scripts/smoke_brand.py`, tests `tests/brand/` (63, dont Chromium réel ; LLM simulé). Reste : essai réel de l'agent avec une clé OpenAI valide ; branchement dans le nœud `brand_extraction` (P04) ; choix du nœud qui télécharge les médias (ADR-060).

> Reprend la partie « Extraction de charte graphique complète » et « Inventaire médias » du prompt v1 P04, avec la mesure par styles calculés (ADR-020).

## Mission
Reprendre la charte **complète et sourcée** (logos et variantes, couleurs, polices, échelle typographique, espacements, rayons, ombres, boutons, cartes, icônes, style photo, breakpoints, états hover/focus) et l'inventaire des médias, puis proposer un thème mobile fidèle.

## Lire d'abord
`CLAUDE.md`, `docs/EXTRACTION_AND_PROVENANCE.md` §8 et §13, schémas `brand-design`, `asset-inventory`, `schemas/llm/llm-brand.schema.json`, `agent_prompts/brand.md`, `docs/GOODBARBER_FINDINGS.md` (`theme_support`).

## Périmètre
```
backend/app/services/style_sampler.py   # ComputedStyleSampler
backend/app/services/assets.py          # AssetInventoryService + LogoRanker
backend/app/services/color.py           # conversions, regroupement ΔE, contraste WCAG
backend/app/agents/brand.py
backend/tests/brand/fixtures/           # 2 pages HTML/CSS locales servies par un serveur de test
backend/tests/brand/…
```

## Spécifications
- **ComputedStyleSampler** (Playwright ; viewport mobile 390×844 et desktop 1440×900 ; pages clés du profil) mesure `getComputedStyle` sur : `body`, `header`, `nav a`, `h1`, `h2`, `h3`, `p`, `a`, `button`, `.btn`, `[class*="button"]`, liens de réservation/CTA, `footer`, cartes `[class*="card"]`, `input`. Propriétés : color, background-color, background-image (présence), font-family (police réellement chargée via `document.fonts`), font-size, font-weight, line-height, letter-spacing, text-transform, border, border-radius, box-shadow, padding, margin, max-width des conteneurs. Comptage d'occurrences + surface visible. États **hover/focus** : sur 1–2 boutons, forcer l'état (`page.hover`, `focus`) et remesurer. Breakpoints : lire les `@media` déclarés (CSSOM) — marqués `css_declared`.
- Sauvegarde brute : `storage.computed_styles_path` + captures dans `screenshot_paths`.
- **Couleurs** : regroupement des teintes proches (ΔE), exclusion des transparences et couleurs quasi invisibles, pondération par surface, rôle candidat (header, boutons, texte, fond) ; tokens `browser_computed` avec `source_refs`.
- **Typographie** : rôles heading/body/button/navigation ; source (Google Fonts, Adobe, auto-hébergée, système) ; fichiers de police inventoriés comme assets `font`.
- **AssetInventoryService** : images (src, srcset, alt, emplacement header/hero/main/footer), SVG inline, favicon, apple-touch-icon, manifest, og:image, JSON-LD `logo`, images de fond CSS, polices ; téléchargement borné (`assets.max_download_mb`) ; Pillow : dimensions, format, transparence, couleurs dominantes ; SHA-256 ; doublons ; `reuse_status` (`owned_by_entity_presumed` pour le domaine officiel, `unknown` sinon) ; attribution/licence si présentes ; usages recommandés.
- **LogoRanker** : score déterministe (header + lien vers l'accueil, alt/nom de fichier contenant le nom de l'entité, SVG/transparence, ratio, taille) ; variantes (monochrome, horizontale/carrée) regroupées ; top 3 transmis à l'agent.
- **Agent brand** : 1–2 appels avec vision (captures mobile + desktop de l'accueil, top logos) + mesures en texte ; sortie `llm-brand`. Le service vérifie : couleurs `observed` présentes dans les mesures, asset_ids existants ; calcule les contrastes AA ; produit `brand-design`.
- **Toujours distinguer** CSS déclaré / valeur calculée / échantillon d'image / inférence vision / confirmation humaine (`observation_type`).
- Pas de génération d'images ni de logo (ADR-013). Vision uniquement sur cas ambigus et dans la limite `assets.vision_calls_max`.
- Sécurité et droits (v1) : HTTP/HTTPS, SSRF bloqué, limites taille/timeout, ne pas intégrer une image de licence inconnue sans validation ; assets non réutilisables gardés dans l'inventaire mais exclus de la publication.

## Tests
Fixture CSS connue ⇒ couleur primaire, fond, police titre/texte attendus ; hover mesuré ; logo correct parmi 5 images ; couleur inventée par un LLM mocké ⇒ invalide ; contrastes justes (valeurs de référence WCAG) ; asset hors domaine ⇒ `reuse_status=unknown`.

## Commande
```powershell
cd backend; uv run pytest -q tests/brand
```

## Acceptation
Sur le cas démo : logo correct, 3–8 couleurs avec rôles, polices titre/texte, rayons/ombres des boutons, thème mobile avec contrastes AA, captures visibles dans le Studio, `missing_items` honnête, inventaire média traçable (chaque média : source, document parent, hash, statut de réutilisation).
