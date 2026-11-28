import csv
from pathlib import Path

from euparl.catalog import write_catalog, write_csvs


def test_csvs_and_catalog(tmp_path: Path):
    write_csvs(
        tmp_path,
        organizations=[{"register_id": "1-01", "name": "A", "tags": ["defense", "finance"], "accredited_persons": 2}],
        finance={"1-01": {"lobby_costs": [10, 20]}},
        profiles=[{"mep_identifier": "7", "name": "M", "declarations": {"conflicts_of_interest": [{"date": "2025-01-01", "procedure": "2024/0001"}]}}],
        mep_index=[{"id": "7", "name": "M"}],
        interests={"7": {"declared_on": "2025-01-01", "sections": {"holdings": [{"text": "Farm", "source_line": "1. Farm X"}]}}},
        files=[{"key": "2024/0001", "declarations": 1, "aware": 0, "meps": 1, "votes": 0, "ec_meetings": 0}],
        ec_meetings=[{"date": "2025-01-02", "subject": "S", "entities": [{"name": "A", "register_id": "1-01"}]}],
    )
    rows = list(csv.reader((tmp_path / "csv" / "organisations.csv").open(encoding="utf-8-sig")))
    assert rows[1][4] == "defense; finance" and rows[1][5:7] == ["10", "20"]
    items = list(csv.reader((tmp_path / "csv" / "declared_interest_items.csv").open(encoding="utf-8-sig")))
    assert items[1][2] == "holdings" and items[1][8] == "1. Farm X"
    cat = write_catalog(tmp_path)
    paths = {e["path"] for e in cat["entries"]}
    assert "data/csv/organisations.csv" in paths
