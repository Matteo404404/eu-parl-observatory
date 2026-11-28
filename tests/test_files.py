import csv
import gzip
from pathlib import Path

from euparl.files import build_files, match_ec_meetings


def _gz(path: Path, header: list[str], rows: list[list[str]]) -> None:
    with gzip.open(path, "wt", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(header)
        w.writerows(rows)


def test_build_files_pairs_declaration_with_member_vote(tmp_path: Path):
    htv = tmp_path / "howtheyvote"
    htv.mkdir()
    _gz(htv / "votes.csv.gz", ["id", "timestamp", "display_title", "procedure_reference", "procedure_title", "is_main", "result"], [
        ["1", "2025-03-01 12:00:00", "Defence programme", "2024/0061(COD)", "European Defence Industry Programme", "True", "ADOPTED"],
        ["2", "2025-03-01 12:01:00", "Amendment 3", "2024/0061(COD)", "European Defence Industry Programme", "False", "REJECTED"],
    ])
    _gz(htv / "member_votes.csv.gz", ["vote_id", "member_id", "position", "country_code", "group_code"], [
        ["1", "7", "FOR", "DEU", "EPP"], ["1", "8", "AGAINST", "FRA", "SD"], ["2", "7", "AGAINST", "DEU", "EPP"],
    ])
    profiles = [{"mep_identifier": "7", "name": "A", "political_group": "PPE", "declarations": {"conflicts_of_interest": [
        {"procedure": "2024/0061", "procedure_method": "text_code", "role": "rapporteur", "date": "2024-11-02", "awareness_of_conflict": False, "source_url": "u"}]}}]
    files, per_mep = build_files(profiles, tmp_path, [{"date": "2025-01-10", "subject": "Exchange on 2024/0061(COD)", "entities": []}])
    f = files["2024/0061"]
    assert f["reference"] == "2024/0061(COD)" and len(f["votes"]) == 1  # main votes only
    assert f["votes"][0]["by_group"]["EPP"]["FOR"] == 1 and f["votes"][0]["by_group"]["SD"]["AGAINST"] == 1
    assert f["ec_meetings"][0]["match"] == "procedure code"
    assert per_mep["7"][0]["votes"][0]["position"] == "FOR"


def test_votes_before_the_declaration_are_not_paired(tmp_path: Path):
    htv = tmp_path / "howtheyvote"
    htv.mkdir()
    _gz(htv / "votes.csv.gz", ["id", "timestamp", "display_title", "procedure_reference", "procedure_title", "is_main", "result"], [
        ["1", "2024-02-27 12:00:00", "First reading", "2023/0124(COD)", "Detergents", "True", "ADOPTED"]])
    _gz(htv / "member_votes.csv.gz", ["vote_id", "member_id", "position", "country_code", "group_code"], [["1", "7", "FOR", "CZE", "ECR"]])
    profiles = [{"mep_identifier": "7", "declarations": {"conflicts_of_interest": [{"procedure": "2023/0124", "date": "2025-01-13"}]}}]
    _, per_mep = build_files(profiles, tmp_path, [])
    assert per_mep["7"][0]["votes"] == [] and per_mep["7"][0]["earlier_votes"] == 1


def test_ec_meeting_title_match_needs_full_title():
    files = {"2024/0061": {"title": "European Defence Industry Programme"}, "2024/0001": {"title": "Short"}}
    hits = match_ec_meetings([{"subject": "Discussion on the European Defence Industry Programme (EDIP)"}, {"subject": "Short talk"}], files)
    assert list(hits) == ["2024/0061"]
