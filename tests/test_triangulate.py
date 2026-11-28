from pathlib import Path

import pytest

from euparl.triangulate import ParsedIndex, build_mep_profile, merge_curated


FIXTURES = Path(__file__).parent / "fixtures"
DATA = Path(__file__).resolve().parents[1] / "data" / "parsed"


@pytest.fixture
def parsed_dir() -> Path:
    if not (DATA / "meps" / "96761.json").exists():
        pytest.skip("observatory parsed data not present")
    return DATA


def test_build_voss_profile(parsed_dir: Path) -> None:
    index = ParsedIndex(parsed_dir)
    profile = build_mep_profile("96761", index)
    assert profile["name"] and "VOSS" in profile["name"].upper()
    assert profile["political_group"]
    assert profile["status"] in ("published", "clean")
    assert (profile["data_layers"] or {}).get("wmm")
    assert len(profile.get("lobby_links") or []) > 0


def test_merge_manual_curated_wins() -> None:
    auto = {"mep_identifier": "1", "summary": "auto", "lobby_links": [], "_curated_manual": False}
    curated = {"mep_identifier": "1", "summary": "manual", "lobby_links": [{"organization": "X"}]}
    curated["_curated_manual"] = True
    merged = merge_curated(auto, curated)
    assert merged["summary"] == "manual"


def test_triangulate_roster_count(parsed_dir: Path) -> None:
    from euparl.triangulate import triangulate_all

    import json

    roster = json.loads((parsed_dir / "meps" / "term_10.json").read_text(encoding="utf-8"))["meps"]
    profiles = triangulate_all(parsed_dir, Path("/nonexistent/content"))
    assert len(profiles) == len(roster)
