# Extraction exhaustive, pertinence et provenance

## 1. Principe directeur

**Maximiser la couverture des données accessibles, sans confondre quantité collectée et vérité.**

Le système conserve les documents sources et extrait largement les informations. Il ne décide de la pertinence produit qu'après l'extraction et la consolidation.

Il est impossible de promettre qu'aucune donnée ne sera manquée. Le système doit donc mesurer la couverture et expliciter les limites.

## 2. Trois couches à ne jamais fusionner

### A. Raw corpus
Conserver les fichiers originaux accessibles :
- HTML ou réponse source lorsque légalement et techniquement possible ;
- Markdown nettoyé ;
- texte extrait ;
- captures d'écran ;
- CSS et références de feuilles de style ;
- images et médias, ou références vers eux ;
- documents PDF et autres fichiers autorisés ;
- métadonnées HTTP et collecte ;
- URL canonique et URL finale après redirection.

Le contenu binaire volumineux est stocké sur disque. SQLite ne conserve que chemins, empreintes, métadonnées et relations.

### B. Atomic knowledge
Chaque fait est une unité indépendante, avec :
- sujet / entité ;
- prédicat ;
- valeur typée ;
- unité ou devise si applicable ;
- langue ;
- période de validité si connue ;
- source et document ;
- citation exacte / preuve ;
- position dans le document ;
- méthode d'extraction ;
- confiance d'extraction ;
- statut de vérification ;
- éventuelle relation avec un fait contradictoire.

### C. Curated decision layer
Les agents aval sélectionnent les informations utiles pour :
- Business DNA ;
- stratégie mobile ;
- rubriques ;
- contenus ;
- design ;
- AppBlueprint.

Ils ne suppriment jamais la couche Raw ni les faits atomiques.

## 3. Matrice de collecte

### Identité et contact
- nom commercial, raison sociale si publique et pertinente ;
- alias, variantes, anciennes appellations ;
- description ;
- adresses et zones desservies ;
- téléphone, email, horaires ;
- liens officiels ;
- coordonnées géographiques uniquement si disponibles et pertinentes ;
- langues ;
- informations légales publiques utiles.

### Activité et offre
- secteurs, activités, produits, services ;
- catégories, variantes, tarifs et devises ;
- caractéristiques, conditions, disponibilités ;
- réservation, commande, prise de rendez-vous ;
- services inclus / options ;
- zones de livraison ou d'intervention ;
- FAQ, politiques, modalités ;
- saisonnalité.

### Publics et positionnement
- audiences explicitement mentionnées ;
- besoins et problèmes adressés ;
- proposition de valeur ;
- arguments différenciants ;
- preuves et certifications ;
- ton et vocabulaire ;
- positionnement inféré, toujours marqué comme inférence.

### Contenus
- articles, actualités, événements ;
- pages éditoriales ;
- témoignages et avis accessibles ;
- études de cas ;
- publications sociales accessibles légalement ;
- vidéos, podcasts, documents ;
- dates de publication / mise à jour ;
- auteurs et catégories.

### Identité visuelle
- logos (variantes, formats, dimensions, transparence, favicon, SVG si disponible) ;
- couleurs CSS et couleurs dominantes d'images ;
- polices déclarées, fichiers de polices et fallbacks ;
- échelle typographique ;
- tailles, graisses, hauteurs de ligne ;
- espacements ;
- grilles et largeurs de conteneur ;
- boutons : couleurs, tailles, bordures, rayons, états ;
- cartes : rayons, ombres, espacements ;
- fonds, bordures, séparateurs ;
- iconographie ;
- style photographique ;
- ratios d'images ;
- règles de recadrage ;
- animations et transitions observables ;
- responsive breakpoints si identifiables ;
- thèmes clair/sombre si présents.

Ne pas prétendre connaître une valeur CSS calculée si elle n'a pas été mesurée dans un navigateur. Distinguer valeur déclarée, valeur calculée et interprétation visuelle.

### Présence numérique
- site principal et sous-domaines ;
- réseaux sociaux officiels ;
- annuaires et plateformes ;
- marketplaces et plateformes de réservation ;
- presse et articles ;
- données ouvertes ;
- partenaires ;
- domaines historiques et redirections.

### Historique et temporalité
- dates d'événements ;
- actualités passées ;
- changements de nom ou d'offre ;
- pages obsolètes ;
- date de collecte ;
- date de publication ;
- période de validité connue.

Les données périmées restent archivées mais sont marquées comme anciennes.

## 4. Discovery et crawling

1. Dédupliquer les URL après normalisation.
2. Conserver URL découverte, URL canonique, URL finale et redirections.
3. Qualifier officialité et relation avec l'entité cible.
4. Planifier le crawl par priorité.
5. Crawling parallèle avec concurrence bornée.
6. Stocker les erreurs et pages non accessibles comme résultats de collecte.
7. Respecter les restrictions d'accès, conditions d'utilisation et règles applicables.
8. Ne pas contourner login, paywall, CAPTCHA ou contrôle d'accès.
9. Vérifier les redirections et bloquer IP privées / loopback / réseaux réservés pour prévenir SSRF.
10. Dédupliquer par URL, hash du contenu et similarité, sans effacer la provenance.

## 5. Extraction mécanique avant LLM

Extraire d'abord de manière déterministe :
- title, meta description, canonical ;
- Open Graph et Twitter Cards ;
- headings H1-H6 ;
- paragraphes, listes, tableaux ;
- liens internes et externes ;
- images, srcset, alt, dimensions connues ;
- vidéos et embeds référencés ;
- JSON-LD, Schema.org, microdata ;
- données de contact structurées ;
- CSS et règles pertinentes ;
- manifestes, favicons, logos ;
- dates et auteurs lorsque présents.

Utiliser Playwright pour les pages dont le rendu JavaScript ou l'état visuel est nécessaire. Ne pas ouvrir un navigateur pour toutes les pages si le HTML statique suffit.

## 6. Extraction sémantique en chunks

- Découper selon la structure documentaire : titre, section, paragraphe, liste, tableau.
- Conserver heading_path, offsets, document_id et chunk_id.
- Utiliser un chevauchement limité pour préserver le contexte.
- Ne pas dépasser les budgets du modèle.
- Faire une extraction par famille de faits si le document est dense.
- Exiger une preuve exacte et un pointeur de provenance pour chaque fait.
- Autoriser plusieurs faits par chunk.
- Retourner explicitement `no_relevant_facts` plutôt que d'inventer.
- Si une sortie est invalide, faire une seule réparation structurée bornée, puis marquer l'échec.

## 7. Exhaustivité mesurable : Coverage Ledger

Pour chaque source, suivre :
- discovered ;
- qualified ;
- queued ;
- crawled ;
- extracted ;
- partially_extracted ;
- failed ;
- blocked ;
- skipped_with_reason.

Pour chaque document :
- nombre de sections détectées ;
- sections traitées ;
- chunks créés ;
- chunks traités ;
- faits extraits ;
- erreurs et avertissements ;
- médias détectés / téléchargés / ignorés ;
- motifs d'omission.

Le rapport de couverture indique :
- sources découvertes / retenues / crawlées ;
- pages trouvées / traitées / échouées ;
- familles d'information couvertes ;
- pages et médias non traités ;
- limites de quotas, accès, temps et taille ;
- lacunes nécessitant une recherche ciblée.

## 8. Pertinence en aval

Ne pas jeter les faits peu pertinents pendant l'extraction. Les classer ensuite selon :
- pertinence pour l'identité ;
- pertinence pour les audiences ;
- pertinence pour les objectifs mobiles ;
- fraîcheur ;
- fiabilité de source ;
- corroboration ;
- caractère actionnable ;
- caractère sensible ou soumis à validation.

Conserver le fait même s'il est peu prioritaire. La sélection AppBlueprint référence les fact_ids retenus et justifie les exclusions importantes.

## 9. Contradictions

Ne pas écraser deux valeurs divergentes.
Créer un groupe de contradiction avec :
- faits impliqués ;
- source de chaque fait ;
- dates ;
- confiance ;
- règle de priorité proposée ;
- besoin de validation humaine.

Les données temporelles doivent être modélisées comme telles : un horaire ancien et un horaire actuel peuvent tous deux être exacts pour des périodes différentes.

## 10. Vision et OCR

La vision est déclenchée à la demande :
- logo ou image dont la fonction est ambiguë ;
- capture d'écran pour inférer une composition ;
- classification d'images sans métadonnées suffisantes ;
- contrôle visuel d'un échantillon ;
- OCR sur média contenant du texte.

Ne pas appeler un modèle vision sur chaque image par défaut. Commencer par HTML, alt, nom de fichier, dimensions, EXIF disponible et contexte de page.

## 11. Droits et confidentialité

- Public ne signifie pas libre de réutilisation.
- Conserver source, auteur/licence/attribution si disponibles.
- Marquer `reuse_status` : `licensed`, `permission_confirmed`, `unknown`, `restricted`, `not_reusable`.
- Ne pas intégrer à l'application les médias au statut inconnu sans décision explicite.
- Minimiser les données personnelles non nécessaires.
- Ne pas envoyer de secrets ni de documents complets non nécessaires à l'observabilité externe.
