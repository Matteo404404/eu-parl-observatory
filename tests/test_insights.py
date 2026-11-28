from euparl.insights import build_analytics, build_conflicts_summary, build_org_mep_index


def test_build_analytics_counts():
    profiles = [
        {
            "mep_identifier": "1",
            "totals": {"declared_outside_income_eur_max": 5000, "declared_lobby_meetings_count": 2},
            "lobby_links": [
                {"organization": "Acme", "flow": "receives", "evidence_level": "aggregated"},
                {"organization": "Acme", "flow": "meets", "evidence_level": "aggregated"},
            ],
            "declarations": {"conflicts_of_interest": [{"work_type": "MEMBER"}]},
        }
    ]
    stats = {"mep_profiles_total": 1, "mep_profiles_wmm": 1, "curated_meps": 1, "lobby_organizations": 10}
    out = build_analytics(profiles=profiles, organizations=[], stats=stats)
    assert out["flow_totals"]["receives"] == 1
    assert out["coverage"]["with_conflicts"] == 1
    assert out["top_linked_orgs"][0]["name"] == "Acme"


def test_org_mep_index_dedupes():
    profiles = [
        {
            "mep_identifier": "1",
            "name": "Alice",
            "political_group": "PPE",
            "lobby_links": [{"organization": "Foo Corp", "flow": "meets"}],
        },
        {
            "mep_identifier": "2",
            "name": "Bob",
            "political_group": "S&D",
            "lobby_links": [{"organization": "Foo Corp", "flow": "receives"}],
        },
    ]
    orgs = [{"register_id": "reg-1", "name": "Foo Corp", "tags": ["defense"]}]
    idx = build_org_mep_index(profiles, orgs)
    assert idx["by_register_id"]["reg-1"]["mep_count"] == 2
    assert len(idx["entries"]) == 1


def test_build_conflicts_summary():
    profiles = [
        {
            "mep_identifier": "1",
            "name": "Alice",
            "political_group": "PPE",
            "declarations": {
                "conflicts_of_interest": [
                    {
                        "date": "2024-03-15",
                        "role": "Rapporteur",
                        "procedure": "2024/0123",
                        "awareness_of_conflict": True,
                        "has_pdf_text": True,
                        "title": "AI Act",
                    },
                    {
                        "date": "2024-01-10",
                        "role": "Shadow",
                        "awareness_of_conflict": False,
                        "has_pdf_text": False,
                    },
                ]
            },
        }
    ]
    out = build_conflicts_summary(profiles)
    assert out["total_declarations"] == 2
    assert out["pdfs_with_text"] == 1
    assert out["awareness_declared"] == 1
    assert out["ingest_pct"] == 50.0
    assert out["top_meps"][0]["id"] == "1"
    assert out["feed"][0]["procedure"] == "2024/0123"
