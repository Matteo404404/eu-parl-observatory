#!/usr/bin/env python3
"""Generate scaffold YAML for all current-term MEPs from EP open data."""

from __future__ import annotations

import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from euparl.ep_api import fetch_meps_term  # noqa: E402


def main() -> None:
    out_dir = ROOT / "content" / "meps"
    out_dir.mkdir(parents=True, exist_ok=True)
    meps = fetch_meps_term()
    written = 0
    for row in meps:
        pid = row.get("identifier") or (row.get("id") or "").split("/")[-1]
        path = out_dir / f"{pid}.yaml"
        if path.exists():
            continue
        doc = {
            "id": f"mep-{pid}",
            "mep_identifier": pid,
            "name": row.get("label", ""),
            "country": None,
            "political_group": None,
            "national_party": None,
            "initials": "".join(p[0] for p in (row.get("label") or "?").split()[:2]).upper(),
            "profile_url": f"https://www.europarl.europa.eu/meps/en/{pid}",
            "declarations": {"financial_interests": [], "gifts_hospitality": [], "outside_activities": []},
            "lobby_links": [],
            "badges": [],
            "summary": "Scaffold profile — pending research. See docs/CONTENT_GUIDE.md.",
            "sources": [],
            "status": "scaffold",
        }
        with path.open("w", encoding="utf-8") as f:
            yaml.dump(doc, f, allow_unicode=True, sort_keys=False, default_flow_style=False)
        written += 1
    print(f"scaffolded {written} new profiles ({len(meps)} total MEPs)")


if __name__ == "__main__":
    main()
