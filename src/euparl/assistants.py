"""Assistants per MEP from the Parltrack MEP dump (ODbL), which copies the Parliament's MEP pages.

Only the names and categories the Parliament publishes are kept. No matching against
lobbyists or anyone else is done here.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

LABELS = {
    "accredited": "Accredited assistants",
    "accredited assistants (grouping)": "Accredited assistants (shared)",
    "local": "Local assistants",
    "local assistants (grouping)": "Local assistants (shared)",
    "paying agents": "Paying agents",
    "paying agents (grouping)": "Paying agents (shared)",
    "service providers": "Service providers",
    "specialised service providers": "Specialised service providers",
    "trainees": "Trainees",
    "assistants to the vice-presidency": "Assistants to the vice-presidency",
    "assistants to the quaestorate": "Assistants to the quaestorate",
    "assistants to the vice-presidency/to the quaestorate": "Assistants to the vice-presidency or quaestorate",
}


def load_assistants(dump: Path, mep_ids: set[str]) -> dict[str, dict[str, Any]]:
    """The dump is a JSON array with one record per line, so it is read line by line."""
    out: dict[str, dict[str, Any]] = {}
    if not dump.exists():
        return out
    with dump.open(encoding="utf-8") as fh:
        for line in fh:
            line = line.strip().lstrip("[,").rstrip("]").rstrip(",").strip()
            if not line.startswith("{"):
                continue
            rec = json.loads(line)
            mid = str(rec.get("UserID"))
            if mid not in mep_ids or not rec.get("assistants"):
                continue
            groups = [
                {"type": LABELS.get(k, k), "names": sorted(v) if isinstance(v, list) else []}
                for k, v in rec["assistants"].items()
            ]
            out[mid] = {
                "groups": [g for g in groups if g["names"]],
                "updated": (rec.get("meta") or {}).get("updated"),
                "source_url": f"https://parltrack.eu/meps/{mid}",  # same pattern as the parltrack source module
            }
    return out
