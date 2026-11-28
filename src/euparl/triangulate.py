"""Merge parsed scraper JSON into MEP profiles for the static site."""

from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml

from transparent_scrape.sources.ep_api import _mep_web_urls

from euparl.procedures import ProcedureIndex

WMM_BASE = "https://www.wheresmymep.eu/mep"


def _load_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def _initials(name: str) -> str:
    parts = [p for p in re.sub(r"[^a-zA-Z\s-]", "", name).split() if p]
    return "".join(p[0] for p in parts)[:2].upper() or "?"


def _country_code(raw: str | None) -> str:
    if not raw:
        return ""
    s = raw.strip()
    if len(s) == 2 and s.isalpha():
        return s.upper()
    if s.lower() in ("germany", "deutschland"):
        return "DE"
    return s[:2].upper() if len(s) >= 2 else s


# The EP vocabulary puts the qualifier after the role (CHAIR_VICE_COMMITTEE).
_ROLE_LABELS = {
    "RAPPORTEUR_SHADOW_REPORT": "shadow rapporteur (report)",
    "RAPPORTEUR_SHADOW_OPINION": "shadow rapporteur (opinion)",
    "RAPPORTEUR_OPINION": "rapporteur (opinion)",
    "MEMBER_DELEGATION_OFFICIAL": "member of an official delegation",
    "MEMBER_NEGOTIATION_INTERINSTITUTIONAL": "member of an interinstitutional negotiation team",
    "CHAIR_VICE_DELEGATION": "delegation vice-chair",
    "CHAIR_VICE_COMMITTEE": "committee vice-chair",
    "CHAIR_DELEGATION": "delegation chair",
    "CHAIR_COMMITTEE": "committee chair",
    "PRESIDENT_VICE": "Vice-President of Parliament",
}


def _role_label(capacity: str) -> str:
    if not capacity:
        return ""
    tail = capacity.split("/")[-1]
    return _ROLE_LABELS.get(tail.upper(), tail.replace("_", " ").lower())


class ParsedIndex:
    """In-memory index of parsed/ data."""

    def __init__(self, parsed_dir: Path) -> None:
        self.parsed_dir = parsed_dir
        self.opensanctions = _load_json(parsed_dir / "opensanctions" / "eu_meps.json").get("by_mep_id") or {}
        self.appf_by_year: dict[int, dict] = {}
        for path in sorted((parsed_dir / "appf").glob("parties_*.json")):
            year = int(path.stem.split("_")[1])
            self.appf_by_year[year] = _load_json(path)
        self.ec_meetings = _load_json(parsed_dir / "ec_meetings" / "2429.json")
        self.procedures = ProcedureIndex.from_htv(parsed_dir.parent / "raw" / "howtheyvote" / "votes.csv.gz")

    def structured(self, mep_id: str) -> dict[str, Any]:
        return _load_json(self.parsed_dir / "declarations" / "structured" / f"{mep_id}.json")

    def ep_meta(self, mep_id: str) -> dict[str, Any]:
        return _load_json(self.parsed_dir / "meps" / f"{mep_id}.json")

    def wmm(self, mep_id: str) -> dict[str, Any]:
        return _load_json(self.parsed_dir / "wmm" / f"{mep_id}.json")

    def financial(self, mep_id: str) -> dict[str, Any]:
        return _load_json(self.parsed_dir / "declarations" / "financial" / f"{mep_id}.json")

    def conflicts(self, mep_id: str) -> dict[str, Any]:
        return _load_json(self.parsed_dir / "declarations" / "conflicts" / f"{mep_id}.json")

    def appf_for_group(self, abbr: str | None, year: int = 2024) -> dict[str, Any] | None:
        if not abbr:
            return None
        payload = self.appf_by_year.get(year) or {}
        for row in payload.get("summary") or []:
            if row.get("abbreviation") == abbr:
                return row
        return None


def _lobby_links_from_wmm(wmm: dict[str, Any], mep_id: str) -> list[dict[str, Any]]:
    links: list[dict[str, Any]] = []
    for act in wmm.get("activities") or []:
        inc = act.get("income_eur") or 0
        flow = act.get("flow") or "member_unpaid"
        if inc > 0 or flow == "member_unpaid":
            links.append(
                {
                    "organization": act.get("organization") or act.get("role", "")[:80],
                    "flow": flow,
                    "link_type": "network",
                    "amount": inc if inc > 0 else None,
                    "currency": "EUR" if inc > 0 else None,
                    "income_band_eur": str(inc) if inc > 0 else "unpaid",
                    "date": None,
                    "plain_label": f"{act.get('role', '')[:120]} — {act.get('income_label', '')}",
                    "evidence_level": "aggregated",
                    "source_url": f"{WMM_BASE}/{mep_id}",
                    "source_title": "Where's My MEP — financial declarations",
                }
            )
    for mt in wmm.get("meetings") or []:
        links.append(
            {
                "organization": mt.get("organization", ""),
                "flow": "meets",
                "link_type": "meeting",
                "amount": None,
                "currency": None,
                "date": mt.get("iso_date") or mt.get("date"),
                "plain_label": (mt.get("subject") or "Disclosed register meeting")[:200],
                "evidence_level": "aggregated",
                "source_url": f"{WMM_BASE}/{mep_id}",
                "source_title": "Where's My MEP — lobby meetings",
            }
        )
    return links


def _money_glance(ep: dict, wmm: dict, fin: dict, conflicts: dict) -> list[str]:
    lines: list[str] = []
    wmin, wmax = wmm.get("income_min_eur"), wmm.get("income_max_eur")
    if wmin is not None and wmax is not None:
        if wmin == wmax == 0:
            lines.append("Declared outside income €0/yr (WMM / EP declarations)")
        else:
            lines.append(f"Declared outside income €{wmin:,}–{wmax:,}/yr (WMM)".replace(",", "."))
    paid = [a for a in (wmm.get("activities") or []) if (a.get("income_eur") or 0) > 0]
    if paid:
        top = paid[0]
        lines.append(
            f"Receives €{top.get('income_eur'):,}/yr — {top.get('organization', top.get('role', ''))[:60]}".replace(",", ".")
        )
    # Meetings come from the EP's own pages (ep_meetings), added in build; WMM meeting
    # lists were never parsed, so they must not produce a "no meetings" line.

    pdf_count = fin.get("pdf_count") or 0
    if pdf_count:
        lines.append(f"{pdf_count} financial declaration PDF(s) on EP profile")

    conf_rows = len(conflicts.get("declarations") or [])
    if conf_rows:
        aware = sum(1 for d in conflicts.get("declarations") or [] if d.get("awareness_of_conflict"))
        lines.append(f"{conf_rows} conflict-of-interest declaration(s) on record ({aware} with declared conflict)")

    if ep.get("mandate_active") is False and ep.get("mandate_ended"):
        lines.append(f"Mandate ended {ep.get('mandate_ended')} (EP API)")

    return lines or ["EP metadata only — no WMM profile yet"]


def build_mep_profile(mep_id: str, index: ParsedIndex) -> dict[str, Any]:
    ep = index.ep_meta(mep_id)
    wmm = index.wmm(mep_id)
    fin = index.financial(mep_id)
    conflicts = index.conflicts(mep_id)
    os_row = index.opensanctions.get(mep_id) or {}

    name = ep.get("label") or wmm.get("name") or f"MEP {mep_id}"
    group = ep.get("political_group") or ""
    party = ep.get("national_party") or ""
    country = _country_code(wmm.get("country") or ep.get("country"))

    gifts = [
        {"role": a.get("role"), "income_label": a.get("income_label")}
        for a in (wmm.get("activities") or [])
        if a.get("is_gift")
    ]
    # The keyword hits in financial PDFs (gifts_hospitality_heuristic) are not parsed
    # gifts, so they stay out of profiles until a real parser exists.

    conflict_rows = []
    for d in conflicts.get("declarations") or []:
        pdf_text = (d.get("pdf_text") or "").strip()
        proc, proc_method = index.procedures.resolve(d)
        conflict_rows.append(
            {
                "doc_id": d.get("doc_id"),
                "date": d.get("document_date"),
                "title": (d.get("title") or "")[:280],
                "awareness_of_conflict": d.get("awareness_of_conflict"),
                "role": _role_label(d.get("capacity_role") or ""),
                "procedure": proc,
                "procedure_method": proc_method,
                "refers_to": d.get("refers_to") or [],
                "has_pdf_text": len(pdf_text) > 100,
                "pdf_excerpt": pdf_text[:600] if len(pdf_text) > 100 else None,
                "pdf_pages": d.get("pdf_pages") or 0,
                "source_url": d.get("pdf_url_used") or d.get("pdf_url"),
            }
        )

    fin_pdfs = []
    for d in fin.get("declarations") or []:
        text_len = len(d.get("pdf_text") or "")
        fin_pdfs.append(
            {
                "doc_id": d.get("doc_id"),
                "pdf_url": d.get("pdf_url"),
                "pages": d.get("pdf_pages"),
                "text_chars": text_len,
            }
        )

    lobby_links = _lobby_links_from_wmm(wmm, mep_id) if wmm else []
    meeting_count = wmm.get("meetings_count") or len(wmm.get("meetings") or [])
    paid_count = wmm.get("paid_activities_count") or sum(
        1 for a in (wmm.get("activities") or []) if (a.get("income_eur") or 0) > 0
    )

    appf_row = index.appf_for_group(ep.get("appf_abbreviation"))

    if paid_count or meeting_count or fin.get("pdf_count") or conflict_rows:
        status = "published"
    elif wmm and wmm.get("income_min_eur") == 0 and meeting_count == 0:
        status = "clean"
    elif ep.get("label"):
        status = "scaffold"
    else:
        status = "unknown"

    slug = re.sub(r"[^a-z0-9]+", "-", name.lower().split()[-1])[:30]
    today = datetime.now(timezone.utc).isoformat()

    slug_urls = _mep_web_urls(
        mep_id,
        ep.get("family_name") or "",
        ep.get("given_name") or "",
        ep.get("label") or name,
    )

    return {
        "id": f"mep-{slug}-{mep_id}",
        "mep_identifier": mep_id,
        "name": name,
        "country": country,
        "political_group": group,
        "national_party": party,
        "initials": _initials(name),
        "role": f"MEP — {group}" if group else "MEP",
        "profile_url": slug_urls[0],
        "money_at_a_glance": _money_glance(ep, wmm, fin, conflicts),
        "declarations": {
            "financial_interests": fin_pdfs[:20],
            "gifts_hospitality": gifts[:30],
            "outside_activities": [
                {
                    "role": a.get("role"),
                    "income_eur": a.get("income_eur"),
                    "flow": a.get("flow"),
                }
                for a in (wmm.get("activities") or [])
            ][:40],
            "conflicts_of_interest": conflict_rows,
        },
        "lobby_links": lobby_links,
        "declarations_structured": index.structured(mep_id) or None,
        "totals": {
            "declared_lobby_meetings_count": None,  # set in build from ep_meetings
            "declared_outside_income_eur_min": wmm.get("income_min_eur"),
            "declared_outside_income_eur_max": wmm.get("income_max_eur"),
            "financial_pdf_count": fin.get("pdf_count") or 0,
            "conflict_declaration_count": len(conflict_rows),
        },
        "europarty_funding": appf_row,
        "opensanctions": {
            "id": os_row.get("opensanctions_id"),
            "citizenship": os_row.get("citizenship") or os_row.get("countries"),
            "topics": os_row.get("topics"),
        }
        if os_row
        else None,
        "mandate_active": ep.get("mandate_active"),
        "mandate_ended": ep.get("mandate_ended"),
        "committees": ep.get("committees") or [],
        "email": ep.get("email") or "",
        "declarations_url": slug_urls[1],
        "summary": (
            f"Auto-triangulated profile. WMM: {'yes' if wmm else 'no'}. "
            f"{paid_count} paid role(s), "
            f"{fin.get('pdf_count') or 0} financial PDF(s), {len(conflict_rows)} conflict row(s)."
        ),
        "sources": [
            {"title": "EP Open Data", "url": slug_urls[0], "publisher": "European Parliament"},
            *(
                [{"title": "Where's My MEP", "url": f"{WMM_BASE}/{mep_id}", "publisher": "Where's My MEP"}]
                if wmm
                else []
            ),
            *(
                [{"title": "APPF europarty funding", "url": "https://www.appf.europa.eu/en/donations-and-contributions", "publisher": "APPF"}]
                if appf_row
                else []
            ),
        ],
        "status": status,
        "last_reviewed": today[:10],
        "auto_triangulated": True,
        "data_layers": {
            "ep_enrich": bool(ep),
            "wmm": bool(wmm),
            "financial": bool(fin.get("pdf_count")),
            "conflicts_metadata": bool(conflict_rows),
            "conflicts_pdf": any(r.get("has_pdf_text") for r in conflict_rows),
            "financial_pdf": bool(fin.get("pdf_count")),
        },
    }


def _load_curated_yaml(content_dir: Path) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    meps_dir = content_dir / "meps"
    if not meps_dir.exists():
        return out
    for path in meps_dir.glob("*.yaml"):
        doc = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        mid = str(doc.get("mep_identifier") or path.stem)
        if mid.isdigit():
            doc["_file"] = path.name
            doc["_curated_manual"] = not doc.get("wmm_auto", False)
            out[mid] = doc
    return out


def merge_curated(auto: dict[str, Any], curated: dict[str, Any] | None) -> dict[str, Any]:
    if not curated:
        return auto
    if curated.get("_curated_manual"):
        merged = dict(curated)
        merged.setdefault("data_layers", auto.get("data_layers"))
        merged["auto_triangulated"] = False
        return merged
    # wmm_auto yaml: prefer richer lobby_links
    merged = {**auto, **curated}
    if len(curated.get("lobby_links") or []) > len(auto.get("lobby_links") or []):
        merged["lobby_links"] = curated["lobby_links"]
    if curated.get("summary"):
        merged["summary"] = curated["summary"]
    merged["auto_triangulated"] = True
    return merged


def triangulate_all(parsed_dir: Path, content_dir: Path) -> list[dict[str, Any]]:
    roster_path = parsed_dir / "meps" / "term_10.json"
    roster = _load_json(roster_path).get("meps") or []
    if not roster:
        raise FileNotFoundError(f"missing roster {roster_path}")

    index = ParsedIndex(parsed_dir)
    curated_by_id = _load_curated_yaml(content_dir)
    profiles: list[dict[str, Any]] = []

    for row in roster:
        mep_id = str(row["identifier"])
        auto = build_mep_profile(mep_id, index)
        profiles.append(merge_curated(auto, curated_by_id.get(mep_id)))

    return profiles


def compact_site_profile(m: dict[str, Any], *, max_links: int = 6) -> dict[str, Any]:
    """Small JSON for browser — drop heavy declaration blobs."""
    links = m.get("lobby_links") or []
    priority = [l for l in links if l.get("flow") in ("receives", "meets", "advisory_paid", "member_paid")]
    show_links = (priority or links)[:max_links]
    decl = m.get("declarations") or {}
    totals = m.get("totals") or {}
    return {
        "id": m.get("id"),
        "mep_identifier": m.get("mep_identifier"),
        "name": m.get("name"),
        "country": m.get("country"),
        "political_group": m.get("political_group"),
        "national_party": m.get("national_party"),
        "status": m.get("status"),
        "initials": m.get("initials"),
        "profile_url": m.get("profile_url"),
        "money_at_a_glance": (m.get("money_at_a_glance") or [])[:5],
        "lobby_links": show_links,
        "lobby_links_total": len(links),
        "summary": (m.get("summary") or "")[:320],
        "sources": (m.get("sources") or [])[:3],
        "totals": totals,
        "data_layers": m.get("data_layers"),
        "conflict_count": len(decl.get("conflicts_of_interest") or []),
    }


def slim_mep_network(network: dict[str, Any], *, max_edges: int = 500) -> dict[str, Any]:
    """Cap graph size so Cytoscape does not freeze the browser."""
    edges = network.get("edges") or []
    if len(edges) <= max_edges:
        return network
    ranked = sorted(
        edges,
        key=lambda e: (
            0 if e.get("flow") == "receives" else 1 if e.get("flow") == "meets" else 2,
            e.get("source", ""),
        ),
    )
    keep = ranked[:max_edges]
    node_ids = {e["source"] for e in keep} | {e["target"] for e in keep}
    nodes = [n for n in network.get("nodes") or [] if n["id"] in node_ids]
    return {
        **network,
        "nodes": nodes,
        "edges": keep,
        "edge_count": len(keep),
        "truncated_from": len(edges),
    }


def build_appf_site_payload(parsed_dir: Path) -> dict[str, Any]:
    years = sorted(
        int(p.stem.split("_")[1]) for p in (parsed_dir / "appf").glob("parties_*.json")
    )
    by_year: dict[str, Any] = {}
    for year in years:
        payload = _load_json(parsed_dir / "appf" / f"parties_{year}.json")
        summary = payload.get("summary") or []
        details = payload.get("party_details") or {}
        top_donors: list[dict[str, Any]] = []
        for abbr, block in details.items():
            for kind, rows in (("contribution", block.get("contributors") or []), ("donation", block.get("donations") or [])):
                for row in rows:
                    if not row.get("name"):
                        continue
                    top_donors.append(
                        {
                            "party": abbr,
                            "kind": kind,
                            "name": row.get("name"),
                            "country": row.get("country"),
                            "amount_eur": row.get("amount_eur"),
                        }
                    )
        top_donors.sort(key=lambda x: -(x.get("amount_eur") or 0))
        by_year[str(year)] = {
            "layout": payload.get("layout", "modern"),
            "fetched_at": payload.get("fetched_at"),
            "summary": summary,
            "top_donors": top_donors[:40],
        }
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "years": years,
        "by_year": by_year,
        "source_url": "https://www.appf.europa.eu/en/donations-and-contributions",
    }


def build_ec_meetings_summary(parsed_dir: Path) -> dict[str, Any]:
    payload = _load_json(parsed_dir / "ec_meetings" / "2429.json")
    meetings = payload.get("meetings") or []
    by_reg = payload.get("by_register_id") or {}
    top_orgs = sorted(by_reg.items(), key=lambda x: len(x[1]), reverse=True)[:30]

    cab_counts: Counter = Counter()
    cab_orgs: dict[str, set[str]] = defaultdict(set)
    for meeting in meetings:
        cab = (meeting.get("cabinet") or "Unknown").replace("&#8217;", "'").replace("&#238;", "î")
        cab_counts[cab] += 1
        for entity in meeting.get("entities") or []:
            rid = entity.get("register_id")
            if rid:
                cab_orgs[cab].add(rid)

    by_cabinet = [
        {
            "cabinet": cab,
            "meeting_count": cab_counts[cab],
            "org_count": len(cab_orgs.get(cab) or []),
        }
        for cab, _ in cab_counts.most_common(14)
    ]

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dataset": "2429",
        "total_meetings": payload.get("total_meetings") or len(meetings),
        "organizations_with_meetings": len(by_reg),
        "top_register_ids": [{"register_id": rid, "meeting_count": len(rows)} for rid, rows in top_orgs],
        "by_cabinet": by_cabinet,
        "source_url": "https://ec.europa.eu/transparencyinitiative/meetings/",
    }
