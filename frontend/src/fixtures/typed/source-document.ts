// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/source-document.json
import type { SourceDocument } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "document_id": "doc_home",
  "project_id": "prj_demo",
  "source_id": "src_site",
  "url": "https://jardins-du-golfe.example/",
  "canonical_url": "https://jardins-du-golfe.example/",
  "final_url": "https://jardins-du-golfe.example/",
  "redirect_chain": [],
  "document_type": "webpage",
  "title": "Hôtel Les Jardins du Golfe - Porticcio",
  "language": "fr",
  "retrieved_at": "2026-12-10T09:02:10Z",
  "published_at": null,
  "modified_at": null,
  "http_status": 200,
  "content_type": "text/html",
  "content_hash": "sha256:0f1e2d",
  "byte_size": 48213,
  "storage": {
    "raw_path": "data/projects/prj_demo/raw/doc_home.html",
    "html_path": "data/projects/prj_demo/raw/doc_home.html",
    "markdown_path": "data/projects/prj_demo/md/doc_home.md",
    "text_path": null,
    "structured_data_path": "data/projects/prj_demo/structured/doc_home.json",
    "computed_styles_path": "data/projects/prj_demo/styles/doc_home.json",
    "screenshot_paths": [
      "data/projects/prj_demo/shots/doc_home_mobile.png"
    ],
    "asset_ids": [
      "asset_logo",
      "asset_hero"
    ]
  },
  "status": "stored",
  "processing": {
    "mechanical_extraction": "done",
    "semantic_extraction": "done",
    "sections_detected": 6,
    "chunks_created": 2,
    "chunks_processed": 2,
    "facts_extracted": 9,
    "skip_reason": null
  },
  "warnings": []
} satisfies SourceDocument
