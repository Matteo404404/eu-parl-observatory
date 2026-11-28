from euparl.interests import annual_eur, summarise


def test_annual_income_only_from_clear_eur_amounts():
    assert annual_eur({"amount": 500, "currency": "EUR", "period": "monthly"}) == 6000
    assert annual_eur({"amount": 500, "currency": "EUR", "period": "yearly"}) == 500
    assert annual_eur({"amount": 500, "currency": "EUR", "period": None}) is None
    assert annual_eur({"amount": 500, "currency": "PLN", "period": "yearly"}) is None


def test_summary_dedupes_b_and_c_and_links_register_ids():
    s = summarise(
        {
            "dpi_count": 2,
            "dpi": {
                "pdf_url": "u",
                "declared_on": "2025-01-01",
                "paid_outside_activities": [{"text": "Board, Acme", "amount": 1000, "currency": "EUR", "period": "monthly"}],
                "memberships_and_other_activities": [
                    {"text": "Board,  ACME", "amount": 1000, "currency": "EUR", "period": "monthly"},
                    {"text": "Chair, Club", "amount": None},
                    {"text": "Advisor", "amount": 300, "currency": "SEK", "period": "yearly"},
                ],
                "holdings": [{"text": "Farm"}],
            },
            "attendance": [{"attended_from": "2025-09-17", "third_party_register_ids": [{"register_id": "1-01", "source_line": "x 1-01"}]}],
        },
        {"1-01": {"name": "Example Forum"}},
    )
    assert s["outside_roles"] == 3
    assert s["annual_outside_income_eur"] == 12000
    assert s["amounts_not_summed"] == 1
    assert s["holdings"] == 1 and s["paid_events"] == 1
    assert s["attendance"][0]["third_parties"][0]["name"] == "Example Forum"
    assert summarise(None) is None
