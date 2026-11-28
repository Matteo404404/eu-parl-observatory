from euparl.trackers import build_tracker

ORGS = [
    {"register_id": "1-01", "name": "Example Defence Industry Association", "tag_evidence": {"defense": [{"field": "name", "term": "Defence Industry", "excerpt": "x"}]}, "accredited_persons": 2},
    {"register_id": "2-02", "name": "Noise Org", "tag_evidence": {"defense": [{"field": "goals", "term": "weapons", "excerpt": "y"}]}},
    {"register_id": "3-03", "name": "Hand Picked Foundation", "tag_evidence": {}},
    {"register_id": "4-04", "name": "Unrelated Org", "tag_evidence": {}},
]
CONFIG = {"title": "Defence", "include": [{"register_id": "3-03", "reason": "manual", "source": "https://example.org"}],
          "exclude": [{"register_id": "2-02", "reason": "false match"}], "reported_elsewhere": [{"outlet": "X", "url": "https://x"}]}
FIN = {"1-01": {"lobby_costs": [100000, 199999], "eu_grants_total": 5000, "staff_fte": 1.5}}
EC = {"1-01": [{"date": "2025-01-02", "subject": "Defence fund", "cabinet": "C"}, {"date": "2025-02-02", "subject": "S", "cabinet": "C"}]}
PROFILES = [{"mep_identifier": "7", "name": "A", "political_group": "PPE", "country": "DE"}, {"mep_identifier": "8", "name": "B"}]
INTERESTS = {
    "7": {"dpi_url": "u", "declared_on": "2025-01-01", "sections": {"memberships_and_other_activities": [{"source_line": "1. Board member, Example Defence Industry Association X"}]},
          "attendance": [{"pdf_url": "p", "attended_from": "2025-03-01", "third_parties": [{"register_id": "1-01", "source_line": "x 1-01"}]}]},
    "8": {"sections": {"memberships_and_other_activities": [{"source_line": "1. Member, Example Defence Industry Associations Club"}]}, "attendance": []},
}


def test_membership_exclusions_and_reasons():
    t = build_tracker("defense", "Defence", CONFIG, ORGS, FIN, EC, PROFILES, INTERESTS)
    ids = [o["register_id"] for o in t["organisations"]]
    assert ids == ["1-01", "3-03"]
    assert t["organisations"][1]["why"][0]["field"] == "curated"
    assert t["excluded"][0]["name"] == "Noise Org"
    assert t["totals"]["lobby_costs_range"] == [100000, 199999] and t["totals"]["ec_meetings"] == 2
    assert t["meetings_by_month"] == {"2025-01": 1, "2025-02": 1}


def test_name_inside_longer_name_is_not_a_tie():
    from euparl.trackers import _name_pattern, _whole_name_hit

    p = _name_pattern("Forum Europe Network")
    assert not _whole_name_hit(p, "2. Chair of X Rail Forum Europe Network (RFE)")
    assert _whole_name_hit(p, "2. Chair of the Forum Europe Network (unpaid)")


def test_member_ties_need_register_id_or_full_name():
    t = build_tracker("defense", "Defence", CONFIG, ORGS, FIN, EC, PROFILES, INTERESTS)
    kinds = sorted(x["kind"] for x in t["member_ties"])
    assert kinds == ["declared event paid by the organisation", "declared membership or outside activity"]
    assert {x["mep_id"] for x in t["member_ties"]} == {"7"}  # "Associations Club" is not the same name
    assert t["members"][0]["ties"] == 2
    assert t["reported_elsewhere"][0]["outlet"] == "X" and t["totals"]["member_ties"] == 2


def test_homonyms_and_shared_names_are_not_confirmed():
    from collections import Counter

    from euparl.trackers import _key, member_ties

    orgs = {
        "4658-62": {"register_id": "4658-62", "name": "European Leadership Network", "acronym": "ELNET"},
        "7136-87": {"register_id": "7136-87", "name": "European Leadership Network", "acronym": "ELN"},
        "1-01": {"register_id": "1-01", "name": "Example Defence Industry Association", "acronym": "EDIA"},
    }
    counts = Counter(_key(o["name"]) for o in orgs.values())
    homonyms = {_key("European Leadership Network"): "two organisations"}
    lines = [
        "1. Senior member, European Leadership Network",  # shared name: not confirmed
        "2. Board, ELNET - European Leadership Network",  # acronym with the name: confirmed
        "3. Advisor, European Leadership Network 4658-62",  # register number: confirmed
        "4. Member, Example Defence Industry Association",  # unique name: confirmed
    ]
    interests = {"7": {"dpi_url": "u", "sections": {"memberships_and_other_activities": [{"source_line": x} for x in lines]}}}
    ties, unconfirmed = member_ties({"4658-62", "1-01"}, orgs, [{"mep_identifier": "7", "name": "A"}], interests,
                                    name_counts=counts, homonyms=homonyms)
    assert sorted(t["source_line"][:2] for t in ties) == ["2.", "3.", "4."]
    assert [t["source_line"][:2] for t in unconfirmed] == ["1."]
    assert unconfirmed[0]["basis"].startswith("known homonym")
    bases = {t["source_line"][:2]: t["basis"] for t in ties}
    assert bases["2."] == "acronym ELNET with the name" and bases["3."] == "register number in the declaration"


def test_tie_shows_why_the_organisation_is_in_the_tracker():
    t = build_tracker("defense", "Defence", CONFIG, ORGS, FIN, EC, PROFILES, INTERESTS)
    assert t["member_ties"][0]["org_why"]["term"] == "Defence Industry"
    assert t["unconfirmed_name_matches"] == []
