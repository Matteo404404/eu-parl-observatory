from pathlib import Path

import pytest

from euparl.audit import audit_conflicts


@pytest.fixture
def parsed_dir() -> Path:
    data = Path(__file__).resolve().parents[1] / "data" / "parsed"
    if not (data / "declarations" / "conflicts").exists():
        pytest.skip("parsed conflict data not present")
    return data


def test_audit_conflicts_has_counts(parsed_dir: Path) -> None:
    report = audit_conflicts(parsed_dir=parsed_dir)
    assert report["mep_json_files"] > 0
    assert report["total_declaration_rows"] > 0
    assert report["rows_with_pdf_text"] <= report["total_declaration_rows"]
    assert report["est_remaining_conflict_bytes"] >= 0
