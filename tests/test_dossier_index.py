from euparl.insights import build_dossier_index


def test_build_dossier_index_row_count():
    profiles = [
        {
            "mep_identifier": "1",
            "name": "Test MEP",
            "political_group": "S&D",
            "declarations": {
                "conflicts_of_interest": [
                    {
                        "procedure": "2025/2145",
                        "role": "rapporteur",
                        "title": "Foo",
                        "date": "2026-01-01",
                        "awareness_of_conflict": False,
                        "doc_id": "DCI-1",
                    }
                ]
            },
        }
    ]
    payload = build_dossier_index(profiles)
    assert payload["row_count"] == 1
    assert payload["rows"][0]["procedure"] == "2025/2145"
