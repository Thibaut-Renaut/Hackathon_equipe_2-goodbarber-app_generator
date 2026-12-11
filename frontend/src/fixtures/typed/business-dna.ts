// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/business-dna.json
import type { BusinessDna } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "version": 1,
  "entity": {
    "primary_name": "Hôtel Les Jardins du Golfe",
    "aliases": [
      "Les Jardins du Golfe"
    ],
    "entity_resolution_status": "confirmed",
    "organization_type": "tourism",
    "sector_labels": [
      "hôtellerie"
    ],
    "one_line_summary": "Hôtel 3 étoiles à Porticcio face au golfe d'Ajaccio.",
    "summary_fact_refs": [
      "fact_name",
      "fact_stars"
    ]
  },
  "audiences": [
    {
      "audience_id": "aud_families",
      "label": "Familles en vacances",
      "needs": [
        "chambres familiales",
        "activités à proximité"
      ],
      "origin": "observed",
      "reason": null,
      "fact_refs": [
        "fact_family_rooms"
      ]
    },
    {
      "audience_id": "aud_couples",
      "label": "Couples",
      "needs": [
        "calme",
        "vue mer"
      ],
      "origin": "inferred",
      "reason": "Mise en avant répétée de la vue mer et du calme",
      "fact_refs": [
        "fact_sea_view"
      ]
    }
  ],
  "modules": {
    "identity": {
      "status": "complete",
      "observed": [
        {
          "field": "name",
          "value": "Hôtel Les Jardins du Golfe",
          "fact_refs": [
            "fact_name"
          ]
        },
        {
          "field": "star_rating",
          "value": 3,
          "fact_refs": [
            "fact_stars",
            "fact_stars_od"
          ]
        }
      ],
      "inferred": []
    },
    "activity_and_offerings": {
      "status": "partial",
      "observed": [
        {
          "field": "room_types",
          "value": [
            "Double vue mer",
            "Familiale"
          ],
          "fact_refs": [
            "fact_family_rooms",
            "fact_sea_view"
          ]
        }
      ],
      "inferred": []
    },
    "locations_and_contact": {
      "status": "complete",
      "observed": [
        {
          "field": "phone",
          "value": "+33495000000",
          "fact_refs": [
            "fact_phone"
          ]
        }
      ],
      "inferred": []
    },
    "audiences": {
      "status": "partial",
      "observed": [
        {
          "field": "families",
          "value": true,
          "fact_refs": [
            "fact_family_rooms"
          ]
        }
      ],
      "inferred": [
        {
          "field": "couples",
          "value": true,
          "reason": "vue mer et calme mis en avant",
          "fact_refs": [
            "fact_sea_view"
          ],
          "llm_self_confidence": 0.6
        }
      ]
    },
    "positioning_and_value_proposition": {
      "status": "partial",
      "observed": [],
      "inferred": [
        {
          "field": "positioning",
          "value": "séjour calme vue mer",
          "reason": "slogan et photos",
          "fact_refs": [
            "fact_sea_view"
          ],
          "llm_self_confidence": 0.7
        }
      ]
    },
    "brand_personality_and_voice": {
      "status": "unknown",
      "observed": [],
      "inferred": []
    },
    "digital_presence": {
      "status": "partial",
      "observed": [],
      "inferred": [],
      "notes": [
        "aucun réseau social trouvé dans le profil demo"
      ]
    },
    "content_inventory": {
      "status": "partial",
      "observed": [],
      "inferred": []
    },
    "history_and_events": {
      "status": "not_found",
      "observed": [],
      "inferred": []
    },
    "competitors_and_market": {
      "status": "not_applicable",
      "observed": [],
      "inferred": [],
      "notes": [
        "analyse concurrentielle désactivée (P2)"
      ]
    },
    "business_goals": {
      "status": "unknown",
      "observed": [],
      "inferred": []
    },
    "operational_information": {
      "status": "partial",
      "observed": [],
      "inferred": []
    }
  },
  "coverage": {
    "source_count": 2,
    "document_count": 2,
    "fact_count": 18,
    "facts_used": 6,
    "module_completeness": {
      "identity": 1,
      "locations_and_contact": 0.8,
      "history_and_events": 0
    }
  },
  "contradictions": [],
  "gaps": [
    {
      "module": "history_and_events",
      "description": "Aucune actualité ni événement trouvé",
      "recommended_action": "accept_gap",
      "suggested_query": null
    }
  ],
  "questions_for_user": [
    "L'hôtel propose-t-il un service de réservation en ligne à mettre en avant ?"
  ]
} satisfies BusinessDna
