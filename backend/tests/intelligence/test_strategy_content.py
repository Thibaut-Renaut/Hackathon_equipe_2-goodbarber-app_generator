"""P08 — stratégie (besoin expliqué, objectifs non inventés), contenus (faits non sourcés), contexte."""

from __future__ import annotations

from typing import Any

from app.services import context_builder as cb
from app.services import converters
from tests.intelligence.helpers import content_item, fact

AUD = "aud_familles"


def strategy_output(**overrides: Any) -> dict[str, Any]:
    data = {
        "app_archetype": "discovery_and_booking",
        "objectives": [
            {
                "key": "o1",
                "objective": "Augmenter les réservations directes",
                "priority": "high",
                "origin": "observed",
                "audience_ids": [AUD],
                "fact_ids": ["fact_booking"],
                "success_indicator": "réservations via l'app",
                "rationale": "réservation en ligne observée",
            }
        ],
        "audience_journeys": [],
        "feature_recommendations": [
            {
                "key": "f1",
                "feature": "Chambres",
                "user_need": "Choisir une chambre",
                "business_value": "réservations",
                "objective_keys": ["o1"],
                "audience_ids": [AUD],
                "priority": "high",
                "effort": "low",
                "content_available": "yes",
                "risk": None,
                "fact_ids": ["fact_booking"],
                "section_type_candidates": ["rooms_accommodation"],
                "uses_open_data": False,
            }
        ],
        "open_data_opportunities": [],
        "open_questions": [],
    }
    data.update(overrides)
    return data


STRAT_KNOWN = converters.Known(facts={"fact_booking"}, audiences={AUD}, open_data_sources={"src_od"})


def to_strategy(data: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    return converters.to_mobile_strategy(
        data, project_id="prj_TEST", version=1, dna_ref="business_dna:v1", known=STRAT_KNOWN
    )


def test_feature_without_user_need_is_rejected():
    data = strategy_output()
    extra = dict(data["feature_recommendations"][0], key="f2", feature="Jeu concours", user_need=" ")
    data["feature_recommendations"].append(extra)
    assert any("besoin utilisateur" in e for e in converters.check_mobile_strategy(data, STRAT_KNOWN))
    strategy, warnings = to_strategy(data)
    assert [f["feature"] for f in strategy["feature_recommendations"]] == ["Chambres"]
    assert any("Jeu concours" in w for w in warnings)


def test_observed_objective_without_fact_becomes_inferred():
    data = strategy_output()
    data["objectives"][0]["fact_ids"] = ["fact_inconnu"]
    assert converters.check_mobile_strategy(data, STRAT_KNOWN)
    strategy, warnings = to_strategy(data)
    assert strategy["objectives"][0]["origin"] == "inferred"
    assert strategy["objectives"][0]["evidence_refs"] == []
    assert any("requalifié" in w for w in warnings)


def test_feature_without_content_is_low_priority_and_open_data_linked():
    data = strategy_output(
        open_data_opportunities=[{"source_id": "src_od", "use_case": "carte des plages", "feature_key": "f1"}]
    )
    data["feature_recommendations"][0]["content_available"] = "no"
    strategy, warnings = to_strategy(data)
    feature = strategy["feature_recommendations"][0]
    assert feature["priority"] == "low"
    assert strategy["open_data_opportunities"][0]["feature_ref"] == feature["feature_id"]
    assert any("priorité basse" in w for w in warnings)


# -- contenus -------------------------------------------------------------------------------------------

CONTENT_KNOWN = converters.Known(
    facts={"fact_room", "fact_price"}, documents={"doc_home"}, assets={"asset_ok"}
)
FACT_TEXT = "Chambre Mer\nvue sur le golfe\n120 € la nuit\nPorticcio"


def to_package(*items: dict[str, Any], doc_text: str = "") -> tuple[dict[str, Any], list[str]]:
    return converters.to_content_package(
        {"items": list(items), "gaps": []},
        project_id="prj_TEST",
        version=1,
        known=CONTENT_KNOWN,
        fact_text=FACT_TEXT,
        doc_text=doc_text,
        language="fr",
    )


def test_generated_content_with_unsourced_price_needs_review_with_warning():
    item = content_item(
        origin_type="generated_proposal",
        content_type="promotion",
        title="Offre de printemps",
        body_markdown="Profitez de la chambre à 89 € avec le Spa Marina.",
        fact_ids=["fact_price"],
        source_document_ids=[],
        generation_disclosure="Texte proposé à partir des tarifs",
    )
    package, warnings = to_package(item)
    out = package["items"][0]
    assert out["status"] == "needs_review"
    assert any("89" in n and "Marina" in n for n in out["editorial_notes"])
    assert any("à relire" in w and "89" in w for w in warnings)


def test_generated_content_with_sourced_values_has_no_warning():
    item = content_item(
        origin_type="generated_proposal",
        title="Nos chambres",
        body_markdown="La Chambre Mer à 120 € offre une vue sur le golfe de Porticcio.",
        generation_disclosure="Résumé proposé",
    )
    package, warnings = to_package(item)
    assert package["items"][0]["editorial_notes"] == []
    assert not any("à relire" in w for w in warnings)


def test_adapted_content_with_unsourced_number_and_price_is_flagged():
    item = content_item(
        body_markdown="Chambre de 35 m² avec vue sur le golfe.",
        offer={"price_amount": 99, "currency": "EUR", "price_label": "99 € la nuit", "booking_url": None},
    )
    package, warnings = to_package(item)
    out = package["items"][0]
    assert out["status"] == "needs_review"
    assert out["offer"]["price"] is None
    assert any("35" in n for n in out["editorial_notes"])
    # le même nombre présent dans un extrait de document fourni n'est pas signalé
    package, _ = to_package(content_item(body_markdown="Chambre de 35 m²."), doc_text="Superficie : 35 m²")
    assert package["items"][0]["status"] == "ready"


def test_sourced_price_is_structured():
    offer = {"price_amount": 120, "currency": "EUR", "price_label": "120 € la nuit", "booking_url": None}
    package, _ = to_package(content_item(offer=offer))
    assert package["items"][0]["offer"]["price"] == {"amount": 120, "currency": "EUR", "conditions": None}
    assert package["items"][0]["status"] == "ready"


def test_event_without_date_is_invalid():
    item = content_item(content_type="event", title="Soirée corse", event=None)
    assert any("date de début" in e for e in converters.check_content_items({"items": [item]}, CONTENT_KNOWN))
    bad = content_item(
        content_type="event",
        title="Soirée corse",
        event={"start": "bientôt", "end": None, "all_day": False, "registration_url": None},
    )
    package, warnings = to_package(bad)
    assert package["items"] == []
    assert any("sans date de début" in w for w in warnings)


def test_event_with_date_only_is_all_day():
    item = content_item(
        content_type="event",
        title="Soirée corse",
        event={"start": "2026-07-14", "end": None, "all_day": False, "registration_url": None},
    )
    package, _ = to_package(item)
    event = package["items"][0]["event"]
    assert event["start"] == "2026-07-14T00:00:00Z" and event["all_day"] is True


def test_restricted_assets_are_never_offered():
    assets = [
        {"asset_id": "asset_ok", "reuse_status": "owned_by_entity_presumed"},
        {"asset_id": "asset_restricted", "reuse_status": "restricted"},
        {"asset_id": "asset_no", "reuse_status": "not_reusable"},
    ]
    assert [a["asset_id"] for a in cb.reusable_assets(assets)] == ["asset_ok"]
    item = content_item(asset_ids=["asset_ok", "asset_restricted"])
    assert any(
        "asset_restricted" in e for e in converters.check_content_items({"items": [item]}, CONTENT_KNOWN)
    )
    package, _ = to_package(item)
    assert package["items"][0]["asset_refs"] == ["asset_ok"]


def test_unsourced_heuristic():
    assert converters.unsourced("Le 14 juillet à Ajaccio", "Ajaccio, 14/07", names=True) == []
    assert converters.unsourced("Prix : 12,50 €", "12.5 euros", names=False) == []
    assert converters.unsourced("Prix : 1 250 €", "1250", names=False) == []
    assert converters.unsourced("Ouvert depuis 1987 avec Marc Dupont", "ouvert", names=True) == [
        "1987",
        "Marc",
        "Dupont",
    ]
    assert converters.unsourced("Bienvenue. Profitez de 2 chambres", "", names=True) == []


# -- sélection de contexte ------------------------------------------------------------------------------


def test_context_selection_respects_budget_order_and_counts():
    facts = [
        fact("fact_z_media", "media", "photo"),
        fact("fact_b_contact", "contact", "04 95 00 00 00", confidence=0.4),
        fact("fact_a_contact", "contact", "contact@exemple.fr", confidence=0.9),
        fact("fact_name", "identity", "Hôtel"),
        fact("fact_rej", "identity", "faux", status="rejected"),
        fact("fact_dup", "contact", "doublon", duplicate_of="fact_a_contact"),
    ]
    full = cb.select_context(facts)
    assert [f["fact_id"] for f in full.facts] == [
        "fact_name",
        "fact_a_contact",
        "fact_b_contact",
        "fact_z_media",
    ]
    assert full.counts["excluded_rejected"] == 1 and full.counts["excluded_duplicates"] == 1
    one_line = cb.estimate_tokens(cb.facts_table([facts[3]], cb.DEFAULT_COLUMNS) + "\n")
    tight = cb.select_context(facts, budget_tokens=one_line)
    assert [f["fact_id"] for f in tight.facts] == ["fact_name"]
    assert tight.counts["dropped_budget"] == 3
    assert tight.counts["estimated_tokens"] <= one_line
    assert "tokens estimés" in tight.rule and "1/6" in tight.summary()


def test_budget_comes_from_policy_and_config():
    assert cb.budget_for("business_dna", {"max_input_tokens_per_call": 10000}) == 7000
    assert cb.budget_for("business_dna", {"max_input_tokens_per_call": None}) is None
    assert cb.budget_for("inconnu", {"max_input_tokens_per_call": 10000}) is None


def test_target_section_without_content_gets_explicit_gap():
    item = content_item(content_type="room")
    data = {
        "items": [item],
        "gaps": [{"description": "pas de FAQ", "section_type": "faq", "proposed_action": "ask_user"}],
    }
    package, warnings = converters.to_content_package(
        data,
        project_id="prj_TEST",
        version=1,
        known=CONTENT_KNOWN,
        fact_text=FACT_TEXT,
        language="fr",
        target_sections=["rooms_accommodation", "events", "faq", "home", "events"],
    )
    gaps = {g["section_type"]: g for g in package["gaps"]}
    # rooms alimentée, faq déjà signalée par l'agent, home hors table : seule events reçoit une lacune
    assert set(gaps) == {"faq", "events"}
    assert gaps["events"]["proposed_action"] == "leave_section_out"
    assert gaps["faq"]["proposed_action"] == "ask_user"
    assert sum("events" in w for w in warnings) == 1
