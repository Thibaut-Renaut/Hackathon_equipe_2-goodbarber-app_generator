from __future__ import annotations

import pytest

from app.storage.db import make_engine, make_session_factory


@pytest.fixture
def sessions(tmp_path):
    engine = make_engine(tmp_path / "test.sqlite3")
    yield make_session_factory(engine)
    engine.dispose()
