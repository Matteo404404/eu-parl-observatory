"""Topic trackers built from documented, sourced facts only.

Membership: organisations whose own register entry mentions the topic (see
transparent_scrape.core.tags), plus curated includes, minus curated excludes, from
content/trackers/{topic}.yaml. Inclusion says an entry mentions the topic; it says
nothing about the organisation's position on it.

Member ties count only documented items:
- an event declaration whose paying third party gives that organisation's register id;
- a line in the member's declaration of private interests that contains the
  organisation's full registered name (12+ characters, whole words);
- a declared meeting with that organisation, when meetings are collected.
Press reporting from the YAML file is listed apart and never counted.
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import yaml

DPI_TIE_SECTIONS = {
    "paid_outside_activities": "declared paid activity",
    "memberships_and_other_activities": "declared membership or outside activity",
    "holdings": "declared holding",
    "third_party_support": "declared support from a third party",
}
MIN_NAME = 12


def load_topic_config(content_dir: Path, topic: str) -> dict[str, Any]:
    path = content_dir / "trackers" / f"{topic}.yaml"
    if not path.exists():
        return {"id": topic, "include": [], "exclude": [], "reported_elsewhere": []}
    with path.open(encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def _range_sum(rows: list[list | None]) -> list[int]:
    lo = sum((r[0] or 0) for r in rows if r)
    hi = sum((r[1] if r[1] is not None else (r[0] or 0)) for r in rows if r)
    return [lo, hi]


def _name_pattern(name: str) -> re.Pattern | None:
    name = (name or "").strip()
    if len(name) < MIN_NAME:
        return None
    return re.compile(r"(?<!\w)" + re.escape(name) + r"(?!\w)", re.I)


def _whole_name_hit(p: re.Pattern, text: str) -> bool:
    """The name matches as a whole, not as part of a longer proper name ("Rail Forum Europe")."""
    for m in p.finditer(text):
        before = text[: m.start()].rstrip().split(" ")[-1:] or [""]
        after = text[m.end() :].lstrip().split(" ")[:1] or [""]
        b, a = before[0], after[0]
        if (b[:1].isupper() and b[-1:].isalpha()) or (a[:1].isupper() and len(a) > 1 and a[:1].isalpha()):
            continue
        return True
    return False


def member_ties(org_ids: set[str], orgs_by_id: dict[str, dict], profiles: list[dict], interests: dict[str, dict]) -> list[dict]:
    ties: list[dict] = []
    patterns = {rid: p for rid in org_ids if (p := _name_pattern(orgs_by_id[rid].get("name")))}
    for m in profiles:
        mid = str(m.get("mep_identifier"))
        base = {"mep_id": mid, "name": m.get("name"), "group": m.get("political_group"), "country": m.get("country")}
        s = interests.get(mid) or {}
        for a in s.get("attendance") or []:
            for t in a.get("third_parties") or []:
                if t["register_id"] in org_ids:
                    ties.append({**base, "kind": "declared event paid by the organisation", "register_id": t["register_id"],
                                 "date": a.get("attended_from"), "source_line": t.get("source_line"), "source_url": a.get("pdf_url")})
        for section, label in DPI_TIE_SECTIONS.items():
            for item in (s.get("sections") or {}).get(section) or []:
                text = item.get("source_line") or ""
                for rid, p in patterns.items():
                    if _whole_name_hit(p, text):
                        ties.append({**base, "kind": label, "register_id": rid, "date": s.get("declared_on"),
                                     "source_line": text, "source_url": s.get("dpi_url")})
        for mt in (m.get("ep_meetings") or {}).get("meetings") or []:
            for att in mt.get("attendees") or []:
                if att.get("register_id") in org_ids:
                    ties.append({**base, "kind": "declared meeting", "register_id": att["register_id"], "date": mt.get("date"),
                                 "source_line": mt.get("title"), "source_url": (m.get("ep_meetings") or {}).get("source_url")})
    for t in ties:
        t["organisation"] = orgs_by_id[t["register_id"]].get("name")
    return ties


def build_tracker(
    topic: str,
    label: str,
    config: dict[str, Any],
    organizations: list[dict],
    finance: dict[str, dict],
    ec_by_register_id: dict[str, list],
    profiles: list[dict],
    interests: dict[str, dict],
    *,
    recent_meetings: int = 300,
) -> dict[str, Any]:
    orgs_by_id = {o["register_id"]: o for o in organizations if o.get("register_id")}
    exclude = {str(e["register_id"]): e.get("reason") for e in config.get("exclude") or []}
    include = {str(e["register_id"]): e for e in config.get("include") or []}
    rows = []
    for rid, o in orgs_by_id.items():
        if rid in exclude:
            continue
        evidence = (o.get("tag_evidence") or {}).get(topic)
        if not evidence and rid not in include:
            continue
        f = finance.get(rid) or {}
        why = [{"field": e["field"], "term": e["term"], "excerpt": e["excerpt"]} for e in evidence or []]
        if rid in include:
            why.append({"field": "curated", "term": include[rid].get("reason", ""), "excerpt": include[rid].get("source", "")})
        rows.append({
            "register_id": rid,
            "name": o.get("name"),
            "country": o.get("country"),
            "category": o.get("category"),
            "why": why,
            "lobby_costs": f.get("lobby_costs"),
            "eu_grants_total": f.get("eu_grants_total"),
            "staff_fte": f.get("staff_fte"),
            "ep_accredited": o.get("accredited_persons") or 0,
            "ec_meetings": len(ec_by_register_id.get(rid) or []),
            "period": f.get("period"),
        })
    ids = {r["register_id"] for r in rows}
    months: Counter = Counter()
    meetings = []
    for rid in ids:
        for mt in ec_by_register_id.get(rid) or []:
            months[(mt.get("date") or "")[:7]] += 1
            meetings.append({"date": mt.get("date"), "subject": (mt.get("subject") or "")[:240], "cabinet": mt.get("cabinet"),
                             "register_id": rid, "organisation": orgs_by_id[rid].get("name")})
    meetings.sort(key=lambda m: m.get("date") or "", reverse=True)
    ties = member_ties(ids, orgs_by_id, profiles, interests)
    by_mep: dict[str, dict] = defaultdict(lambda: {"ties": 0})
    for t in ties:
        b = by_mep[t["mep_id"]]
        b.update({k: t[k] for k in ("mep_id", "name", "group", "country")})
        b["ties"] += 1
    return {
        "id": topic,
        "title": config.get("title") or label,
        "terms": config.get("terms") or "",
        "organisations": sorted(rows, key=lambda r: (-(r["ec_meetings"]), r["name"] or "")),
        "excluded": [{"register_id": k, "name": (orgs_by_id.get(k) or {}).get("name"), "reason": v} for k, v in exclude.items()],
        "totals": {
            "organisations": len(rows),
            "lobby_costs_range": _range_sum([r["lobby_costs"] for r in rows]),
            "eu_grants_total": sum(r["eu_grants_total"] or 0 for r in rows),
            "staff_fte": round(sum(r["staff_fte"] or 0 for r in rows), 1),
            "ep_accredited": sum(r["ep_accredited"] for r in rows),
            "ec_meetings": sum(months.values()),
            "member_ties": len(ties),
            "members_tied": len(by_mep),
        },
        "meetings_by_month": dict(sorted((k, v) for k, v in months.items() if k)),
        "recent_meetings": meetings[:recent_meetings],
        "member_ties": sorted(ties, key=lambda t: (t["name"] or "", t.get("date") or "")),
        "members": sorted(by_mep.values(), key=lambda b: -b["ties"]),
        "reported_elsewhere": config.get("reported_elsewhere") or [],
    }
