"""What changed between the previous build (the site/data on disk) and this one."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HISTORY = 12


def _load(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def snapshot(site_data: Path) -> dict[str, Any]:
    """Read the parts of the current site data a diff needs, before the build overwrites them."""
    orgs = _load(site_data / "organizations_browse.json") or []
    dossier = (_load(site_data / "dossier_index.json") or {}).get("rows") or []
    interests = (_load(site_data / "interests.json") or {}).get("rows") or []
    stats = _load(site_data / "stats.json") or {}
    return {
        "built_at": stats.get("generated_at"),
        "orgs": {o["register_id"]: {"name": o.get("name"), "budget": o.get("budget_max_eur")} for o in orgs if o.get("register_id")},
        "declarations": {r["doc_id"]: r for r in dossier if r.get("doc_id")},
        "interests": {r["id"]: r for r in interests},
        "ec_meetings": (_load(site_data / "ec_meetings_summary.json") or {}).get("total_meetings"),
    }


def diff(prev: dict[str, Any], cur: dict[str, Any], *, limit: int = 300) -> dict[str, Any]:
    po, co = prev["orgs"], cur["orgs"]
    new_orgs = [{"register_id": k, "name": v["name"]} for k, v in co.items() if k not in po]
    gone = [{"register_id": k, "name": v["name"]} for k, v in po.items() if k not in co]
    budgets = [
        {"register_id": k, "name": v["name"], "before": po[k]["budget"], "after": v["budget"]}
        for k, v in co.items()
        if k in po and po[k]["budget"] != v["budget"]
    ]
    new_decl = [
        {k: r.get(k) for k in ("doc_id", "mep_id", "mep_name", "date", "role", "aware", "procedure")}
        for d, r in cur["declarations"].items()
        if d not in prev["declarations"]
    ]
    new_dpi = [
        {"id": k, "name": r.get("name"), "before": (prev["interests"].get(k) or {}).get("declared_on"), "after": r.get("declared_on")}
        for k, r in cur["interests"].items()
        if prev["interests"] and (prev["interests"].get(k) or {}).get("declared_on") != r.get("declared_on")
    ]
    return {
        "from": prev.get("built_at"),
        "to": cur.get("built_at"),
        "counts": {
            "new_registrants": len(new_orgs),
            "removed_registrants": len(gone),
            "changed_lobby_costs": len(budgets),
            "new_conflict_declarations": len(new_decl),
            "changed_interest_declarations": len(new_dpi),
            "commission_meetings_before": prev.get("ec_meetings"),
            "commission_meetings_after": cur.get("ec_meetings"),
        },
        "new_registrants": new_orgs[:limit],
        "removed_registrants": gone[:limit],
        "changed_lobby_costs": sorted(budgets, key=lambda b: -abs((b["after"] or 0) - (b["before"] or 0)))[:limit],
        "new_conflict_declarations": sorted(new_decl, key=lambda r: r.get("date") or "", reverse=True)[:limit],
        "changed_interest_declarations": new_dpi[:limit],
    }


def write_changes(site_data: Path, prev: dict[str, Any], cur: dict[str, Any]) -> dict[str, Any]:
    path = site_data / "changes.json"
    old = _load(path) or {"history": []}
    d = diff(prev, cur)
    changed = any(v for k, v in d["counts"].items() if not k.startswith("commission")) or (
        d["counts"]["commission_meetings_before"] != d["counts"]["commission_meetings_after"]
    )
    history = old.get("history") or []
    if changed and prev.get("orgs"):
        history = [d, *history][:HISTORY]
    out = {"checked_at": datetime.now(timezone.utc).isoformat(), "history": history}
    path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return out
