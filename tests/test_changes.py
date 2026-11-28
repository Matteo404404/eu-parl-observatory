from euparl.changes import diff, write_changes


def snap(orgs, decl=None, interests=None, ec=10, built="t"):
    return {"built_at": built, "orgs": orgs, "declarations": decl or {}, "interests": interests or {}, "ec_meetings": ec}


def test_diff_counts_new_removed_and_changed():
    prev = snap({"1": {"name": "A", "budget": 100}, "2": {"name": "B", "budget": 5}}, {"d1": {"doc_id": "d1"}}, {"7": {"declared_on": "2025-01-01"}})
    cur = snap({"1": {"name": "A", "budget": 900}, "3": {"name": "C", "budget": None}}, {"d1": {"doc_id": "d1"}, "d2": {"doc_id": "d2", "date": "2026-01-01"}}, {"7": {"name": "X", "declared_on": "2026-02-01"}}, ec=12)
    d = diff(prev, cur)
    assert d["counts"]["new_registrants"] == 1 and d["new_registrants"][0]["register_id"] == "3"
    assert d["counts"]["removed_registrants"] == 1
    assert d["changed_lobby_costs"][0] == {"register_id": "1", "name": "A", "before": 100, "after": 900}
    assert d["counts"]["new_conflict_declarations"] == 1
    assert d["changed_interest_declarations"][0]["after"] == "2026-02-01"


def test_no_change_keeps_history(tmp_path):
    s = snap({"1": {"name": "A", "budget": 1}})
    out = write_changes(tmp_path, s, s)
    assert out["history"] == []
    out = write_changes(tmp_path, s, snap({"1": {"name": "A", "budget": 2}}))
    assert len(out["history"]) == 1
    out = write_changes(tmp_path, s, s)
    assert len(out["history"]) == 1
