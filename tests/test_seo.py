from euparl.build import write_site_seo
from euparl.config import SITE, SITE_URL


def test_write_site_seo_creates_files(tmp_path, monkeypatch):
    monkeypatch.setattr("euparl.build.SITE", tmp_path)
    write_site_seo(
        {
            "top_procedures": [
                {"procedure": "2025/2145", "count": 12},
                {"procedure": "", "count": 0},
            ]
        }
    )
    sitemap = (tmp_path / "sitemap.xml").read_text(encoding="utf-8")
    robots = (tmp_path / "robots.txt").read_text(encoding="utf-8")
    assert SITE_URL in sitemap
    assert "2025%2F2145" in sitemap
    assert "sitemap.xml" in robots
