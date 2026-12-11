// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/goodbarber-sync-plan.json
import type { GoodbarberSyncPlan } from '../../types/generated'

export default {
  "schema_version": "2.1.0",
  "project_id": "prj_demo",
  "version": 1,
  "blueprint_ref": "app_blueprint:v1",
  "capability_registry_ref": "goodbarber_capabilities:v1",
  "status": "approved",
  "remote_state_snapshot_path": "data/projects/prj_demo/goodbarber/remote_state_before.json",
  "mappings": [
    {
      "blueprint_element": "sec_contact",
      "mapping_status": "direct",
      "capability_refs": [
        "cap_fixture_list_sections"
      ],
      "chosen_alternative": null,
      "rationale": "fixture",
      "decided_by": "rule"
    },
    {
      "blueprint_element": "sec_discover",
      "mapping_status": "approximate",
      "capability_refs": [],
      "chosen_alternative": "map_locations",
      "rationale": "fixture",
      "decided_by": "agent"
    }
  ],
  "operations": [
    {
      "op_id": "op_1",
      "order": 1,
      "depends_on": [],
      "capability_ref": "cap_fixture_list_sections",
      "tool_name": "FIXTURE_list_sections",
      "operation_type": "read",
      "arguments": {},
      "arguments_valid": true,
      "idempotency_key": "prj_demo:read:sections",
      "target_element": "app",
      "expected_effect": "Lire les rubriques existantes avant écriture",
      "status": "verified",
      "result": {
        "remote_id": null,
        "response_path": "data/projects/prj_demo/goodbarber/op_1.json",
        "error_code": null,
        "error_message": null,
        "executed_at": "2026-12-10T11:00:00Z",
        "verified_at": "2026-12-10T11:00:01Z",
        "verification_note": null
      }
    }
  ],
  "remote_id_map": {},
  "manual_checklist": [
    {
      "task": "Choisir l'icône de la rubrique À découvrir",
      "reason": "fixture",
      "blueprint_element": "sec_discover",
      "done": false,
      "estimated_minutes": 1
    }
  ],
  "diff": {
    "summary": {
      "create": 0,
      "update": 0,
      "unchanged": 1,
      "manual": 1
    },
    "entries": [
      {
        "blueprint_element": "sec_contact",
        "change": "unchanged",
        "label": "Rubrique « Contact » déjà présente",
        "before": null,
        "after": null,
        "op_refs": [
          "op_1"
        ]
      },
      {
        "blueprint_element": "sec_discover",
        "change": "manual",
        "label": "Choisir l'icône de la rubrique À découvrir",
        "before": null,
        "after": null,
        "op_refs": []
      }
    ]
  },
  "rejected_proposals": [
    {
      "target_element": "sec_booking",
      "capability_id": "cap_fixture_delete_section",
      "reason": "fixture : capacité absente du registre"
    }
  ],
  "approval": {
    "validation_decision_ref": "val_sync_1"
  },
  "preview": {
    "preview_url": null,
    "screenshot_paths": [],
    "captured_at": null
  }
} satisfies GoodbarberSyncPlan
