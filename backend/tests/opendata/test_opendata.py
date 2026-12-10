"""P05 — open data : jeu consacré à l'entité, lignes filtrées par nom (+ commune), licence conservée."""

from __future__ import annotations

import json
from typing import Any

from app.contracts.schema_registry import validate
from app.core.errors import AppError, ErrorCode
from app.providers.base import ProviderCallContext
from app.services.opendata import OpenDataService, records_document
from app.storage.files import ProjectPaths

CONFIG = {
    "portals": [
        {
            "id": "data_corsica",
            "label": "data.corsica",
            "base_url": "https://www.data.corsica/data-fair/api/v1",
        }
    ],
    "known_datasets": [],
}
LICENSE = {
    "title": "Licence Ouverte / Open Licence version 2.0",
    "href": "https://www.etalab.gouv.fr/licence",
}


class FakeDataFair:
    def __init__(self, datasets: list[dict[str, Any]], lines: dict[str, list[dict[str, Any]]], fail=False):
        self.datasets, self._lines, self.fail = datasets, lines, fail
        self.line_queries: list[tuple[str, str | None]] = []

    async def search_datasets(self, base_url, q, size, ctx):
        if self.fail:
            raise AppError(ErrorCode.provider_error, "panne", True, "data_fair")
        return self.datasets

    async def lines(self, base_url, dataset_id, *, q=None, size=20, after=None, ctx=None):
        self.line_queries.append((dataset_id, q))
        rows = self._lines.get(dataset_id, [])
        return {"total": len(rows), "results": rows, "next": None}


def ctx():
    return ProviderCallContext(run_id="run_t", node_id="source_discovery")


async def test_dataset_about_entity_takes_its_rows_and_keeps_license(tmp_path):
    client = FakeDataFair(
        [{"id": "gtfs", "title": "GTFS - Programme des rotations Corsica Ferries", "license": LICENSE}],
        {
            "gtfs": [
                {"route_long_name": "Bastia - Piombino", "_id": "1"},
                {"route_long_name": "Ajaccio - Toulon"},
            ]
        },
    )
    outcome = await OpenDataService(client, CONFIG, max_datasets=3).find("Corsica Ferries", None, ctx())
    match = outcome.matches[0]
    assert match.match == "dataset_about_entity" and client.line_queries == [("gtfs", None)]
    assert match.source["open_data"]["license"] == LICENSE["title"]
    assert match.rows[0] == {"route_long_name": "Bastia - Piombino"}  # champs techniques Data Fair retirés
    paths = ProjectPaths("prj_01TESTOPENDATA00000000000", root=tmp_path).ensure()
    document, row = records_document("prj_01TESTOPENDATA00000000000", match, paths)
    assert validate("source-document", document) == []
    assert document["document_type"] == "open_data_record" and row["status"] == "crawled"
    markdown = (paths.root / document["storage"]["markdown_path"]).read_text(encoding="utf-8")
    assert "Licence Ouverte" in markdown and "Bastia - Piombino" in markdown
    raw = json.loads((paths.raw / f"{document['document_id']}.json").read_text(encoding="utf-8"))
    assert raw["dataset"]["license"] == LICENSE["title"]


async def test_rows_must_match_name_and_commune_ranks_first():
    client = FakeDataFair(
        [{"id": "hebergements", "title": "Hébergements touristiques", "license": LICENSE}],
        {
            "hebergements": [
                {"nom": "Hôtel du Golfe", "commune": "Porto-Vecchio"},
                {"nom": "Golf Hôtel", "commune": "Ajaccio"},  # nom différent : écarté
                {"nom": "HOTEL DU GOLFE", "commune": "Ajaccio"},
            ]
        },
    )
    outcome = await OpenDataService(client, CONFIG, max_datasets=3).find("Hôtel du Golfe", "Ajaccio", ctx())
    match = outcome.matches[0]
    assert match.match == "rows_matching_name" and client.line_queries == [("hebergements", "Hôtel du Golfe")]
    assert [r["commune"] for r in match.rows] == ["Ajaccio", "Porto-Vecchio"]
    assert match.source["open_data"]["match_query"] == "Hôtel du Golfe"


async def test_no_match_no_source_and_errors_are_kept():
    client = FakeDataFair([{"id": "x", "title": "Autre jeu", "license": None}], {"x": [{"nom": "Autre"}]})
    outcome = await OpenDataService(client, CONFIG, max_datasets=3).find("Hôtel du Golfe", None, ctx())
    assert outcome.matches == [] and outcome.examined[0]["rows"] == 0
    failing = FakeDataFair([], {}, fail=True)
    outcome = await OpenDataService(failing, CONFIG, max_datasets=3).find("Hôtel du Golfe", None, ctx())
    assert outcome.matches == [] and outcome.errors[0].code == ErrorCode.provider_error
