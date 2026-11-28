from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any


def _load_json(path: Path) -> dict[str, Any] | None:
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def load_voting_summary(parsed_dir: Path) -> dict[str, Any] | None:
    return _load_json(parsed_dir / "howtheyvote" / "voting_summary.json")


def load_parltrack_meps(parsed_dir: Path) -> dict[str, Any] | None:
    return _load_json(parsed_dir / "parltrack" / "meps_index.json")


def load_parltrack_status(parsed_dir: Path) -> dict[str, Any] | None:
    return _load_json(parsed_dir / "parltrack" / "dumps_status.json")


def load_epdb_status(parsed_dir: Path) -> dict[str, Any] | None:
    return _load_json(parsed_dir / "epdb" / "status.json")


def voting_for_mep(mep_id: str, voting_payload: dict[str, Any] | None) -> dict[str, Any] | None:
    if not voting_payload:
        return None
    row = (voting_payload.get("by_mep_id") or {}).get(str(mep_id))
    return row or None


def parltrack_for_mep(mep_id: str, parltrack_payload: dict[str, Any] | None) -> dict[str, Any] | None:
    if not parltrack_payload:
        return None
    row = (parltrack_payload.get("by_ep_id") or {}).get(str(mep_id))
    return row or None


def external_links_for_mep(mep_id: str, parltrack_row: dict[str, Any] | None) -> dict[str, str]:
    links: dict[str, str] = {}
    mid = str(mep_id)
    links["howtheyvote"] = f"https://howtheyvote.eu/members/{mid}"  # /meps/ answers 404
    if parltrack_row and parltrack_row.get("profile_url"):
        links["parltrack"] = str(parltrack_row["profile_url"])
    else:
        links["parltrack"] = f"https://parltrack.eu/meps/{mid}"
    return links


def load_ep_meetings(parsed_dir: Path) -> dict[str, dict[str, Any]]:
    """mep_id -> parsed ep_meetings payload (only MEPs whose pages were collected)."""
    out: dict[str, dict[str, Any]] = {}
    for path in sorted((parsed_dir / "ep_meetings").glob("*.json")):
        payload = _load_json(path) or {}
        if payload.get("mep_id"):
            out[str(payload["mep_id"])] = payload
    return out


def _name_key(name: str) -> str:
    return re.sub(r"\s+", " ", name or "").strip().casefold()


def register_name_index(organizations: list[dict[str, Any]]) -> dict[str, list[str]]:
    index: dict[str, list[str]] = {}
    for org in organizations:
        key = _name_key(org.get("name") or "")
        if key and org.get("register_id"):
            index.setdefault(key, []).append(org["register_id"])
    return index


def link_meetings(
    payload: dict[str, Any],
    orgs_by_id: dict[str, dict[str, Any]],
    names: dict[str, list[str]],
) -> dict[str, Any]:
    """Declared meetings with attendees tied to register entries only on an exact match.

    Exact means the register id the EP page links, or else a name equal to exactly one
    register name (ignoring case and spacing). Anything else stays unlinked.
    """
    meetings = []
    for row in payload.get("meetings") or []:
        attendees = []
        for att in row.get("attendees") or []:
            rid, basis = att.get("register_id"), None
            if rid and rid in orgs_by_id:
                basis = "ep_page_link"
            else:
                matches = names.get(_name_key(att.get("name") or ""), [])
                rid = matches[0] if len(matches) == 1 else None
                basis = "exact_name" if rid else None
            attendees.append({"name": att.get("name"), "register_id": rid, "link_basis": basis})
        meetings.append({**{k: row.get(k) for k in ("date", "title", "location", "capacity", "procedures", "committees")}, "attendees": attendees})
    meetings.sort(key=lambda r: r.get("date") or "", reverse=True)
    return {
        "collected": True,
        "count": len(meetings),
        "source_url": payload.get("source_url"),
        "fetched_at": payload.get("fetched_at"),
        "meetings": meetings,
    }
