// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/app-blueprint.json
import type { AppBlueprint } from '../../types/generated'

export default {
  "schema_version": "2.1.0",
  "project_id": "prj_demo",
  "version": 1,
  "parent_version": null,
  "status": "draft",
  "inputs": {
    "business_dna_ref": "business_dna:v1",
    "mobile_strategy_ref": "mobile_strategy:v1",
    "brand_design_ref": "brand_design:v1",
    "content_package_ref": "content_package:v1",
    "capability_registry_ref": "goodbarber_capabilities:v1"
  },
  "app_identity": {
    "name": "Jardins du Golfe",
    "short_description": "L'app de l'hôtel : chambres, réservation et idées de sorties.",
    "language": "fr",
    "icon_asset_ref": "asset_logo",
    "logo_asset_ref": "asset_logo",
    "fact_refs": [
      "fact_name"
    ]
  },
  "strategy": {
    "archetype": "discovery_and_booking",
    "objective_refs": [
      "obj_bookings",
      "obj_discover"
    ],
    "audience_refs": [
      "aud_families",
      "aud_couples"
    ],
    "feature_refs": [
      "feat_rooms",
      "feat_discover"
    ],
    "pitch": "Un hôtel se choisit puis se vit : l'app met la réservation en avant, puis accompagne le séjour avec les lieux à découvrir issus de l'open data."
  },
  "theme": {
    "brand_design_ref": "brand_design:v1",
    "colors": {
      "primary": "#1F5E4B",
      "background": "#FAF7F2",
      "text": "#222222",
      "text_on_primary": "#FFFFFF"
    },
    "fonts": {
      "heading": "Playfair Display",
      "body": "Lato"
    },
    "corner_style": "slightly_rounded"
  },
  "design": {
    "page_transition": "cover",
    "appear_animation": true,
    "haptic_feedback": true,
    "density": "spacious",
    "button_shape": "rounded",
    "thumbnail_shape": "rounded",
    "image_hover": "zoom",
    "header_size": "medium",
    "header_on_scroll": "shrink",
    "title_alignment": "center",
    "map_pin_style": 3,
    "home_hero": {
      "style": "carousel",
      "autoplay_seconds": 5,
      "fullscreen": true,
      "image_effect": "gradient"
    },
    "rationale": "Hôtel de charme : photos plein écran, rythme lent, formes douces comme le site."
  },
  "navigation": {
    "pattern": "tab_bar",
    "items": [
      {
        "label": "Accueil",
        "section_ref": "sec_home",
        "order": 1,
        "icon_keyword": "home"
      },
      {
        "label": "Chambres",
        "section_ref": "sec_rooms",
        "order": 2,
        "icon_keyword": "bed"
      },
      {
        "label": "À découvrir",
        "section_ref": "sec_discover",
        "order": 3,
        "icon_keyword": "map"
      },
      {
        "label": "Contact",
        "section_ref": "sec_contact",
        "order": 4,
        "icon_keyword": "phone"
      }
    ]
  },
  "home": {
    "hero_asset_ref": "asset_hero",
    "headline": "Face au golfe d'Ajaccio",
    "headline_origin": "adapted",
    "subheadline": null,
    "highlight_section_refs": [
      "sec_rooms",
      "sec_discover"
    ],
    "primary_cta": {
      "label": "Réserver",
      "target": "https://jardins-du-golfe.example/reserver"
    }
  },
  "sections": [
    {
      "section_id": "sec_home",
      "section_type": "home",
      "title": "Accueil",
      "purpose": "Point d'entrée",
      "layout_hint": "cards",
      "data_source": {
        "kind": "static_content"
      },
      "content_refs": [
        "cnt_welcome"
      ],
      "asset_refs": [
        "asset_hero"
      ],
      "feature_refs": [],
      "fact_refs": [],
      "priority": 1,
      "rationale": "Accueil obligatoire",
      "contains_generated_content": true,
      "fallback_section_types": []
    },
    {
      "section_id": "sec_rooms",
      "section_type": "rooms_accommodation",
      "title": "Chambres",
      "purpose": "Comparer et réserver",
      "layout_hint": "cards",
      "data_source": {
        "kind": "content_items"
      },
      "content_refs": [
        "cnt_room_family"
      ],
      "asset_refs": [],
      "feature_refs": [
        "feat_rooms"
      ],
      "fact_refs": [
        "fact_family_rooms"
      ],
      "priority": 2,
      "rationale": "Objectif critique : réservation directe",
      "contains_generated_content": false,
      "fallback_section_types": [
        "products",
        "custom_page"
      ],
      "detail_style": "visual"
    },
    {
      "section_id": "sec_discover",
      "section_type": "open_data_discovery",
      "title": "À découvrir",
      "purpose": "Activités autour de l'hôtel",
      "layout_hint": "map",
      "data_source": {
        "kind": "open_data",
        "url": null,
        "open_data_source_ref": "src_od_classement"
      },
      "content_refs": [],
      "asset_refs": [],
      "feature_refs": [
        "feat_discover"
      ],
      "fact_refs": [],
      "priority": 3,
      "rationale": "Valeur ajoutée pendant le séjour + valorisation open data",
      "contains_generated_content": false,
      "fallback_section_types": [
        "map_locations",
        "custom_page"
      ]
    },
    {
      "section_id": "sec_contact",
      "section_type": "contact",
      "title": "Contact",
      "purpose": "Joindre la réception",
      "layout_hint": "detail_page",
      "data_source": {
        "kind": "content_items"
      },
      "content_refs": [
        "cnt_contact"
      ],
      "asset_refs": [],
      "feature_refs": [],
      "fact_refs": [
        "fact_phone"
      ],
      "priority": 4,
      "rationale": "Information pratique indispensable",
      "contains_generated_content": false,
      "fallback_section_types": [
        "custom_page"
      ]
    }
  ],
  "selection": {
    "final_decision_ref": "final_decision_package:v1"
  },
  "decision_log": [
    {
      "decision": "Pas de rubrique Actualités",
      "rationale": "Aucune actualité trouvée ; une rubrique vide nuirait à l'expérience",
      "fact_refs": [],
      "alternatives_considered": [
        "Générer des actualités (refusé : invention de faits)"
      ],
      "decided_by": "agent"
    }
  ]
} satisfies AppBlueprint
