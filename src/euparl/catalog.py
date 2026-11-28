"""Downloadable datasets: CSV exports of the main tables and a catalogue of every built file."""

from __future__ import annotations

import csv
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

REGISTER = "EU Transparency Register (self-declared, reuse with attribution)"
EP = "European Parliament (MEP declarations, Open Data)"
HTV = "HowTheyVote.eu, ODbL 1.0"
EC = "European Commission transparency log"
PARLTRACK = "Parltrack, ODbL 1.0"

DESCRIPTIONS: dict[str, tuple[str, str]] = {
    "csv/organisations.csv": ("Registered organisations with declared money, staff and topic tags", REGISTER),
    "csv/meps.csv": ("MEPs of the 10th term with turnout, group loyalty and declaration counts", f"{EP}; {HTV}"),
    "csv/declared_interests.csv": ("Summary of each MEP's latest declaration of private interests", EP),
    "csv/declared_interest_items.csv": ("Every item read from the declarations of private interests, with its source line", EP),
    "csv/conflict_declarations.csv": ("Conflict-of-interest declarations per legislative file", EP),
    "csv/commission_meetings.csv": ("Commission meetings with interest representatives", EC),
    "csv/legislative_files.csv": ("Legislative files named in declarations, with vote and meeting counts", f"{EP}; {HTV}"),
    "interests.json": ("Declared-interest summary per MEP", EP),
    "files/index.json": ("Index of legislative files", f"{EP}; {HTV}"),
    "files/": ("Per-file declarations, main votes by group and Commission meetings, one file per year", f"{EP}; {HTV}; {EC}"),
    "trackers/": ("Topic trackers: organisations, money, meetings, member ties", f"{REGISTER}; {EC}; {EP}"),
    "commission_meetings.json": ("All Commission meetings (compact)", EC),
    "mep/": ("One profile per MEP", f"{EP}; {HTV}; {PARLTRACK}"),
    "org_finance/": ("Register money fields per organisation, sharded by register id", REGISTER),
    "org/": ("Organisation page data: register entry, Commission meetings, accredited staff, linked MEPs, sharded by register id", REGISTER),
    "organizations_browse.json": ("Organisations list used by the register browser", REGISTER),
    "dossier_index.json": ("Conflict-of-interest declarations (search index)", EP),
    "voting_summary.json": ("Current-term turnout and group loyalty summary", HTV),
    "changes.json": ("Differences between successive builds", "This site"),
}


def _write_csv(path: Path, header: list[str], rows: Iterable[list[Any]]) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        for r in rows:
            w.writerow(["; ".join(map(str, x)) if isinstance(x, list) else x for x in r])
            n += 1
    return n


def write_csvs(site_data: Path, *, organizations: list[dict], finance: dict[str, dict], profiles: list[dict],
               mep_index: list[dict], interests: dict[str, dict], files: list[dict], ec_meetings: list[dict]) -> None:
    out = site_data / "csv"
    _write_csv(out / "organisations.csv",
               ["register_id", "name", "country", "category", "tags", "lobby_costs_min_eur", "lobby_costs_max_eur", "total_budget_eur",
                "revenue_min_eur", "revenue_max_eur", "eu_grants_total_eur", "staff_persons", "staff_fte", "ep_accredited_persons", "register_url"],
               ([o["register_id"], o.get("name"), o.get("country"), o.get("category"), o.get("tags") or [],
                 *((finance.get(o["register_id"]) or {}).get("lobby_costs") or [None, None]),
                 ((finance.get(o["register_id"]) or {}).get("total_budget") or [None])[0],
                 *((finance.get(o["register_id"]) or {}).get("revenue") or [None, None]),
                 (finance.get(o["register_id"]) or {}).get("eu_grants_total"), o.get("staff_persons"), o.get("staff_fte"),
                 o.get("accredited_persons"), o.get("register_url")] for o in organizations if o.get("register_id")))
    _write_csv(out / "meps.csv",
               ["mep_id", "name", "country", "group", "party", "votes_cast", "turnout", "group_loyalty", "conflict_declarations",
                "declared_conflicts", "annual_outside_income_eur", "outside_roles", "paid_events", "profile_url"],
               ([r.get("id"), r.get("name"), r.get("country"), r.get("group"), r.get("party"), r.get("votes_cast"), r.get("turnout"),
                 r.get("group_loyalty"), r.get("conflicts"), r.get("conflicts_aware"), r.get("annual_outside_income_eur"),
                 r.get("outside_roles"), r.get("paid_events"), r.get("profile_url")] for r in mep_index))
    names = {str(m.get("mep_identifier")): m.get("name") for m in profiles}
    _write_csv(out / "declared_interests.csv",
               ["mep_id", "name", "declared_on", "annual_outside_income_eur", "amounts_not_summed", "outside_roles", "holdings",
                "third_party_support", "paid_events", "declaration_pdf"],
               ([mid, names.get(mid), s.get("declared_on"), s.get("annual_outside_income_eur"), s.get("amounts_not_summed"),
                 s.get("outside_roles"), s.get("holdings"), s.get("third_party_support"), s.get("paid_events"), s.get("dpi_url")]
                for mid, s in interests.items()))
    _write_csv(out / "declared_interest_items.csv",
               ["mep_id", "name", "section", "text", "amount", "currency", "period", "no_income_marked", "source_line", "declaration_pdf"],
               ([mid, names.get(mid), sec, it.get("text"), it.get("amount"), it.get("currency"), it.get("period"), it.get("unpaid"),
                 it.get("source_line"), s.get("dpi_url")]
                for mid, s in interests.items() for sec, items in (s.get("sections") or {}).items() for it in items))
    _write_csv(out / "conflict_declarations.csv",
               ["mep_id", "name", "group", "date", "role", "declared_conflict", "procedure", "procedure_match", "title", "source_pdf"],
               ([str(m.get("mep_identifier")), m.get("name"), m.get("political_group"), c.get("date"), c.get("role"),
                 c.get("awareness_of_conflict"), c.get("procedure"), c.get("procedure_method"), c.get("title"), c.get("source_url")]
                for m in profiles for c in (m.get("declarations") or {}).get("conflicts_of_interest") or []))
    _write_csv(out / "commission_meetings.csv", ["date", "subject", "cabinet", "location", "organisations", "register_ids"],
               ([m.get("date"), m.get("subject"), m.get("cabinet"), m.get("location"), [e.get("name") for e in m.get("entities") or []],
                 [e.get("register_id") for e in m.get("entities") or [] if e.get("register_id")]] for m in ec_meetings))
    _write_csv(out / "legislative_files.csv", ["procedure", "reference", "title", "declarations", "declared_conflicts", "meps", "main_votes", "commission_meetings"],
               ([f["key"], f.get("reference"), f.get("title"), f["declarations"], f["aware"], f["meps"], f["votes"], f["ec_meetings"]] for f in files))


def write_catalog(site_data: Path) -> dict[str, Any]:
    entries = []
    for path in sorted(site_data.rglob("*")):
        if not path.is_file() or path.name in ("catalog.json", ".gitkeep"):
            continue
        rel = path.relative_to(site_data).as_posix()
        key = rel if rel in DESCRIPTIONS else next((k for k in DESCRIPTIONS if k.endswith("/") and rel.startswith(k)), None)
        if key and key.endswith("/") and rel != key:
            continue  # folders are listed once, below
        title, source = DESCRIPTIONS.get(rel, ("", ""))
        entries.append({"path": f"data/{rel}", "bytes": path.stat().st_size, "title": title, "source": source})
    for key, (title, source) in DESCRIPTIONS.items():
        if key.endswith("/") and (site_data / key).exists():
            files = [p for p in (site_data / key).rglob("*") if p.is_file()]
            entries.append({"path": f"data/{key}", "bytes": sum(p.stat().st_size for p in files), "files": len(files), "title": title, "source": source})
    out = {"generated_at": datetime.now(timezone.utc).isoformat(), "entries": entries}
    (site_data / "catalog.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return out
