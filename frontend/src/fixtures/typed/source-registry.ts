// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/source-registry.json
import type { SourceRegistry } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "entity_resolution": {
    "status": "confirmed",
    "primary_name": "Hôtel Les Jardins du Golfe",
    "aliases": [
      "Les Jardins du Golfe"
    ],
    "homonyms": []
  },
  "sources": [
    {
      "source_id": "src_site",
      "url": "https://jardins-du-golfe.example/",
      "alternate_urls": [
        "https://www.jardins-du-golfe.example/"
      ],
      "canonical_url": "https://jardins-du-golfe.example/",
      "domain": "jardins-du-golfe.example",
      "display_name": "Site officiel",
      "source_type": "official_website",
      "discovery_method": "user_input",
      "discovery_query": null,
      "officiality": "confirmed_official",
      "officiality_evidence": "URL fournie par l'utilisateur",
      "status": "crawled",
      "relevance": 1,
      "relevance_reason": "Site officiel de l'entité",
      "entity_match_confidence": 1,
      "crawl_priority": 1,
      "access_limitations": [
        "none_observed"
      ],
      "open_data": null,
      "last_seen_at": "2026-12-10T09:02:00Z",
      "notes": []
    },
    {
      "source_id": "src_od_classement",
      "url": "https://data.corsica/data-fair/api/v1/datasets/ghtwns803tm5tleerlhqnwdx/lines?q=jardins%20du%20golfe",
      "domain": "data.corsica",
      "display_name": "Hébergements collectifs classés en France",
      "source_type": "open_data",
      "discovery_method": "open_data_portal",
      "officiality": "third_party",
      "status": "crawled",
      "relevance": 0.8,
      "relevance_reason": "Classement officiel permettant de corroborer le nombre d'étoiles",
      "entity_match_confidence": 0.9,
      "open_data": {
        "portal": "data.corsica (Data Fair)",
        "dataset_id": "ghtwns803tm5tleerlhqnwdx",
        "dataset_title": "Hébergements collectifs classés en France",
        "license": "Licence Ouverte / Open Licence version 2.0",
        "api_url": "https://data.corsica/data-fair/api/v1/datasets/ghtwns803tm5tleerlhqnwdx/lines",
        "match_query": "jardins du golfe"
      },
      "notes": []
    },
    {
      "source_id": "src_homonym",
      "url": "https://jardins-du-golfe-paris.example/",
      "domain": "jardins-du-golfe-paris.example",
      "source_type": "other",
      "discovery_method": "tavily",
      "discovery_query": "\"Jardins du Golfe\" hôtel",
      "officiality": "unknown",
      "status": "rejected",
      "relevance": 0.05,
      "relevance_reason": "Homonyme situé à Paris, sans lien avec l'entité",
      "entity_match_confidence": 0.05,
      "notes": []
    }
  ],
  "coverage": {
    "discovered": 3,
    "qualified": 2,
    "rejected": 1,
    "crawled": 2,
    "failed": 0,
    "blocked": 0,
    "queries_run": 4,
    "source_types_missing": [
      "social_profile",
      "press"
    ],
    "next_suggested_queries": [
      "Jardins du Golfe Porticcio instagram"
    ]
  }
} satisfies SourceRegistry
