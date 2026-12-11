// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/goodbarber-capabilities.json
import type { GoodbarberCapabilities } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "version": 1,
  "observed_at": "2026-12-10T10:00:00Z",
  "environment": {
    "access_method": "mcp",
    "mcp_server": "FIXTURE - à remplacer par le serveur réel observé au spike P01",
    "api_base_url": null,
    "app_ref": "FIXTURE_APP_ID",
    "template_description": "Template créé manuellement (FIXTURE)",
    "raw_catalog_path": "data/goodbarber/catalog_raw.json",
    "documentation_refs": []
  },
  "capabilities": [
    {
      "capability_id": "cap_fixture_list_sections",
      "tool_name": "FIXTURE_list_sections",
      "source": "mcp",
      "description": "FIXTURE — nom inventé pour les tests, ne pas utiliser en réel.",
      "input_schema": {
        "type": "object",
        "properties": {}
      },
      "operation_type": "read",
      "target_object": "section",
      "side_effects": [],
      "required_permissions": [],
      "idempotency_strategy": "natural_key_lookup",
      "constraints": [],
      "verification_status": "tested_sandbox",
      "test_evidence_path": "data/goodbarber/tests/list_sections.json",
      "last_tested_at": "2026-12-10T10:05:00Z",
      "allowed_in_sync": true
    },
    {
      "capability_id": "cap_fixture_delete_section",
      "tool_name": "FIXTURE_delete_section",
      "source": "mcp",
      "description": "FIXTURE — suppression, jamais autorisée en sync.",
      "input_schema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          }
        },
        "required": [
          "id"
        ]
      },
      "operation_type": "delete",
      "target_object": "section",
      "verification_status": "schema_inspected",
      "allowed_in_sync": false
    }
  ],
  "section_type_support": [
    {
      "section_type": "contact",
      "support": "direct",
      "capability_refs": [
        "cap_fixture_list_sections"
      ],
      "goodbarber_component_name": "FIXTURE",
      "notes": "fixture"
    },
    {
      "section_type": "open_data_discovery",
      "support": "approximate",
      "capability_refs": [],
      "goodbarber_component_name": null,
      "notes": "fixture : via une rubrique carte ou page personnalisée"
    }
  ],
  "theme_support": [
    {
      "theme_role": "primary",
      "support": "unknown",
      "capability_refs": [],
      "notes": "à déterminer au spike"
    }
  ],
  "manual_constraints": [
    {
      "task": "Créer le template initial",
      "reason": "Non exposé par l'API/MCP (contrainte projet)",
      "instructions": "Back-office GoodBarber",
      "estimated_minutes": 10
    }
  ]
} satisfies GoodbarberCapabilities
