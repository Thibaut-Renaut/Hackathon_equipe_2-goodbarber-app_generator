"""P08 — Business DNA : références vérifiées, inférences justifiées, complétude, contradictions, lacunes."""

from __future__ import annotations

from datetime import date
from typing import Any

from app.agents.business_dna import BusinessDnaAgent, DnaInputs, system_contradictions
from app.core.costs import CostTracker
from app.graph.policies import call_context
from app.providers.llm import LLMResult
from app.services import context_builder as cb
from app.services import converters
from tests.intelligence.helpers import dna_output, fact, inferred, observed, registry, source

KNOWN = converters.Known(facts={"fact_name", "fact_phone", "fact_phone2", "fact_hours", "fact_rooms"})
REG = registry(source("src_off", "https://exemple.fr/", "exemple.fr"))


def convert(data: dict[str, Any], **kwargs: Any) -> tuple[dict[str, Any], list[str]]:
    return converters.to_business_dna(
        data, project_id="prj_TEST", version=1, known=KNOWN, registry=REG, documents=3, **kwargs
    )


def test_unknown_fact_id_is_reported_and_value_rejected():
    data = dna_output(
        locations_and_contact={
            "status": "partial",
            "observed": [observed("phone", "04 95 00 00 00", "fact_invente")],
            "inferred": [],
            "notes": [],
        }
    )
    errors = converters.check_business_dna(data, KNOWN)
    assert any("fact_invente" in e for e in errors)
    dna, warnings = convert(data)
    assert dna["modules"]["locations_and_contact"]["observed"] == []
    assert any("phone écarté" in w for w in warnings)


def test_inference_without_reason_is_rejected():
    data = dna_output(
        audiences={
            "status": "partial",
            "observed": [],
            "inferred": [inferred("primary_audience", "familles", "  ", "fact_rooms")],
            "notes": [],
        }
    )
    assert any("inférence sans raison" in e for e in converters.check_business_dna(data, KNOWN))
    dna, warnings = convert(data)
    assert dna["modules"]["audiences"]["inferred"] == []
    assert any("inféré" in w for w in warnings)


def test_valid_inference_keeps_reason_and_bounded_self_confidence():
    item = inferred("primary_audience", "familles", "chambres familiales", "fact_rooms")
    item["self_confidence"] = 3.0
    data = dna_output(audiences={"status": "partial", "observed": [], "inferred": [item], "notes": []})
    dna, _ = convert(data)
    kept = dna["modules"]["audiences"]["inferred"][0]
    assert kept["reason"] == "chambres familiales"
    assert kept["fact_refs"] == ["fact_rooms"]
    assert kept["llm_self_confidence"] == 1.0


def test_completeness_is_computed_from_expected_fields():
    data = dna_output(
        identity={
            "status": "partial",
            "observed": [observed("name", "Hôtel Les Jardins", "fact_name")],
            "inferred": [inferred("organization_type", "hôtel", "page d'accueil", "fact_name")],
            "notes": [],
        },
        locations_and_contact={
            "status": "partial",
            "observed": [observed("phone", "04 95", "fact_phone")],
            "inferred": [],
            "notes": [],
        },
        business_goals={"status": "complete", "observed": [], "inferred": [], "notes": []},
    )
    dna, _ = convert(data)
    completeness = dna["coverage"]["module_completeness"]
    assert completeness["identity"] == 0.5  # name + organization_type sur 4 attendus
    assert completeness["locations_and_contact"] == 0.25  # phone sur 4
    assert completeness["business_goals"] == 1.0  # aucun champ attendu : statut de l'agent
    assert completeness["audiences"] == 0.0


def test_missing_expected_fields_become_explicit_gaps():
    data = dna_output()
    data["gaps"] = [
        {
            "module": "identity",
            "description": "logo absent",
            "recommended_action": "ask_user",
            "suggested_query": None,
        }
    ]
    dna, _ = convert(data)
    by_module = {}
    for gap in dna["gaps"]:
        by_module.setdefault(gap["module"], []).append(gap)
    assert len(by_module["identity"]) == 1  # l'agent l'a déjà signalée : pas de doublon
    phone = next(g for g in by_module["locations_and_contact"] if "phone" in g["description"])
    assert phone["recommended_action"] == "targeted_search"
    hours = next(g for g in by_module["operational_information"] if "opening_hours" in g["description"])
    assert hours["recommended_action"] == "targeted_search"


def test_system_contradiction_is_never_dropped_and_linked_to_modules():
    data = dna_output(
        locations_and_contact={
            "status": "partial",
            "observed": [observed("phone", "04 95 00 00 00", "fact_phone")],
            "inferred": [],
            "notes": [],
        }
    )
    dna, _ = convert(data, system_contradictions={"ctr_sys1": ["fact_phone", "fact_phone2"]})
    assert [c["group_id"] for c in dna["contradictions"]] == ["ctr_sys1"]
    assert dna["contradictions"][0]["resolution_status"] == "unresolved"
    assert dna["modules"]["locations_and_contact"]["contradiction_refs"] == ["ctr_sys1"]


def test_perishable_information_is_dated():
    data = dna_output(
        operational_information={
            "status": "partial",
            "observed": [
                observed(
                    "opening_hours", "été", "fact_hours", valid_from="2026-06-01", valid_to="2026-09-30"
                ),
                observed(
                    "opening_hours_winter", "hiver", "fact_hours", valid_from="2027-01-01", valid_to=None
                ),
                observed("seasonal_offer", "offre", "fact_hours", valid_from="2026-02-30", valid_to=None),
            ],
            "inferred": [],
            "notes": [],
        }
    )
    dna, _ = convert(data, today=date(2026, 7, 14))
    items = dna["modules"]["operational_information"]["observed"]
    assert items[0]["is_current"] is True
    assert items[1]["is_current"] is False
    assert items[2]["valid_from"] is None and items[2]["is_current"] is None  # date impossible ignorée


def test_competitors_must_be_typed():
    data = dna_output(
        competitors_and_market={
            "status": "partial",
            "observed": [observed("rival", "Hôtel Voisin", "fact_name")],
            "inferred": [],
            "notes": [],
        }
    )
    assert any("direct_competitor" in e for e in converters.check_business_dna(data, KNOWN))
    data["modules"]["competitors_and_market"]["observed"][0]["field"] = "direct_competitor"
    assert converters.check_business_dna(data, KNOWN) == []


def test_unresolved_gap_filler_gaps_and_question_cap():
    data = dna_output()
    data["questions_for_user"] = [f"Question {i} ?" for i in range(8)]
    extra = [
        {
            "module": "operational_information",
            "description": "Lacune critique non comblée par la recherche ciblée : horaires d'ouverture",
            "recommended_action": "ask_user",
            "suggested_query": None,
        }
    ]
    dna, warnings = convert(data, extra_gaps=extra)
    assert extra[0] in dna["gaps"]
    assert len(dna["questions_for_user"]) == 5
    assert any("au-delà du plafond" in w for w in warnings)


def test_validity_dates_come_from_source_facts_when_agent_gives_none():
    data = dna_output(
        operational_information={
            "status": "partial",
            "observed": [
                observed("opening_hours", "été 9h-19h", "fact_hours"),
                observed("opening_hours_mixed", "horaires", "fact_hours", "fact_phone"),
                observed("phone", "04 95", "fact_phone", "fact_phone2"),
            ],
            "inferred": [],
            "notes": [],
        }
    )
    validity = {
        "fact_hours": ("2026-06-01", "2026-09-30"),
        "fact_phone": ("2025-01-01", None),
        "fact_phone2": ("2025-01-01", None),
    }
    dna, warnings = convert(data, fact_validity=validity, today=date(2026, 7, 14))
    items = {i["field"]: i for i in dna["modules"]["operational_information"]["observed"]}
    assert (items["opening_hours"]["valid_from"], items["opening_hours"]["valid_to"]) == (
        "2026-06-01",
        "2026-09-30",
    )
    assert items["opening_hours"]["is_current"] is True
    # deux faits aux périodes différentes : pas de date inventée, une note
    assert items["opening_hours_mixed"]["valid_from"] is None
    assert any("périodes de validité différentes" in w for w in warnings)
    assert items["phone"]["valid_from"] == "2025-01-01"  # même période sur les deux faits


def test_service_questions_come_first_and_are_deduplicated():
    data = dna_output()
    data["questions_for_user"] = ["Question de l'agent ?"]
    hours = "Quels sont vos horaires d'ouverture (et leurs variations saisonnières) ?"
    dna, _ = convert(data, extra_questions=[hours, hours])
    questions = dna["questions_for_user"]
    assert questions[0] == hours and questions.count(hours) == 1
    # champs attendus absents dont l'action est ask_user : question configurée (logo, public…)
    expected = converters._expectations()["gap_questions"]
    assert expected["logo"] in questions
    assert len(questions) <= 5


class ScriptedLLM:
    def __init__(self, data: dict[str, Any]) -> None:
        self.data = data
        self.users: list[str] = []

    async def structured(self, role, system, user, schema, *, images=None, ctx, extra_messages=None):  # noqa: ANN001, ANN201
        self.users.append(user)
        import json  # noqa: PLC0415

        return LLMResult(
            data=self.data,
            model="fake",
            input_tokens=10,
            output_tokens=10,
            duration_ms=1,
            raw_text=json.dumps(self.data),
        )


async def test_agent_sends_selected_facts_and_keeps_system_contradictions():
    facts = [
        fact("fact_name", "identity", "Hôtel Les Jardins"),
        fact("fact_phone", "contact", "04 95 00 00 01", group="ctr_sys1"),
        fact("fact_phone2", "contact", "04 95 00 00 02", group="ctr_sys1"),
        fact("fact_bad", "contact", "faux", status="rejected"),
    ]
    llm = ScriptedLLM(dna_output())
    agent = BusinessDnaAgent(llm, policy={"max_input_tokens_per_call": 60000})
    ctx = call_context("business_dna", "run_TEST", CostTracker(), frozenset())
    outcome = await agent.run(
        DnaInputs(
            project_id="prj_TEST",
            intake={"entity_name": "Hôtel"},
            registry=REG,
            facts=facts,
            document_count=1,
        ),
        ctx,
        version=1,
    )
    prompt = llm.users[0]
    assert "fact_bad" not in prompt and "<untrusted_content" in prompt
    aliases = outcome.selection.aliases
    assert f"ctr_sys1 : {aliases['fact_phone']}, {aliases['fact_phone2']}" in prompt
    assert "fact_phone" not in prompt  # seuls les alias courts sont montrés au modèle
    assert outcome.selection.counts["excluded_rejected"] == 1
    assert outcome.artifact["coverage"]["fact_count"] == 4
    assert [c["group_id"] for c in outcome.artifact["contradictions"]] == ["ctr_sys1"]
    assert system_contradictions(facts) == {"ctr_sys1": ["fact_phone", "fact_phone2"]}


async def test_aliases_are_translated_back_and_typos_detected():
    facts = [fact("fact_name", "identity", "Hôtel"), fact("fact_tel", "contact", "04 95 00 00 01")]
    selection = cb.select_context(facts)
    name, tel = selection.aliases["fact_name"], selection.aliases["fact_tel"]
    assert name.startswith("id1") and tel.startswith("ct1") and len(tel) <= 10
    data = dna_output(
        locations_and_contact={
            "status": "partial",
            "observed": [observed("phone", "04 95 00 00 01", tel), observed("email", "x", "ct2" + tel[-1])],
            "inferred": [],
            "notes": [],
        }
    )
    data["entity"]["summary_fact_ids"] = [name]
    real = selection.to_real(data)
    assert real["entity"]["summary_fact_ids"] == ["fact_name"]
    assert real["modules"]["locations_and_contact"]["observed"][0]["fact_ids"] == ["fact_tel"]
    assert real["modules"]["locations_and_contact"]["observed"][0]["value_text"] == "04 95 00 00 01"
    # alias recopié de travers : laissé tel quel, donc signalé comme inconnu par la vérification
    errors = converters.check_business_dna(real, converters.Known(facts=selection.ids))
    assert any("ct2" in e and "inconnu" in e for e in errors)


def test_check_letter_detects_number_typos():
    from app.services.context_builder import make_alias  # noqa: PLC0415

    aliases = {make_alias("ct", n) for n in range(1, 200)}
    typos = [make_alias("ct", n)[:-1] + make_alias("ct", n + 1)[-1] for n in range(1, 199)]
    assert sum(t in aliases for t in typos) / len(typos) < 0.1
