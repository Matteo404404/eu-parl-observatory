from euparl.enrichment import link_meetings, register_name_index
from euparl.insights import build_org_finance, mep_detail_export, mep_index_row
from euparl.triangulate import _money_glance

ORGS = [
    {"register_id": "1-01", "name": "Acme Chemicals"},
    {"register_id": "2-02", "name": "Twin Name"},
    {"register_id": "3-03", "name": "Twin  name"},
]


def test_link_meetings_only_on_exact_match():
    payload = {
        "source_url": "https://www.europarl.europa.eu/meps/en/1/meetings/past",
        "meetings": [
            {"date": "2025-01-02", "title": "A", "attendees": [{"name": "Whatever", "register_id": "1-01"}]},
            {"date": "2026-03-04", "title": "B", "attendees": [{"name": "acme  CHEMICALS", "register_id": None}]},
            {"date": "2025-06-01", "title": "C", "attendees": [{"name": "Twin Name", "register_id": None}]},
            {"date": "2025-07-01", "title": "D", "attendees": [{"name": "Acme Chemicals Europe", "register_id": None}]},
        ],
    }
    out = link_meetings(payload, {o["register_id"]: o for o in ORGS}, register_name_index(ORGS))
    assert out["collected"] and out["count"] == 4
    by_title = {m["title"]: m["attendees"][0] for m in out["meetings"]}
    assert by_title["A"] == {"name": "Whatever", "register_id": "1-01", "link_basis": "ep_page_link"}
    assert by_title["B"]["register_id"] == "1-01" and by_title["B"]["link_basis"] == "exact_name"
    assert by_title["C"]["register_id"] is None  # two register entries share the name
    assert by_title["D"]["register_id"] is None  # similar is not exact
    assert [m["date"] for m in out["meetings"]][0] == "2026-03-04"  # newest first


def test_profile_without_meetings_is_not_collected():
    detail = mep_detail_export({"mep_identifier": "9", "totals": {"declared_lobby_meetings_count": None}})
    assert detail["ep_meetings"] == {"collected": False}
    assert mep_index_row({"mep_identifier": "9", "totals": {}})["meetings"] is None


def test_money_glance_never_claims_no_meetings():
    wmm = {"income_min_eur": 0, "income_max_eur": 0, "has_no_meetings": True, "meetings": []}
    lines = _money_glance({}, wmm, {}, {})
    assert not any("meeting" in line.lower() for line in lines)


def test_voting_fields_in_index_row():
    row = mep_index_row({"mep_identifier": "1"}, voting={"votes_cast": 10, "turnout": 0.9, "group_loyalty": None})
    assert row["turnout"] == 0.9 and row["group_loyalty"] is None
    assert "rebel_rate" not in row


def test_org_finance_export_keeps_declared_fields_only():
    orgs = [
        {
            "register_id": "1-01",
            "staff_persons": 8,
            "staff_fte": 2.2,
            "member_of": "",
            "finance": {
                "kind": "consultancy",
                "period_start": "2024-01-01",
                "period_end": "2024-12-01",
                "revenue_eur": {"min": 60000, "max": 199999},
                "clients": [{"name": "Client One", "amount_eur": {"min": None, "max": 10000}}],
                "eu_grants": [],
            },
        },
        {"register_id": "2-02"},
    ]
    out = build_org_finance(orgs)["by_register_id"]
    assert list(out) == ["1-01"]
    row = out["1-01"]
    assert row["revenue"] == [60000, 199999]
    assert row["clients"] == [["Client One", None, 10000]]
    assert "eu_grants" not in row and "member_of" not in row
