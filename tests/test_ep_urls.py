from transparent_scrape.sources.ep_api import _mep_web_urls


def test_mep_urls_match_ep_site():
    profile, decl = _mep_web_urls("101039", "BORCHIA", "Paolo", "Paolo BORCHIA")
    assert profile == "https://www.europarl.europa.eu/meps/en/101039"
    assert decl == "https://www.europarl.europa.eu/meps/en/101039/PAOLO_BORCHIA/declarations"
