"""Stage-2 site files: structured declarations, legislative files, and per-MEP extras."""

from __future__ import annotations

import json
import shutil
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from euparl.files import build_files
from euparl.interests import summarise


def write_compact(path: Path, obj: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def _reset_dir(path: Path) -> None:
    if path.exists():
        shutil.rmtree(path)
    path.mkdir(parents=True)


def build_stage2(
    profiles: list[dict],
    organizations: list[dict],
    parsed_dir: Path,
    raw_dir: Path,
    site_data: Path,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    orgs_by_id = {o["register_id"]: o for o in organizations if o.get("register_id")}

    # 1. structured declarations
    interests: dict[str, dict] = {}
    rows = []
    for m in profiles:
        mid = str(m.get("mep_identifier"))
        s = summarise(m.get("declarations_structured"), orgs_by_id)
        if not s:
            continue
        interests[mid] = s
        rows.append(
            {
                "id": mid,
                "name": m.get("name"),
                "group": m.get("political_group"),
                "country": m.get("country"),
                "declared_on": s["declared_on"],
                "annual_outside_income_eur": s["annual_outside_income_eur"],
                "amounts_not_summed": s["amounts_not_summed"],
                "outside_roles": s["outside_roles"],
                "paid_outside_roles": s["paid_outside_roles"],
                "holdings": s["holdings"],
                "third_party_support": s["third_party_support"],
                "paid_events": s["paid_events"],
                "dpi_url": s["dpi_url"],
            }
        )
    write_compact(site_data / "interests.json", {"generated_at": now, "rows": rows})

    # 2-3. legislative files and votes on declared files
    ec = {}
    ec_path = parsed_dir / "ec_meetings" / "2429.json"
    if ec_path.exists():
        ec = json.loads(ec_path.read_text(encoding="utf-8"))
    files, per_mep_votes = build_files(profiles, raw_dir, ec.get("meetings") or [])
    _reset_dir(site_data / "files")
    shards: dict[str, dict] = {}
    for key, f in files.items():
        shards.setdefault(key[:4], {})[key] = f
    for year, rows_ in shards.items():
        write_compact(site_data / "files" / f"{year}.json", rows_)
    index = [
        {
            "key": k,
            "reference": f.get("reference"),
            "title": f.get("title"),
            "declarations": len(f["declarations"]),
            "aware": sum(d["aware"] for d in f["declarations"]),
            "meps": len({d["mep_id"] for d in f["declarations"]}),
            "votes": len(f.get("votes") or []),
            "ec_meetings": len(f.get("ec_meetings") or []),
        }
        for k, f in sorted(files.items())
    ]
    methods = Counter(
        (row.get("procedure_method") or "unmatched")
        for m in profiles
        for row in (m.get("declarations") or {}).get("conflicts_of_interest") or []
    )
    write_compact(site_data / "files" / "index.json", {"generated_at": now, "files": index, "match_methods": dict(methods)})

    detail = {mid: {"interests": interests.get(mid), "declared_file_votes": per_mep_votes.get(mid) or []} for mid in {str(m.get("mep_identifier")) for m in profiles}}
    index_extra = {
        r["id"]: {
            "annual_outside_income_eur": r["annual_outside_income_eur"],
            "outside_roles": r["outside_roles"],
            "paid_events": r["paid_events"],
        }
        for r in rows
    }
    return {"detail": detail, "index": index_extra, "stats": {"procedure_match_methods": dict(methods), "files": len(files)}}
