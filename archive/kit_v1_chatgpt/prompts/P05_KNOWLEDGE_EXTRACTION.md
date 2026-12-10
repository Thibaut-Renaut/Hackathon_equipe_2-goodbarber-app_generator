# P05 — Extraction sémantique exhaustive et provenance

## Mission
Transformer le corpus brut en faits atomiques, sans faire la sélection produit à ce stade. Produire des objets conformes à `knowledge-fact.schema.json`.

## Principe
Extraire largement tout fait potentiellement utile : identité, offre, services, tarifs, contact, audiences, positionnement, témoignages, événements, historique, contenu, médias, partenaires, politiques, FAQ, accessibilité, langues, informations opérationnelles et éléments de marque.

## Pipeline
1. segmenter les documents selon headings, paragraphes, tableaux et listes ;
2. conserver chunk_id, offsets, heading_path ;
3. extraction mécanique prioritaire pour données structurées ;
4. extraction LLM par famille de faits ;
5. validation stricte ;
6. une réparation maximum si JSON invalide ;
7. déduplication assistée sans suppression de provenance ;
8. détection de contradictions ;
9. écriture des faits et couverture.

## Règles impératives
- Chaque fait doit inclure au moins une preuve exacte et un document source.
- Un fait non prouvé ne peut être `observed`.
- Les inférences sont `inferred` et contiennent raison + confiance.
- Une proposition de rédaction est `generated_proposal`.
- Ne pas transformer absence de résultat en preuve d'absence.
- Ne pas fusionner des valeurs contradictoires.
- Ne pas supprimer les faits de faible pertinence : les étiqueter.
- Les valeurs temporelles doivent conserver leur date/période.
- Les prix doivent garder devise et conditions si disponibles.
- Les champs inconnus restent inconnus.

## Familles à vérifier pour chaque corpus
Identité, contact, activité, produits/services, tarifs, lieux, publics, positionnement, ton, contenu, actualités, événements, avis, partenaires, concurrents, historique, opérations, présence numérique, marque, visuels, fonctionnalités numériques.

## Acceptation
- tous les chunks ont un statut ;
- les faits observés ont evidence non vide ;
- les inférences sont explicitement marquées ;
- contradictions regroupées ;
- couverture par famille et par document ;
- rapport de lacunes et d'échecs ;
- tests sur corpus de référence.
