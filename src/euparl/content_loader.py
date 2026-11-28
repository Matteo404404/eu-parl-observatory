from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

from euparl.config import CONTENT


def _load_yaml_dir(folder: Path) -> list[dict[str, Any]]:
    items = []
    if not folder.exists():
        return items
    for path in sorted(folder.glob("*.yaml")):
        with path.open(encoding="utf-8") as f:
            doc = yaml.safe_load(f) or {}
        doc["_file"] = path.name
        items.append(doc)
    return items


def _sort_by_index(items: list[dict], key: str = "index") -> list[dict]:
    def sort_key(item: dict) -> tuple:
        val = item.get(key)
        try:
            return (0, int(val))
        except (TypeError, ValueError):
            return (1, str(val or ""))

    return sorted(items, key=sort_key)


def load_curated() -> dict[str, list[dict]]:
    orgs = _load_yaml_dir(CONTENT / "organizations")
    return {
        "organizations": orgs,
        "ecosystem": [o for o in orgs if o.get("ecosystem")],
        "meps": [
            m
            for m in _load_yaml_dir(CONTENT / "meps")
            if m.get("status") not in ("hidden", "scaffold")
        ],
        "meps_all": _load_yaml_dir(CONTENT / "meps"),
        "meps_scaffold_count": sum(
            1 for m in _load_yaml_dir(CONTENT / "meps") if m.get("status") == "scaffold"
        ),
        "glossary": _load_yaml_dir(CONTENT / "glossary"),
        "funding": _sort_by_index(_load_yaml_dir(CONTENT / "funding")),
        "groups": _load_yaml_dir(CONTENT / "groups"),
        "sources": _sort_by_index(_load_yaml_dir(CONTENT / "sources")),
    }
