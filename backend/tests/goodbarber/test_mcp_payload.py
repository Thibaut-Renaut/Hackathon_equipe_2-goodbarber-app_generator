"""Lecture des réponses MCP : le serveur peut préfixer le JSON d'une phrase (constaté en réel, P09)."""

from app.providers.goodbarber.gateway import mcp_payload


def _text(text: str) -> dict:
    return {"content": [{"type": "text", "text": text}]}


def test_plain_json():
    assert mcp_payload(_text('{"sections": [{"id": 1}]}')) == {"sections": [{"id": 1}]}


def test_json_after_a_next_step_sentence():
    raw = 'Next step: Changed outside this conversation: 10 change(s).\n{"sections": [{"id": 7}]}'
    assert mcp_payload(_text(raw)) == {"sections": [{"id": 7}]}


def test_structured_content_wins_and_text_without_json_is_kept():
    assert mcp_payload({"structuredContent": {"a": 1}, "content": []}) == {"a": 1}
    assert mcp_payload(_text("rien à lire")) == {"text": "rien à lire"}


def test_summary_structured_content_is_completed_by_its_text():
    raw = {
        "structuredContent": {
            "status": "ok",
            "counts": {"pages": 4},
            "text": 'Next step: x.\n{"pages": [1]}',
        },
        "content": [],
    }
    assert mcp_payload(raw) == {"pages": [1], "status": "ok", "counts": {"pages": 4}}
