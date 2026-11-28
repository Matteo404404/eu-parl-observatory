import json
import re
import sys
from pathlib import Path

from euparl import build
from euparl.config import SITE

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import check_links  # noqa: E402


def test_every_listed_page_exists_and_loads_its_script():
    for page in build.PAGES:
        html = (SITE / (page or "index.html")).read_text(encoding="utf-8")
        assert 'href="css/site.css"' in html
        for script in re.findall(r'src="(js/[^"]+)"', html):
            assert (SITE / script).exists(), script


def test_old_single_page_links_redirect():
    html = (SITE / "index.html").read_text(encoding="utf-8")
    for target in ("mep.html?id=", "org.html?id=", "files.html?f=", "declarations.html", "orgs.html"):
        assert target in html


def test_org_shards_hold_row_extras_and_linked_meps(tmp_path, monkeypatch):
    monkeypatch.setattr(build, "SITE_DATA", tmp_path)
    build.write_org_shards(
        [{"register_id": "123-45", "name": "A", "interests": ["x"]}],
        {"123-45": {"ec_meetings": [{"date": "2025-01-01"}]}},
        {"by_register_id": {"123-45": {"meps": [{"id": "7"}]}}},
    )
    row = json.loads((tmp_path / "org" / "45.json").read_text(encoding="utf-8"))["by_register_id"]["123-45"]
    assert row["name"] == "A" and row["meps"] == [{"id": "7"}] and row["ec_meetings"][0]["date"] == "2025-01-01"


def test_link_patterns_group_ids_and_names():
    assert check_links.pattern("https://www.europarl.europa.eu/meps/en/101039/PAOLO_BORCHIA/declarations") == "www.europarl.europa.eu/meps/en/{id}/{name}/declarations"
    assert check_links.pattern("https://howtheyvote.eu/members/197537") == "howtheyvote.eu/members/{id}"
    assert check_links.pattern("https://oeil.europarl.europa.eu/oeil/en/search?fullText.term=2025%2F2145") == "oeil.europarl.europa.eu/oeil/en/search?fullText.term={v}"
