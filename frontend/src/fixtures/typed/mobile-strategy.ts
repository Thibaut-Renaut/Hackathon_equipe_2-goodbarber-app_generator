// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/mobile-strategy.json
import type { MobileStrategy } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "version": 1,
  "business_dna_ref": "business_dna:v1",
  "app_archetype": "discovery_and_booking",
  "objectives": [
    {
      "objective_id": "obj_bookings",
      "objective": "Faciliter la réservation directe",
      "priority": "critical",
      "origin": "inferred",
      "audience_refs": [
        "aud_families",
        "aud_couples"
      ],
      "evidence_refs": [
        "fact_booking_link"
      ],
      "success_indicator": "clics vers la réservation",
      "rationale": "Un lien de réservation est présent sur toutes les pages"
    },
    {
      "objective_id": "obj_discover",
      "objective": "Faire découvrir la région pendant le séjour",
      "priority": "high",
      "origin": "inferred",
      "audience_refs": [
        "aud_families"
      ],
      "evidence_refs": [
        "fact_family_rooms"
      ],
      "success_indicator": null,
      "rationale": "Clientèle touristique ; données ouvertes disponibles"
    }
  ],
  "audience_journeys": [
    {
      "audience_ref": "aud_families",
      "scenario": "Préparer puis vivre le séjour",
      "steps": [
        {
          "step": "Choisir une chambre",
          "user_need": "Comparer les chambres",
          "section_type_candidates": [
            "rooms_accommodation"
          ]
        },
        {
          "step": "Sur place",
          "user_need": "Trouver quoi faire autour",
          "section_type_candidates": [
            "open_data_discovery",
            "map_locations"
          ]
        }
      ]
    }
  ],
  "feature_recommendations": [
    {
      "feature_id": "feat_rooms",
      "feature": "Catalogue des chambres avec réservation",
      "user_need": "Comparer et réserver",
      "business_value": "Réservations directes",
      "objective_refs": [
        "obj_bookings"
      ],
      "audience_refs": [
        "aud_families",
        "aud_couples"
      ],
      "priority": "critical",
      "effort": "low",
      "content_available": "yes",
      "risk": null,
      "evidence_refs": [
        "fact_family_rooms"
      ],
      "section_type_candidates": [
        "rooms_accommodation",
        "products"
      ],
      "uses_open_data": false
    },
    {
      "feature_id": "feat_discover",
      "feature": "À découvrir autour de l'hôtel (open data)",
      "user_need": "Activités à proximité",
      "business_value": "Valeur ajoutée pendant le séjour",
      "objective_refs": [
        "obj_discover"
      ],
      "audience_refs": [
        "aud_families"
      ],
      "priority": "high",
      "effort": "medium",
      "content_available": "partial",
      "risk": "Qualité des données ouvertes variable",
      "evidence_refs": [],
      "section_type_candidates": [
        "open_data_discovery",
        "map_locations"
      ],
      "uses_open_data": true
    }
  ],
  "open_data_opportunities": [
    {
      "source_ref": "src_od_classement",
      "use_case": "Afficher le classement officiel comme preuve de qualité",
      "feature_ref": null
    }
  ],
  "open_questions": []
} satisfies MobileStrategy
