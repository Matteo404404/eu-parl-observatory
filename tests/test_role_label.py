from euparl.triangulate import _role_label


def test_role_codes_read_in_english_order():
    assert _role_label("http://data.europarl.europa.eu/def/ep-roles/CHAIR_VICE_COMMITTEE") == "committee vice-chair"
    assert _role_label("def/ep-roles/PRESIDENT_VICE") == "Vice-President of Parliament"
    assert _role_label("def/ep-roles/QUAESTOR") == "quaestor"
    assert _role_label("") == ""
