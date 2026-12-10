// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/content-package.json
import type { ContentPackage } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "version": 1,
  "items": [
    {
      "content_id": "cnt_room_family",
      "content_type": "room",
      "origin_type": "adapted",
      "title": "Chambre familiale",
      "summary": "Jusqu'à 4 personnes, terrasse sur le jardin.",
      "body": "Chambre de 28 m² pouvant accueillir 4 personnes, avec terrasse sur le jardin.",
      "body_format": "plain",
      "language": "fr",
      "category_ref": "rooms",
      "event": null,
      "offer": {
        "price": {
          "amount": 140,
          "currency": "EUR",
          "conditions": "par nuit, hors saison"
        },
        "price_label": "dès 140 € / nuit",
        "availability": null,
        "booking_url": "https://jardins-du-golfe.example/reserver"
      },
      "place": null,
      "contact_points": [],
      "links": [],
      "source_document_refs": [
        "doc_rooms"
      ],
      "fact_refs": [
        "fact_family_rooms",
        "fact_price_family"
      ],
      "asset_refs": [],
      "published_at": null,
      "valid_until": null,
      "status": "ready",
      "generation_disclosure": "Texte reformulé à partir du site officiel.",
      "editorial_notes": []
    },
    {
      "content_id": "cnt_contact",
      "content_type": "contact",
      "origin_type": "existing",
      "title": "Nous contacter",
      "summary": null,
      "body": null,
      "body_format": "plain",
      "language": "fr",
      "category_ref": null,
      "event": null,
      "offer": null,
      "place": {
        "address": {
          "street": null,
          "postal_code": "20166",
          "city": "Porticcio",
          "region": "Corse",
          "country": "FR",
          "formatted": "Porticcio, 20166"
        },
        "geo": null,
        "opening_hours": []
      },
      "contact_points": [
        {
          "kind": "phone",
          "value": "+33495000000",
          "label": "Réception"
        }
      ],
      "links": [],
      "source_document_refs": [
        "doc_home"
      ],
      "fact_refs": [
        "fact_phone"
      ],
      "asset_refs": [],
      "status": "ready",
      "generation_disclosure": null,
      "editorial_notes": []
    },
    {
      "content_id": "cnt_welcome",
      "content_type": "page",
      "origin_type": "generated_proposal",
      "title": "Bienvenue",
      "summary": null,
      "body": "Bienvenue dans l'application de l'hôtel. Retrouvez nos chambres et nos idées de sorties autour de Porticcio.",
      "body_format": "plain",
      "language": "fr",
      "category_ref": null,
      "event": null,
      "offer": null,
      "place": null,
      "contact_points": [],
      "links": [],
      "source_document_refs": [],
      "fact_refs": [],
      "asset_refs": [
        "asset_hero"
      ],
      "status": "needs_review",
      "generation_disclosure": "Texte généré par IA, à valider.",
      "editorial_notes": [
        "Aucun fait nouveau introduit."
      ]
    }
  ],
  "categories": [
    {
      "category_id": "rooms",
      "label": "Chambres",
      "content_refs": [
        "cnt_room_family"
      ]
    }
  ],
  "gaps": [
    {
      "description": "Aucune actualité",
      "section_type": "news",
      "proposed_action": "leave_section_out"
    }
  ]
} satisfies ContentPackage
