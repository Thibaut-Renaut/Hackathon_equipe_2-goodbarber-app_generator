"""P06 — Chunker (tout le document, offsets exacts) et Normalizer (E.164, Money, horaires, dates)."""

from __future__ import annotations

import pytest

from app.services import normalizer as n
from app.services.chunker import chunk_markdown, interleave

MD = (
    """Intro avant tout titre.

# Hôtel du Golfe

Présentation.

## Chambres

"""
    + "\n\n".join(f"Chambre {i} : vue mer, 2 personnes, 89 €." for i in range(60))
    + """

## Contact

Tél. 04 95 00 00 00
"""
)


def test_chunks_cover_whole_document_with_exact_offsets_and_heading_path():
    chunks = chunk_markdown("doc_1", MD, 800)
    assert len(chunks) > 3 and all(len(c["text"]) <= 800 for c in chunks)
    for c in chunks:
        assert MD[c["start"] : c["end"]] == c["text"]
    assert chunks[0]["text"].startswith("Intro")
    assert any(c["heading_path"] == ["Hôtel du Golfe", "Chambres"] for c in chunks)
    # petite section fusionnée avec la précédente : chemin de titres commun, jamais un titre faux
    assert chunks[-1]["heading_path"] in (["Hôtel du Golfe", "Contact"], ["Hôtel du Golfe"])
    joined = "".join(c["text"] for c in chunks)
    assert "Chambre 59" in joined and "04 95 00 00 00" in joined
    assert len({c["chunk_id"] for c in chunks}) == len(chunks)
    assert chunk_markdown("doc_1", MD, 800)[2]["chunk_id"] == chunks[2]["chunk_id"]  # id stable


def test_interleave_first_chunk_of_each_document_first():
    kept, rest = interleave([["a1", "a2", "a3"], ["b1"], ["c1", "c2"]], 4)
    assert kept == ["a1", "b1", "c1", "a2"] and rest == ["c2", "a3"]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("04 95 32 95 95", "+33495329595"),
        ("+33 (0)4 95 32 95 95", "+33495329595"),
        ("0033 4 95 32 95 95", "+33495329595"),
        ("+39 0565 123456", "+390565123456"),
        ("12", None),
    ],
)
def test_phone_e164(raw, expected):
    assert n.phone(raw) == expected


def test_money_dates_hours_address_email():
    assert n.money("89 €") == {"amount": 89.0, "currency": "EUR", "conditions": None}
    assert n.money("à partir de 1 299,50 €")["amount"] == 1299.5
    assert n.money("à partir de 49 €")["conditions"] == "à partir de 49 €"
    assert n.money("49", "EUR")["currency"] == "EUR"
    assert n.money("gratuit") is None
    assert n.date("le 1er juin 2026") == "2026-06-01"
    assert n.date("12/05/2026") == "2026-05-12"
    assert n.opening_hours("Du lundi au vendredi de 9h à 18h30") == [
        {"days": ["mo", "tu", "we", "th", "fr"], "opens": "09:00", "closes": "18:30"}
    ]
    assert n.opening_hours("Samedi 10h-12h et 14h-17h") == [
        {"days": ["sa"], "opens": "10:00", "closes": "12:00"},
        {"days": ["sa"], "opens": "14:00", "closes": "17:00"},
    ]
    addr = n.address("5 bd du Fango, 20200 Bastia")
    assert addr["postal_code"] == "20200" and addr["city"] == "Bastia"
    assert n.email(" Contact@Hotel.FR ") == "contact@hotel.fr"
    assert n.normalize("/contact", "url", base_url="https://h.fr/a/") == "https://h.fr/contact"
    assert n.normalize("Hôtel  du Golfe !", "text") == "hotel du golfe"
