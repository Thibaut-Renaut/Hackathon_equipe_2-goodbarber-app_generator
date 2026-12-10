// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/crawl-report.json
import type { CrawlReport } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "source_id": "src_site",
  "started_at": "2026-12-10T09:02:00Z",
  "finished_at": "2026-12-10T09:02:40Z",
  "crawler": "firecrawl",
  "pages": [
    {
      "url": "https://jardins-du-golfe.example/",
      "document_id": "doc_home",
      "status": "crawled",
      "http_status": 200,
      "depth": 0,
      "priority_score": 1,
      "reason": null,
      "duration_ms": 2100,
      "warnings": []
    },
    {
      "url": "https://jardins-du-golfe.example/chambres",
      "document_id": "doc_rooms",
      "status": "crawled",
      "http_status": 200,
      "depth": 1,
      "priority_score": 0.9,
      "reason": null,
      "duration_ms": 1800,
      "warnings": []
    },
    {
      "url": "https://jardins-du-golfe.example/espace-pro",
      "document_id": null,
      "status": "blocked",
      "http_status": 401,
      "depth": 1,
      "reason": "login_required",
      "warnings": []
    }
  ],
  "coverage": {
    "discovered_urls": 14,
    "attempted_urls": 3,
    "stored_documents": 2,
    "failed_urls": 0,
    "blocked_urls": 1,
    "unvisited_urls": 11,
    "unvisited_reasons": [
      "demo profile: max_pages_per_domain=15 not reached but low priority (legal, cookies, sitemap duplicates)"
    ]
  },
  "limits_hit": [],
  "overall_status": "completed_with_warnings"
} satisfies CrawlReport
