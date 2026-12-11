// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/asset-inventory.json
import type { AssetInventory } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "assets": [
    {
      "asset_id": "asset_logo",
      "source_document_id": "doc_home",
      "source_url": "https://jardins-du-golfe.example/img/logo.svg",
      "local_path": "data/projects/prj_demo/assets/asset_logo.svg",
      "download_status": "downloaded",
      "skip_reason": null,
      "asset_type": "logo",
      "detection_context": {
        "html_location": "header",
        "css_selector": "header a.brand img",
        "alt": "Les Jardins du Golfe",
        "filename": "logo.svg",
        "linked_to_home": true
      },
      "detected_metadata": {
        "mime_type": "image/svg+xml",
        "format": "svg",
        "width": null,
        "height": null,
        "file_size": 5120,
        "has_transparency": true,
        "is_vector": true,
        "dominant_colors": [
          "#1F5E4B"
        ],
        "content_hash": "sha256:aa11",
        "perceptual_hash": null
      },
      "semantic_labels": [
        {
          "label": "logo principal",
          "method": "html_context",
          "confidence": 0.95
        }
      ],
      "duplicate_group_id": null,
      "quality_score": 0.9,
      "reuse_status": "owned_by_entity_presumed",
      "attribution": null,
      "license": null,
      "recommended_usage": [
        "app_icon",
        "header_logo"
      ]
    },
    {
      "asset_id": "asset_hero",
      "source_document_id": "doc_home",
      "source_url": "https://jardins-du-golfe.example/img/hero.jpg",
      "local_path": "data/projects/prj_demo/assets/asset_hero.jpg",
      "download_status": "downloaded",
      "skip_reason": null,
      "asset_type": "photo",
      "detection_context": {
        "html_location": "hero",
        "css_selector": "section.hero img",
        "alt": "Vue sur le golfe d'Ajaccio",
        "filename": "hero.jpg",
        "linked_to_home": false
      },
      "detected_metadata": {
        "mime_type": "image/jpeg",
        "format": "jpeg",
        "width": 1920,
        "height": 1080,
        "file_size": 412000,
        "has_transparency": false,
        "is_vector": false,
        "dominant_colors": [
          "#2E7DA8",
          "#E8DCC4"
        ],
        "content_hash": "sha256:bb22",
        "perceptual_hash": "ph:9f3a"
      },
      "semantic_labels": [
        {
          "label": "paysage mer",
          "method": "alt_text",
          "confidence": 0.8
        }
      ],
      "duplicate_group_id": null,
      "quality_score": 0.85,
      "reuse_status": "owned_by_entity_presumed",
      "attribution": null,
      "license": null,
      "recommended_usage": [
        "hero",
        "splash"
      ]
    }
  ],
  "coverage": {
    "assets_detected": 23,
    "assets_downloaded": 12,
    "assets_skipped": 11,
    "vision_calls": 1,
    "skip_reasons": [
      "tracking pixels",
      "duplicates (perceptual hash)"
    ]
  }
} satisfies AssetInventory
