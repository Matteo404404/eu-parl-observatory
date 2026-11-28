"""Legislative files (procedures): declarations, main roll-call votes, Commission meetings.

Votes come from HowTheyVote (ODbL). Only main votes (is_main) are used, so each file
shows its decisive votes, not every amendment. A member's vote is listed next to a
declaration as two facts side by side; nothing here infers a cause.
"""

from __future__ import annotations

import csv
import gzip
import re
from collections import defaultdict
from pathlib import Path
from typing import Any

from euparl.procedures import CODE, proc_key

POSITIONS = ("FOR", "AGAINST", "ABSTENTION", "DID_NOT_VOTE")


def load_main_votes(votes_csv_gz: Path, keys: set[str]) -> dict[str, list[dict[str, Any]]]:
    """procedure key -> main votes, oldest first."""
    out: dict[str, list[dict[str, Any]]] = defaultdict(list)
    if not votes_csv_gz.exists():
        return out
    with gzip.open(votes_csv_gz, "rt", encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            key = proc_key(row.get("procedure_reference"))
            if key in keys and (row.get("is_main") or "").lower() == "true":
                out[key].append(
                    {
                        "vote_id": row["id"],
                        "date": (row.get("timestamp") or "")[:10],
                        "title": row.get("display_title") or row.get("procedure_title") or "",
                        "reference": row.get("procedure_reference"),
                        "procedure_title": row.get("procedure_title"),
                        "result": row.get("result") or None,
                        "url": f"https://howtheyvote.eu/votes/{row['id']}",
                    }
                )
    for rows in out.values():
        rows.sort(key=lambda r: r["date"])
    return out


def scan_member_votes(member_votes_gz: Path, vote_ids: set[str]):
    """(positions[(vote_id, member_id)], by_group[vote_id][group][position])."""
    positions: dict[tuple[str, str], str] = {}
    by_group: dict[str, dict[str, dict[str, int]]] = defaultdict(lambda: defaultdict(lambda: dict.fromkeys(POSITIONS, 0)))
    if not member_votes_gz.exists():
        return positions, by_group
    with gzip.open(member_votes_gz, "rt", encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            vid = row.get("vote_id")
            if vid not in vote_ids:
                continue
            pos = (row.get("position") or "").upper()
            positions[(vid, row.get("member_id") or "")] = pos
            if pos in POSITIONS:
                by_group[vid][row.get("group_code") or "?"][pos] += 1
    return positions, by_group


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def match_ec_meetings(meetings: list[dict[str, Any]], files: dict[str, dict[str, Any]]) -> dict[str, list[dict]]:
    """Commission meetings whose subject names a file: its procedure code, or its full title (25+ chars)."""
    titles = {k: _norm(f.get("title") or "") for k, f in files.items()}
    titles = {k: t for k, t in titles.items() if len(t) >= 25}
    out: dict[str, list[dict]] = defaultdict(list)
    for m in meetings:
        subject = m.get("subject") or ""
        hits = {f"{c.group(1)}/{c.group(2)}" for c in CODE.finditer(subject)} & set(files)
        ns = _norm(subject)
        hits |= {k for k, t in titles.items() if t in ns}
        for k in hits:
            out[k].append(
                {
                    "date": m.get("date"),
                    "subject": subject[:300],
                    "cabinet": m.get("cabinet"),
                    "organisations": [{"name": e.get("name"), "register_id": e.get("register_id")} for e in m.get("entities") or []][:6],
                    "match": "procedure code" if CODE.search(subject) else "file title",
                }
            )
    return out


def build_files(profiles: list[dict], raw_dir: Path, ec_meetings: list[dict]) -> tuple[dict[str, dict], dict[str, list]]:
    """(files by key, declared-file votes by MEP id)."""
    files: dict[str, dict[str, Any]] = {}
    for m in profiles:
        for row in (m.get("declarations") or {}).get("conflicts_of_interest") or []:
            key = row.get("procedure")
            if not key:
                continue
            f = files.setdefault(key, {"key": key, "declarations": []})
            f["declarations"].append(
                {
                    "mep_id": str(m.get("mep_identifier")),
                    "name": m.get("name"),
                    "group": m.get("political_group"),
                    "role": row.get("role"),
                    "date": row.get("date"),
                    "aware": bool(row.get("awareness_of_conflict")),
                    "source_url": row.get("source_url"),
                    "match": row.get("procedure_method"),
                }
            )
    htv = raw_dir / "howtheyvote"
    votes = load_main_votes(htv / "votes.csv.gz", set(files))
    vote_ids = {v["vote_id"] for rows in votes.values() for v in rows}
    positions, by_group = scan_member_votes(htv / "member_votes.csv.gz", vote_ids)
    for key, f in files.items():
        rows = votes.get(key) or []
        f["reference"] = rows[0]["reference"] if rows else None
        f["title"] = rows[0]["procedure_title"] if rows else None
        f["votes"] = [
            {**{k: v[k] for k in ("vote_id", "date", "title", "result", "url")}, "by_group": {g: dict(c) for g, c in by_group.get(v["vote_id"], {}).items()}}
            for v in rows
        ]
        f["declarations"].sort(key=lambda d: d.get("date") or "")
    for key, rows in match_ec_meetings(ec_meetings, files).items():
        files[key]["ec_meetings"] = sorted(rows, key=lambda r: r.get("date") or "")
    per_mep: dict[str, list] = defaultdict(list)
    for key, f in files.items():
        for d in f["declarations"]:
            per_mep[d["mep_id"]].append(
                {
                    "procedure": key,
                    "reference": f.get("reference"),
                    "title": f.get("title"),
                    "declared_on": d["date"],
                    "role": d["role"],
                    "aware": d["aware"],
                    "source_url": d["source_url"],
                    # only votes on or after the declaration: "how the member then voted"
                    "votes": [
                        {"date": v["date"], "title": v["title"], "url": v["url"], "position": positions.get((v["vote_id"], d["mep_id"]))}
                        for v in f["votes"]
                        if not d["date"] or v["date"] >= d["date"]
                    ],
                    "earlier_votes": sum(1 for v in f["votes"] if d["date"] and v["date"] < d["date"]),
                }
            )
    return files, per_mep
