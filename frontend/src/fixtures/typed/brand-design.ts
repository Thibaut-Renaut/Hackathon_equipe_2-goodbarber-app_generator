// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/brand-design.json
import type { BrandDesign } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "version": 1,
  "logos": {
    "status": "found",
    "primary_logo_ref": "asset_logo",
    "variant_refs": [],
    "favicon_ref": null,
    "app_icon_candidate_ref": "asset_logo",
    "selection_reason": "SVG dans le header, lié à l'accueil, alt = nom de l'hôtel"
  },
  "design_tokens": {
    "colors": [
      {
        "token": "color-1",
        "value": "#1F5E4B",
        "role": "primary",
        "observation_type": "browser_computed",
        "observed_on": [
          "header",
          "button.primary"
        ],
        "occurrences": 14,
        "source_refs": [
          "doc_home",
          "doc_rooms"
        ]
      },
      {
        "token": "color-2",
        "value": "#FAF7F2",
        "role": "background",
        "observation_type": "browser_computed",
        "observed_on": [
          "body"
        ],
        "occurrences": 2,
        "source_refs": [
          "doc_home"
        ]
      },
      {
        "token": "color-3",
        "value": "#222222",
        "role": "text",
        "observation_type": "browser_computed",
        "observed_on": [
          "body",
          "p"
        ],
        "occurrences": 40,
        "source_refs": [
          "doc_home"
        ]
      }
    ],
    "typography": [
      {
        "role": "heading",
        "font_family": "Playfair Display",
        "fallbacks": [
          "serif"
        ],
        "font_source": "google_fonts",
        "font_asset_ref": null,
        "weight": "700",
        "size": "40px",
        "line_height": "1.2",
        "letter_spacing": null,
        "text_transform": null,
        "observation_type": "browser_computed",
        "source_refs": [
          "doc_home"
        ]
      },
      {
        "role": "body",
        "font_family": "Lato",
        "fallbacks": [
          "sans-serif"
        ],
        "font_source": "google_fonts",
        "font_asset_ref": null,
        "weight": "400",
        "size": "16px",
        "line_height": "1.6",
        "letter_spacing": null,
        "text_transform": null,
        "observation_type": "browser_computed",
        "source_refs": [
          "doc_home"
        ]
      }
    ],
    "radii": [
      {
        "token": "radius-button",
        "value": "4px",
        "observation_type": "browser_computed",
        "source_refs": [
          "doc_home"
        ]
      }
    ],
    "shadows": [],
    "spacing": [],
    "breakpoints": []
  },
  "mobile_theme": {
    "colors": {
      "primary": {
        "value": "#1F5E4B",
        "origin": "observed",
        "based_on_token": "color-1",
        "reason": null
      },
      "background": {
        "value": "#FAF7F2",
        "origin": "observed",
        "based_on_token": "color-2",
        "reason": null
      },
      "text": {
        "value": "#222222",
        "origin": "observed",
        "based_on_token": "color-3",
        "reason": null
      },
      "text_on_primary": {
        "value": "#FFFFFF",
        "origin": "generated_proposal",
        "based_on_token": null,
        "reason": "contraste AA sur primary"
      }
    },
    "fonts": {
      "heading": {
        "family": "Playfair Display",
        "origin": "observed",
        "fallback": "serif",
        "reason": null
      },
      "body": {
        "family": "Lato",
        "origin": "observed",
        "fallback": "sans-serif",
        "reason": null
      }
    },
    "corner_style": "slightly_rounded",
    "photo_style": "paysages lumineux, mer et végétation",
    "style_keywords": [
      "méditerranéen",
      "élégant",
      "naturel"
    ],
    "contrast_checks": [
      {
        "foreground": "#FFFFFF",
        "background": "#1F5E4B",
        "ratio": 7.6,
        "passes_aa": true
      }
    ]
  },
  "visual_observations": [
    {
      "observation": "Photos dominées par la mer et le vert de la végétation",
      "observation_type": "vision_inferred",
      "evidence_refs": [
        "asset_hero"
      ]
    }
  ],
  "proposals": [
    {
      "proposal": "Utiliser la photo de vue mer en en-tête d'accueil",
      "rationale": "Image de meilleure qualité et la plus représentative",
      "based_on_refs": [
        "asset_hero"
      ]
    }
  ],
  "coverage": {
    "pages_sampled": 2,
    "logos_found": 1,
    "images_found": 23,
    "elements_measured": 38,
    "screenshots_examined": 1,
    "vision_calls": 1,
    "missing_items": [
      "favicon",
      "icônes"
    ]
  }
} satisfies BrandDesign
