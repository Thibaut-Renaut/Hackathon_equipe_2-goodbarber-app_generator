# Extraction exhaustive, pertinence et provenance

## 1. Principe directeur

**Maximiser la couverture des données accessibles, sans confondre quantité collectée et vérité.** On collecte et on extrait largement ; la pertinence est jugée **après** (consolidation, agents aval). On ne promet pas « zéro donnée manquée » : on **mesure** la couverture et on montre les lacunes.

## 2. Trois couches à ne jamais fusionner

| Couche | Contenu | Où |
|---|---|---|
| A. Corpus brut | HTML, Markdown, texte, données structurées, styles calculés, captures, médias, métadonnées HTTP, redirections | `data/projects/<id>/…` + `source-document` |
| B. Faits atomiques | 1 fait = sujet + prédicat + valeur typée + preuve (citation vérifiée) + provenance + statut | `knowledge-fact` |
| C. Décisions | Business DNA, stratégie, charte, contenus, blueprint : référencent les fact_ids | artefacts versionnés |

Les couches aval ne suppriment jamais A ni B. Un rejet = un statut, pas une suppression.

## 3. Nature des informations (exigence du sujet : collecté ≠ généré)

| `fact_kind` / `origin_type` | Signification | Règle imposée par le schéma |
|---|---|---|
| `observed` | lu dans une source | ≥ 1 preuve (citation) + provenance |
| `inferred` | déduit par raisonnement | raison + faits de base (`based_on_fact_refs`) |
| `user_provided` | saisi par l'utilisateur | champ d'intake d'origine |
| `generated_proposal` / contenu `generated_proposal` | nouveau texte | jamais `corroborated` ; contenu toujours `needs_review` + `generation_disclosure` |
| contenu `existing` / `adapted` | repris / reformulé | ≥ 1 document source + ≥ 1 fait |

Cette distinction est visible dans le Studio (badges) et dans le back-office GoodBarber quand c'est possible (mention de génération dans le contenu ou ses métadonnées, selon les capacités observées).

## 4. Matrice de collecte (familles d'extraction)

Les familles sont l'enum `ExtractionFamily` (`schemas/common.schema.json`) : identity, contact, activity, offerings, pricing, locations, opening_hours, audiences, positioning, tone_of_voice, content, news, events, reviews_testimonials, partners, competitors, history, operations, policies_faq, accessibility, languages, digital_presence, brand_visual, media, digital_features, legal, other.

Chaque `extraction-batch` déclare les familles **vérifiées** et celles **avec résultats** : une famille vérifiée sans résultat est une information (absence constatée sur ce chunk), pas une preuve d'absence globale.

## 5. Découverte et collecte

1. Sources utilisateur (`user_input`) + recherche multi-fournisseurs + recherche open data :
   - **Exa** : recherche sémantique sur la description de l'entité, catégories `company`, `people`, `news`, `publication`, recherche « pages proches » construite à partir du site officiel (`/findSimilar` est déprécié par Exa : on utilise `/search` avec une requête descriptive et `excludeDomains`) (concurrents, partenaires, annuaires du secteur), articles de presse ;
   - **Tavily** : requêtes web classiques (nom exact, nom + ville, nom + réseaux sociaux, nom + avis/annuaires, nom + actualités récentes) ;
   - **Firecrawl Search** : secours si l'un des deux échoue ;
   - résultats fusionnés par URL normalisée ; chaque hit garde `discovery_method` et `discovery_query` ; le rapport mesure la contribution unique de chaque fournisseur.
2. Qualification par l'agent `source_qualifier` : officialité **prouvée** (lien depuis le site officiel, URL fournie…), jamais sur le seul nom ; homonymes signalés ; rejets conservés avec motif.
3. `CrawlPlanner` : Firecrawl `map` du site officiel → priorisation déterministe (accueil, à propos, offres/produits/chambres/menu, contact, horaires, actualités/événements, FAQ, tarifs ; mots-clés FR/EN dans l'URL et le titre) → coupe selon le profil de limites.
4. `CrawlService` : Firecrawl `scrape` (markdown + html + liens) ; Playwright pour l'accueil + pages clés (styles calculés, captures mobile 390×844 et desktop) et pour les pages JS où Firecrawl échoue ; Crawl4AI en secours local si quota Firecrawl épuisé (jamais les deux en parallèle sur la même page).
5. Normalisation et dédoublonnage des URL (sans perdre les URL alternatives) ; erreurs, blocages et pages ignorées enregistrés avec motif (Coverage Ledger).
6. Respect des restrictions d'accès ; jamais de contournement de login, paywall ou CAPTCHA ; SSRF bloqué.

## 6. Extraction mécanique (avant tout LLM)

Déterministe, gratuite, fiable : title, meta description, canonical, Open Graph, Twitter Cards, JSON-LD / microdata (Schema.org : `LocalBusiness`, `Hotel`, `Restaurant`, `Event`, `Organization`, `openingHoursSpecification`, `address`, `geo`, `telephone`…), liens `tel:` / `mailto:` / réseaux sociaux, `<link rel=icon>`, manifest, images (src/srcset/alt, emplacement header/hero/footer), polices déclarées.
Ces éléments deviennent des faits `observed` (`extraction_method` = `json_ld`, `opengraph`, `html`) avec une citation = extrait du balisage.

## 7. Extraction sémantique (LLM)

- Découpage structurel (titres → paragraphes → listes/tableaux), chunks ≤ `extraction.max_chunk_chars`, chevauchement limité, `heading_path` et offsets conservés.
- Un appel par chunk avec **toutes** les familles (prompt `agent_prompts/fact_extractor.md`) ; si le chunk est très dense (> N faits attendus), second passage par groupes de familles.
- Le LLM n'émet **que des observations littérales** avec citation exacte ; aucune inférence à ce stade.
- `FactBuilder` vérifie chaque citation mot pour mot (normalisation espaces/casse/apostrophes) ; citation introuvable ⇒ fait rejeté (compté).
- JSON invalide ⇒ une seule réparation, puis échec tracé (`extraction-batch.extraction_status = failed`).
- `no_relevant_facts = true` est une réponse valide et attendue.

## 8. Charte graphique (complète, sourcée)

- `ComputedStyleSampler` (Playwright) mesure `getComputedStyle` sur une liste d'éléments clés : `body`, `header`, `nav a`, `h1`, `h2`, `p`, `a`, boutons (`button`, `.btn`, `[class*=button]`, liens CTA), `footer`, cartes ; récupère couleur, fond, police, taille, graisse, interlignage, rayon, ombre, espacements. Comptage des occurrences pondéré par la surface visible.
- Logos : candidats = images/SVG du header lié à l'accueil, `og:image`, `apple-touch-icon`, favicon, manifest, JSON-LD `logo` ; classement déterministe (emplacement, alt/nom de fichier contenant le nom, transparence, vectoriel).
- Agent `brand` (1 appel, vision sur 1–3 captures) : attribue des **rôles** aux valeurs mesurées et propose le `mobile_theme` ; toute valeur non observée est marquée `adapted` ou `generated_proposal` avec raison. Contrôle de contraste AA calculé par service.
- Toujours distinguer `css_declared`, `browser_computed`, `image_sampled`, `vision_inferred`, `human_confirmed`.

## 9. Consolidation, confiance, contradictions

- Dédoublonnage : même prédicat + valeur normalisée ⇒ `duplicate_of` + `corroborated_by` (sans perdre la provenance).
- Contradictions : même prédicat, valeurs incompatibles ⇒ groupe `ctr_*` ; règles proposées : plus récent, source officielle > tierce, open data officielle > annuaire ; les valeurs temporelles (horaires d'été/hiver) ne sont pas des contradictions si leurs périodes diffèrent.
- `ConfidenceEvaluator` (déterministe) : facteurs `source_officiality`, `quote_verified`, `corroboration`, `open_data_match`, `freshness`, `temporal_consistency`, `extraction_method` ; poids dans `config/review_policy.json`. Jamais le score auto-déclaré d'un LLM.

## 10. Pertinence (après extraction)

Labels `identity`, `audience`, `mobile_goal`, `content`, `brand`, `operational`, `low_priority`, `sensitive`, `outdated`, attribués par la consolidation (règles) et les agents aval. Les faits peu pertinents restent en base ; le Final Decision Package liste les faits retenus et la raison des exclusions importantes.

## 11. Coverage Ledger

Par source : discovered → qualified → queued → crawled / partially_crawled / failed / blocked / rejected.
Par document : `processing` (sections, chunks créés/traités, faits, motif d'omission).
Rapport : sources, pages, familles couvertes, médias traités/ignorés, limites atteintes, lacunes et requêtes suggérées. Affiché dans le Studio et repris dans le QA.

## 12. Budget du profil `demo` (ordre de grandeur, à mesurer)

15 pages du site officiel + ≤ 5 pages tierces + open data ; chunks de 6 000 caractères ⇒ ~25–40 appels d'extraction en parallèle (6) ⇒ 1–2 min ; 5–6 appels pour DNA/charte/stratégie/contenus/architecte/mapping. Objectif : run complet < 8 min hors validation humaine. Sur scène : mode replay.

## 13. Droits et confidentialité

- Public ≠ réutilisable : `reuse_status` ; un média `unknown` n'est pas publié sans décision explicite (sauf `owned_by_entity_presumed` pour les médias du site officiel de l'entité, signalé dans le rapport).
- Licence des jeux open data conservée (ex. Licence Ouverte 2.0) et citée.
- Données personnelles minimisées (`sensitivity`) ; pas de secrets ni de documents complets envoyés à l'observabilité externe.
