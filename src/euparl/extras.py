"""Stage-2 site files: structured declarations, legislative files, and per-MEP extras."""

from __future__ import annotations

import json
import shutil
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from euparl.assistants import load_assistants
from euparl.files import build_files
from euparl.insights import TAG_LABELS, build_org_finance
from euparl.interests import summarise
from euparl.trackers import _key, build_tracker, load_homonyms, load_topic_config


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
    content_dir: Path | None = None,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    orgs_by_id = {o["register_id"]: o for o in organizations if o.get("register_id")}

    # 1. structured declarations
    interests: dict[str, dict] = {}
    rows = []
    for m in profiles:
        mid = str(m.get("mep_identifier"))
        s = summarise(m.get("declarations_structured"), orgs_by_id)
        if not s or not s.get("dpi_url"):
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
    # pages link an organisation only while it is in the register; the CSV keeps every id
    linked_meetings = [
        {**m, "entities": [{**e, "register_id": e.get("register_id") if e.get("register_id") in orgs_by_id else None} for e in m.get("entities") or []]}
        for m in ec.get("meetings") or []
    ]
    files, per_mep_votes = build_files(profiles, raw_dir, linked_meetings)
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

    # 4. topic trackers
    finance = build_org_finance(organizations)["by_register_id"]
    ec_by = ec.get("by_register_id") or {}
    _reset_dir(site_data / "trackers")
    tracker_index = []
    content = content_dir or parsed_dir.parent.parent / "content"
    homonyms = load_homonyms(content)
    name_counts = Counter(_key(o.get("name")) for o in organizations)
    for topic, label in TAG_LABELS.items():
        cfg = load_topic_config(content, topic)
        t = build_tracker(topic, label, cfg, organizations, finance, ec_by, profiles, interests, homonyms=homonyms, name_counts=name_counts)
        t["generated_at"] = now
        write_compact(site_data / "trackers" / f"{topic}.json", t)
        tracker_index.append({"id": topic, "title": t["title"], "terms": t["terms"], **t["totals"], "unconfirmed_name_matches": len(t["unconfirmed_name_matches"]), "reported_elsewhere": len(t["reported_elsewhere"])})
    write_compact(site_data / "trackers" / "index.json", {"generated_at": now, "trackers": tracker_index})

    # 5. Commission meetings: timeline and subject search
    cabinets = sorted({(m.get("cabinet") or "").strip() for m in ec.get("meetings") or []} - {""})
    cab_index = {c: i for i, c in enumerate(cabinets)}
    write_compact(
        site_data / "commission_meetings.json",
        {
            "generated_at": now,
            "fetched_at": ec.get("fetched_at"),
            "source_url": "https://ec.europa.eu/transparencyinitiative/meetings/",
            "cabinets": cabinets,
            "columns": ["date", "subject", "cabinet", "location", "organisations"],
            "rows": [
                [
                    m.get("date"),
                    (m.get("subject") or "")[:300],
                    cab_index.get((m.get("cabinet") or "").strip()),
                    m.get("location"),
                    [[e.get("name"), e.get("register_id")] for e in m.get("entities") or []],
                ]
                for m in sorted(linked_meetings, key=lambda m: m.get("date") or "", reverse=True)
            ],
        },
    )

    # 6. assistants (Parltrack copy of the EP pages)
    mep_ids = {str(m.get("mep_identifier")) for m in profiles}
    assistants = load_assistants(raw_dir / "parltrack" / "ep_meps.json", mep_ids)

    detail = {
        mid: {
            "interests": interests.get(mid),
            "declared_file_votes": per_mep_votes.get(mid) or [],
            "assistants": assistants.get(mid),
        }
        for mid in mep_ids
    }
    index_extra = {
        r["id"]: {
            "annual_outside_income_eur": r["annual_outside_income_eur"],
            "outside_roles": r["outside_roles"],
            "paid_events": r["paid_events"],
        }
        for r in rows
    }
    return {
        "detail": detail,
        "index": index_extra,
        "stats": {"procedure_match_methods": dict(methods), "files": len(files)},
        "interests": interests,
        "files_index": index,
        "ec_meetings": ec.get("meetings") or [],
        "finance": finance,
    }
