"""Data-driven site insights from parsed register + MEP profiles."""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

TAG_LABELS = {
    "israel_palestine": "Israel / Palestine",
    "russia_energy": "Russia / energy",
    "tobacco": "Tobacco",
    "defense": "Defence",
    "big_tech": "Big tech",
    "finance": "Finance",
    "agriculture": "Agriculture",
    "fossil_fuels": "Fossil fuels",
    "pharma": "Pharma",
    "gambling": "Gambling",
}

GROUP_COLORS = {
    "PPE": "#3b82f6",
    "S&D": "#f43f5e",
    "Renew": "#eab308",
    "Greens/EFA": "#22c55e",
    "Verts/ALE": "#a855f7",
    "ECR": "#06b6d4",
    "PfE": "#6366f1",
    "The Left": "#ef4444",
    "NI": "#94a3b8",
    "ESN": "#64748b",
}

TOPIC_GLOSSARY_IDS: frozenset[str] = frozenset()

INSTITUTIONAL_SOURCE_DOMAINS = (
    "europa.eu",
    "europarl.europa.eu",
    "appf.europa.eu",
    "wheresmymep.eu",
    "lobbyfacts.eu",
    "propublica.org",
    "github.com",
)


def _norm_name(s: str | None) -> str:
    s = re.sub(r"[^a-z0-9 ]", "", (s or "").lower())
    return " ".join(s.split())


def _register_index(organizations: list[dict]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for org in organizations:
        for key in (org.get("name"), org.get("acronym")):
            if key and len(str(key)) > 3:
                out[_norm_name(str(key))] = org
    return out


def _match_register(org_name: str, reg_index: dict[str, dict]) -> dict | None:
    n = _norm_name(org_name)
    if not n:
        return None
    if n in reg_index:
        return reg_index[n]
    for rk, row in reg_index.items():
        if len(rk) > 8 and (rk in n or n in rk):
            return row
    return None


def build_register_tag_matrix(profiles: list[dict], organizations: list[dict]) -> dict[str, Any]:
    reg_index = _register_index(organizations)
    matrix: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    matched_links = 0
    for mep in profiles:
        grp = mep.get("political_group") or "?"
        for link in mep.get("lobby_links") or []:
            hit = _match_register(link.get("organization") or "", reg_index)
            if not hit:
                continue
            matched_links += 1
            tags = hit.get("tags") or ["other"]
            for tag in tags:
                matrix[grp][tag] += 1
    groups = sorted(matrix.keys(), key=lambda g: -sum(matrix[g].values()))
    tags = sorted({t for row in matrix.values() for t in row}, key=lambda t: -sum(matrix[g].get(t, 0) for g in groups))
    return {
        "matched_links": matched_links,
        "groups": groups,
        "tags": tags,
        "tag_labels": TAG_LABELS,
        "cells": {g: dict(matrix[g]) for g in groups},
        "note": (
            "Counts MEP declaration links that fuzzy-match a Transparency Register organisation "
            "(Where's My MEP / EP financial declarations). Not all outside roles are lobbying."
        ),
    }


def build_group_summaries(profiles: list[dict]) -> list[dict[str, Any]]:
    buckets: dict[str, dict[str, Any]] = {}
    for mep in profiles:
        code = mep.get("political_group") or "?"
        bucket = buckets.setdefault(
            code,
            {
                "code": code,
                "mep_count": 0,
                "documented": 0,
                "with_outside_income": 0,
                "with_meetings": 0,
                "flows": Counter(),
                "link_total": 0,
            },
        )
        bucket["mep_count"] += 1
        if mep.get("status") in ("published", "clean"):
            bucket["documented"] += 1
        totals = mep.get("totals") or {}
        if (totals.get("declared_outside_income_eur_max") or 0) > 0:
            bucket["with_outside_income"] += 1
        if totals.get("declared_lobby_meetings_count"):
            bucket["with_meetings"] += 1
        links = mep.get("lobby_links") or []
        bucket["link_total"] += len(links)
        for link in links:
            bucket["flows"][link.get("flow") or "link"] += 1

    rows = []
    for code, bucket in sorted(buckets.items(), key=lambda x: -x[1]["mep_count"]):
        rows.append(
            {
                "code": code,
                "color": GROUP_COLORS.get(code, "#64748b"),
                "mep_count": bucket["mep_count"],
                "documented": bucket["documented"],
                "with_outside_income": bucket["with_outside_income"],
                "with_meetings": bucket["with_meetings"],
                "link_total": bucket["link_total"],
                "flows": dict(bucket["flows"]),
            }
        )
    return rows


def build_key_concepts(
    *,
    stats: dict,
    organizations: list[dict],
    profiles: list[dict],
    curated_glossary: list[dict],
    appf: dict | None,
    ec_meetings: dict | None,
) -> dict[str, list[dict[str, Any]]]:
    """Merge hand-written glossary with register/MEP-derived concepts."""
    tag_counts = stats.get("tag_counts") or {}
    cats = Counter(o.get("category") or "Unknown" for o in organizations)
    flows = Counter()
    for m in profiles:
        for l in m.get("lobby_links") or []:
            flows[l.get("flow") or "?"] += 1

    generated: list[dict[str, Any]] = [
        {
            "id": "auto-register-scale",
            "term": f"{stats.get('lobby_organizations', 0):,} organisations in the EU register",
            "summary": (
                f"This build indexes {stats.get('lobby_organizations', 0):,} interest representatives "
                f"and {stats.get('accredited_total', 0):,} accredited persons. "
                "Mandatory registration has applied to most EU lobbyists since 2021."
            ),
            "bullets": [
                f"Top register categories: {cats.most_common(3)[0][0][:70]} ({cats.most_common(3)[0][1]:,})",
                f"Trade/business associations: {sum(v for k, v in cats.items() if 'Trade' in k or 'business' in k.lower()):,}",
                f"NGO-style entries: {sum(v for k, v in cats.items() if 'Non-governmental' in k):,}",
            ],
            "sources": [
                {"label": "EU Transparency Register", "url": "https://transparency-register.europa.eu/"},
                {"label": "Official guidelines", "url": "https://transparency-register.europa.eu/guidance/guidelines_en"},
            ],
            "_generated": True,
        },
        {
            "id": "auto-topic-tags",
            "term": "Topic exposure in the register (auto-tagged)",
            "summary": (
                "We tag register organisations by declared goals and sector keywords. "
                "These counts show where Brussels lobbying mass is concentrated — not individual guilt."
            ),
            "bullets": [
                f"{TAG_LABELS.get(tag, tag)}: {count:,} organisations"
                for tag, count in sorted(tag_counts.items(), key=lambda x: -x[1])[:8]
            ],
            "sources": [{"label": "This observatory build", "url": "https://github.com/Matteo404404/eu-parl-observatory"}],
            "_generated": True,
        },
        {
            "id": "auto-mep-declarations",
            "term": "MEP outside roles & income (official declarations)",
            "summary": (
                f"From EP / Where's My MEP data for term 10: {flows.get('receives', 0)} paid outside roles, "
                f"{flows.get('meets', 0)} declared lobby meetings, "
                f"{flows.get('advisory_paid', 0)} paid advisory roles, "
                f"{flows.get('member_unpaid', 0)} unpaid board/network roles."
            ),
            "body": (
                "Financial and conflict declarations list employers, boards, and advisory work. "
                "Most links are legal outside employment — the risk is overlap with files MEPs vote on. "
                "This site surfaces patterns; journalists still need case-by-case verification."
            ),
            "sources": [
                {"label": "EP MEP search", "url": "https://www.europarl.europa.eu/meps/en/search"},
                {"label": "Where's My MEP", "url": "https://www.wheresmymep.eu/"},
            ],
            "_generated": True,
        },
    ]

    if appf and appf.get("years"):
        year = max(appf["years"])
        rows = (appf.get("by_year") or {}).get(str(year), {}).get("summary") or []
        top = sorted(rows, key=lambda r: (r.get("contributions_legal_persons_eur") or 0), reverse=True)[:4]
        generated.append(
            {
                "id": "auto-appf",
                "term": f"Europarty public funding (APPF {year})",
                "summary": (
                    "European parties receive public contributions and must disclose donations from legal persons. "
                    "This is official party-level finance, separate from individual MEP income."
                ),
                "bullets": [
                    f"{r.get('abbreviation')}: €{int(r.get('contributions_legal_persons_eur') or 0):,} contributions, "
                    f"€{int(r.get('donations_legal_persons_eur') or 0):,} donations (legal persons)"
                    for r in top
                ],
                "sources": [
                    {
                        "label": "APPF donations register",
                        "url": appf.get("source_url") or "https://www.appf.europa.eu/en/donations-and-contributions",
                    }
                ],
                "_generated": True,
            }
        )

    if ec_meetings:
        generated.append(
            {
                "id": "auto-ec-meetings",
                "term": "Commission lobby meetings (transparency log)",
                "summary": (
                    f"Dataset 2429 logs {ec_meetings.get('total_meetings', 0):,} meetings with "
                    f"{ec_meetings.get('organizations_with_meetings', 0):,} registered organisations."
                ),
                "body": (
                    "Commissioners and top officials publish lobby meetings. "
                    "This captures executive-branch access, not EP votes — but shows who reaches the Berlaymont."
                ),
                "sources": [
                    {
                        "label": "EC transparency initiative",
                        "url": ec_meetings.get("source_url") or "https://ec.europa.eu/transparencyinitiative/meetings/",
                    }
                ],
                "_generated": True,
            }
        )

    neutral_curated = list(curated_glossary)
    topic_briefings: list[dict] = []

    ordered: list[dict] = []
    seen_terms: set[str] = set()
    for item in generated + neutral_curated:
        key = _norm_name(item.get("term", ""))
        if key in seen_terms:
            continue
        seen_terms.add(key)
        ordered.append(item)

    return {"concepts": ordered, "topic_briefings": topic_briefings}


def _is_institutional_url(url: str | None) -> bool:
    if not url:
        return False
    return any(d in url for d in INSTITUTIONAL_SOURCE_DOMAINS)


def split_sources(sources: list[dict]) -> tuple[list[dict], list[dict]]:
    inst, press = [], []
    for s in sources:
        url = s.get("url") or ""
        if _is_institutional_url(url):
            inst.append(s)
        else:
            press.append(s)
    return inst, press


def build_funding_sections(
    *,
    curated_funding: list[dict],
    appf: dict | None,
    organizations: list[dict],
    ec_meetings: dict | None,
) -> dict[str, list[dict[str, Any]]]:
    official: list[dict[str, Any]] = []

    if appf and appf.get("years"):
        year = max(appf["years"])
        rows = sorted(
            (appf.get("by_year") or {}).get(str(year), {}).get("summary") or [],
            key=lambda r: (r.get("contributions_legal_persons_eur") or 0),
            reverse=True,
        )
        for row in rows[:6]:
            official.append(
                {
                    "id": f"appf-{row.get('abbreviation')}-{year}",
                    "amount": f"€{int(row.get('contributions_legal_persons_eur') or 0):,}",
                    "label": f"{row.get('party') or row.get('abbreviation')} — public contributions ({year})",
                    "detail": f"Donations from legal persons: €{int(row.get('donations_legal_persons_eur') or 0):,}",
                    "source_label": "APPF official register",
                    "source_url": appf.get("source_url"),
                    "kind": "official",
                }
            )

    if ec_meetings:
        official.append(
            {
                "id": "ec-meetings-volume",
                "amount": f"{ec_meetings.get('total_meetings', 0):,}",
                "label": "Commission lobby meetings (transparency log)",
                "detail": f"{ec_meetings.get('organizations_with_meetings', 0):,} registered organisations with ≥1 meeting",
                "source_label": "European Commission",
                "source_url": ec_meetings.get("source_url"),
                "kind": "official",
            }
        )

    top_budget = sorted(organizations, key=lambda o: (o.get("budget_max_eur") or 0), reverse=True)[:6]
    for org in top_budget:
        budget = org.get("budget_max_eur")
        if not budget:
            continue
        official.append(
            {
                "id": f"register-budget-{org.get('register_id')}",
                "amount": f"€{int(budget):,}+",
                "label": org.get("name"),
                "detail": f"{org.get('category') or 'Register entry'} — self-declared annual lobby spend (upper band)",
                "source_label": "EU Transparency Register",
                "source_url": org.get("register_url") or "https://transparency-register.europa.eu/",
                "kind": "register",
            }
        )

    reference: list[dict[str, Any]] = []
    for row in curated_funding:
        links = []
        if row.get("primary_url"):
            links.append({"label": row.get("primary_label") or "Primary source", "url": row["primary_url"]})
        if row.get("primary_url_2"):
            links.append({"label": row.get("primary_label_2") or "Related source", "url": row["primary_url_2"]})
        if row.get("source_url") and not _is_institutional_url(row.get("source_url")):
            links.append({"label": row.get("source_label") or "Press", "url": row["source_url"], "press": True})

        reference.append(
            {
                "id": row.get("id"),
                "amount": row.get("amount"),
                "label": row.get("label"),
                "detail": row.get("detail"),
                "links": links,
                "kind": "reference",
            }
        )

    return {"official": official, "press": reference}


def build_funding_cards(**kwargs) -> dict[str, list[dict[str, Any]]]:
    """Back-compat wrapper."""
    return build_funding_sections(**kwargs)


def mep_index_row(
    m: dict[str, Any],
    *,
    voting: dict[str, Any] | None = None,
) -> dict[str, Any]:
    links = m.get("lobby_links") or []
    paid = [l for l in links if l.get("flow") in ("receives", "meets", "advisory_paid", "member_paid")]
    totals = m.get("totals") or {}
    conflicts_list = (m.get("declarations") or {}).get("conflicts_of_interest") or []
    procedures = sorted({c.get("procedure") for c in conflicts_list if c.get("procedure")})
    return {
        "id": str(m.get("mep_identifier")),
        "name": m.get("name"),
        "country": m.get("country"),
        "group": m.get("political_group"),
        "party": m.get("national_party"),
        "status": m.get("status"),
        "profile_url": m.get("profile_url"),
        "links_total": len(links),
        "links_paid": len(paid),
        "outside_income_max": totals.get("declared_outside_income_eur_max"),
        "meetings": totals.get("declared_lobby_meetings_count"),  # None = not collected
        "conflicts": len((m.get("declarations") or {}).get("conflicts_of_interest") or []),
        "conflicts_pdf": sum(
            1
            for c in (m.get("declarations") or {}).get("conflicts_of_interest") or []
            if c.get("has_pdf_text")
        ),
        "conflicts_aware": sum(
            1
            for c in (m.get("declarations") or {}).get("conflicts_of_interest") or []
            if c.get("awareness_of_conflict")
        ),
        "committees": len(m.get("committees") or []),
        "committee_codes": (m.get("committees") or [])[:4],
        "has_gifts": bool((m.get("declarations") or {}).get("gifts_hospitality")),
        "opensanctions": bool(m.get("opensanctions")),
        "procedures": procedures[:6],
        "mandate_active": m.get("mandate_active"),
        "votes_cast": (voting or {}).get("votes_cast"),
        "turnout": (voting or {}).get("turnout"),
        "group_loyalty": (voting or {}).get("group_loyalty"),
    }


def mep_detail_export(
    m: dict[str, Any],
    *,
    voting: dict[str, Any] | None = None,
    external_links: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Full profile for lazy load — all links, no huge PDF blobs."""
    decl = m.get("declarations") or {}
    conflicts = decl.get("conflicts_of_interest") or []
    links = m.get("lobby_links") or []
    os_row = m.get("opensanctions") or {}
    country = m.get("country") or ""
    if not country and os_row.get("citizenship"):
        cit = os_row["citizenship"]
        country = cit[0] if isinstance(cit, list) and cit else str(cit)
    return {
        "id": str(m.get("mep_identifier")),
        "name": m.get("name"),
        "country": country,
        "political_group": m.get("political_group"),
        "national_party": m.get("national_party"),
        "status": m.get("status"),
        "initials": m.get("initials"),
        "profile_url": m.get("profile_url"),
        "declarations_url": m.get("declarations_url"),
        "summary": m.get("summary"),
        "badges": [
            (b.get("label") if isinstance(b, dict) else str(b))
            for b in (m.get("badges") or [])
        ],
        "money_at_a_glance": m.get("money_at_a_glance") or [],
        "lobby_links": links,
        "ep_meetings": m.get("ep_meetings") or {"collected": False},
        "outside_activities": (decl.get("outside_activities") or [])[:35],
        "gifts_hospitality": (decl.get("gifts_hospitality") or [])[:25],
        "committees": m.get("committees") or [],
        "mandate_active": m.get("mandate_active"),
        "mandate_ended": m.get("mandate_ended"),
        "totals": m.get("totals") or {},
        "europarty_funding": m.get("europarty_funding"),
        "opensanctions": os_row or None,
        "sources": m.get("sources") or [],
        "data_layers": m.get("data_layers"),
        "conflict_count": len(conflicts),
        "conflict_pdf_count": sum(1 for c in conflicts if c.get("has_pdf_text")),
        "conflicts": conflicts,
        "declarations_meta": {
            "financial_pdf_count": (m.get("totals") or {}).get("financial_pdf_count") or 0,
            "conflict_declaration_count": (m.get("totals") or {}).get("conflict_declaration_count") or 0,
        },
        "voting": voting or None,
        "external_links": external_links or {},
    }


FLOW_LABELS = {
    "receives": "Receives money",
    "pays": "Pays",
    "meets": "Meetings",
    "member_unpaid": "Unpaid role",
    "member_paid": "Paid role",
    "advisory_paid": "Paid advisory",
    "gifted": "Gift",
    "funded_trip": "Funded trip",
}

EVIDENCE_LABELS = {
    "documented": "Curated + sourced",
    "register": "Official register",
    "accredited": "EP accreditation",
    "aggregated": "Declaration aggregate (WMM/EP)",
    "unknown": "Unclassified",
}


def build_lobby_footprint(
    *,
    organizations: list[dict],
    org_mep_index: dict[str, Any] | None,
    org_extras: dict[str, Any] | None,
    tag_counts: dict[str, int] | None,
) -> dict[str, Any]:
    """Cross-institution descriptive stats: register tags vs EC meetings vs MEP links."""
    by_reg = (org_mep_index or {}).get("by_register_id") or {}
    ec_by_org = (org_extras or {}).get("by_register_id") or {}

    tag_ec: dict[str, int] = {}
    tag_mep_links: dict[str, int] = {}
    for org in organizations:
        tags = org.get("tags") or []
        rid = org.get("register_id")
        ec_n = (ec_by_org.get(rid) or {}).get("ec_meeting_count") or 0
        mep_n = (by_reg.get(rid) or {}).get("mep_count") or 0
        for tag in tags:
            if ec_n:
                tag_ec[tag] = tag_ec.get(tag, 0) + ec_n
            if mep_n:
                tag_mep_links[tag] = tag_mep_links.get(tag, 0) + mep_n

    rows = []
    for tag, reg_n in sorted((tag_counts or {}).items(), key=lambda x: -x[1]):
        rows.append(
            {
                "tag": tag,
                "register_orgs": reg_n,
                "ec_meetings": tag_ec.get(tag, 0),
                "mep_link_mentions": tag_mep_links.get(tag, 0),
            }
        )

    return {
        "by_tag": rows[:20],
        "ec_meetings_total": sum(
            (row.get("ec_meeting_count") or 0) for row in ec_by_org.values()
        ),
        "orgs_with_ec_meetings": sum(
            1 for row in ec_by_org.values() if (row.get("ec_meeting_count") or 0) > 0
        ),
    }


def build_analytics(
    *,
    profiles: list[dict],
    organizations: list[dict],
    stats: dict,
    network_meta: dict | None = None,
    ec_meetings: dict | None = None,
    voting_summary: dict | None = None,
    org_mep_index: dict | None = None,
    org_extras: dict | None = None,
) -> dict[str, Any]:
    flows: Counter = Counter()
    evidence: Counter = Counter()
    org_links: Counter = Counter()
    countries: Counter = Counter()
    income_buckets = {"none": 0, "under_10k": 0, "10k_50k": 0, "over_50k": 0}
    with_conflicts = 0
    total_conflicts = 0
    with_meetings = 0
    with_paid_roles = 0

    for m in profiles:
        totals = m.get("totals") or {}
        inc = totals.get("declared_outside_income_eur_max") or 0
        if inc <= 0:
            income_buckets["none"] += 1
        elif inc < 10_000:
            income_buckets["under_10k"] += 1
        elif inc < 50_000:
            income_buckets["10k_50k"] += 1
        else:
            income_buckets["over_50k"] += 1

        if totals.get("declared_lobby_meetings_count"):
            with_meetings += 1

        links = m.get("lobby_links") or []
        if any(l.get("flow") in ("receives", "member_paid", "advisory_paid") for l in links):
            with_paid_roles += 1

        conflicts = (m.get("declarations") or {}).get("conflicts_of_interest") or []
        if conflicts:
            with_conflicts += 1
            total_conflicts += len(conflicts)

        for link in links:
            flows[link.get("flow") or "other"] += 1
            evidence[link.get("evidence_level") or "unknown"] += 1
            org = (link.get("organization") or "").strip()
            if org:
                org_links[org] += 1

    for o in organizations:
        c = o.get("country")
        if c:
            countries[c] += 1

    top_orgs = [{"name": n, "link_count": c} for n, c in org_links.most_common(30)]

    return {
        "coverage": {
            "mep_total": stats.get("mep_profiles_total") or len(profiles),
            "mep_wmm": stats.get("mep_profiles_wmm") or 0,
            "mep_published": stats.get("curated_meps") or 0,
            "mep_scaffold": stats.get("mep_profiles_scaffold") or 0,
            "lobby_orgs": stats.get("lobby_organizations") or len(organizations),
            "lobby_tagged": stats.get("lobby_tagged") or 0,
            "accredited_total": stats.get("accredited_total") or 0,
            "with_conflicts": with_conflicts,
            "total_conflict_rows": total_conflicts,
            "with_meetings": with_meetings,
            "with_paid_roles": with_paid_roles,
        },
        "flow_totals": {k: flows[k] for k in sorted(flows, key=lambda x: -flows[x])},
        "flow_labels": FLOW_LABELS,
        "evidence_totals": dict(evidence),
        "evidence_labels": EVIDENCE_LABELS,
        "income_buckets": income_buckets,
        "tag_counts": stats.get("tag_counts") or {},
        "top_linked_orgs": top_orgs,
        "lobby_countries": dict(countries.most_common(15)),
        "network": {
            "edge_count": (network_meta or {}).get("edge_count", 0),
            "flow_counts": (network_meta or {}).get("flow_counts") or {},
        },
        "ec_meetings_total": (ec_meetings or {}).get("total_meetings"),
        "lobby_footprint": build_lobby_footprint(
            organizations=organizations,
            org_mep_index=org_mep_index,
            org_extras=org_extras,
            tag_counts=stats.get("tag_counts") or {},
        ),
        "voting": {
            "source": (voting_summary or {}).get("attribution"),
            "license": (voting_summary or {}).get("license"),
            "vote_count": (voting_summary or {}).get("vote_count"),
            "mep_count": (voting_summary or {}).get("mep_count"),
            "since": (voting_summary or {}).get("since"),
            "ranking_min_votes": (voting_summary or {}).get("ranking_min_votes"),
            "lowest_loyalty": (voting_summary or {}).get("lowest_loyalty") or [],
        }
        if voting_summary
        else None,
    }


def build_org_mep_index(profiles: list[dict], organizations: list[dict]) -> dict[str, Any]:
    reg_index = _register_index(organizations)
    entries: dict[str, dict[str, Any]] = {}

    for mep in profiles:
        mid = str(mep.get("mep_identifier"))
        mname = mep.get("name") or ""
        grp = mep.get("political_group") or ""
        for link in mep.get("lobby_links") or []:
            org_name = (link.get("organization") or "").strip()
            if not org_name:
                continue
            hit = _match_register(org_name, reg_index)
            key = hit.get("register_id") if hit else f"name:{_norm_name(org_name)}"
            entry = entries.setdefault(
                key,
                {
                    "register_id": hit.get("register_id") if hit else None,
                    "name": (hit.get("name") if hit else org_name),
                    "tags": (hit.get("tags") if hit else []),
                    "register_url": hit.get("register_url") if hit else None,
                    "meps": [],
                },
            )
            entry["meps"].append(
                {
                    "id": mid,
                    "name": mname,
                    "group": grp,
                    "flow": link.get("flow"),
                    "plain_label": link.get("plain_label"),
                    "source_url": link.get("source_url"),
                }
            )

    out = []
    for key, entry in entries.items():
        seen: set[tuple[str, str]] = set()
        unique = []
        for row in entry["meps"]:
            sig = (row["id"], row.get("flow") or "")
            if sig in seen:
                continue
            seen.add(sig)
            unique.append(row)
        unique.sort(key=lambda r: (r.get("name") or ""))
        entry["meps"] = unique[:25]
        entry["mep_count"] = len(unique)
        entry["lookup_key"] = key
        out.append(entry)

    out.sort(key=lambda e: -e["mep_count"])
    by_id = {e["register_id"]: e for e in out if e.get("register_id")}
    by_name = {_norm_name(e["name"]): e for e in out}
    return {"entries": out, "by_register_id": by_id, "by_norm_name": by_name}


def build_conflicts_summary(profiles: list[dict]) -> dict[str, Any]:
    total_rows = 0
    pdfs_with_text = 0
    awareness_yes = 0
    by_mep: list[dict[str, Any]] = []
    by_month: Counter = Counter()
    by_role: Counter = Counter()
    by_procedure: dict[str, dict[str, Any]] = {}
    feed: list[dict[str, Any]] = []

    for mep in profiles:
        rows = (mep.get("declarations") or {}).get("conflicts_of_interest") or []
        if not rows:
            continue
        mep_pdf = sum(1 for r in rows if r.get("has_pdf_text"))
        mep_aware = sum(1 for r in rows if r.get("awareness_of_conflict"))
        total_rows += len(rows)
        pdfs_with_text += mep_pdf
        awareness_yes += mep_aware
        mep_id = str(mep.get("mep_identifier"))
        by_mep.append(
            {
                "id": mep_id,
                "name": mep.get("name"),
                "group": mep.get("political_group"),
                "country": mep.get("country"),
                "count": len(rows),
                "with_pdf": mep_pdf,
                "aware": mep_aware,
            }
        )
        for row in rows:
            role = row.get("role") or "other"
            by_role[role] += 1
            date = row.get("date") or ""
            if len(date) >= 7:
                by_month[date[:7]] += 1

            proc = row.get("procedure") or ""
            if not proc:
                for ref in row.get("refers_to") or []:
                    if isinstance(ref, str) and "proc/" in ref:
                        proc = ref.split("proc/")[-1].replace("-", "/").upper()
                        break
            if proc:
                bucket = by_procedure.setdefault(
                    proc,
                    {"procedure": proc, "count": 0, "aware": 0, "mep_ids": set(), "latest": ""},
                )
                bucket["count"] += 1
                if row.get("awareness_of_conflict"):
                    bucket["aware"] += 1
                bucket["mep_ids"].add(mep_id)
                if date > bucket["latest"]:
                    bucket["latest"] = date

            feed.append(
                {
                    "mep_id": mep_id,
                    "mep_name": mep.get("name"),
                    "group": mep.get("political_group"),
                    "doc_id": row.get("doc_id"),
                    "date": row.get("date"),
                    "title": row.get("title"),
                    "role": role,
                    "procedure": row.get("procedure") or proc or None,
                    "awareness_of_conflict": bool(row.get("awareness_of_conflict")),
                    "has_pdf_text": bool(row.get("has_pdf_text")),
                    "source_url": row.get("source_url"),
                }
            )

    by_mep.sort(key=lambda x: (-x["aware"], -x["count"]))
    feed.sort(key=lambda x: x.get("date") or "", reverse=True)

    top_procedures = []
    for proc, bucket in sorted(by_procedure.items(), key=lambda x: (-x[1]["aware"], -x[1]["count"]))[:30]:
        top_procedures.append(
            {
                "procedure": proc,
                "count": bucket["count"],
                "aware": bucket["aware"],
                "mep_count": len(bucket["mep_ids"]),
                "latest": bucket["latest"],
            }
        )

    return {
        "total_declarations": total_rows,
        "pdfs_with_text": pdfs_with_text,
        "pdfs_pending": max(total_rows - pdfs_with_text, 0),
        "awareness_declared": awareness_yes,
        "meps_with_declarations": len(by_mep),
        "meps_with_pdf": sum(1 for x in by_mep if x["with_pdf"] > 0),
        "meps_with_aware_conflict": sum(1 for x in by_mep if x["aware"] > 0),
        "ingest_pct": round(100 * pdfs_with_text / total_rows, 1) if total_rows else 0,
        "by_role": dict(by_role.most_common(14)),
        "by_month": dict(sorted(by_month.items())[-18:]),
        "top_procedures": top_procedures,
        "top_meps": by_mep[:25],
        "feed": feed[:80],
        "note": "Per-dossier conflict declarations from the European Parliament open data API.",
    }


def build_dossier_index(profiles: list[dict]) -> dict[str, Any]:
    """Compact index for client search across all dossier rows (unique vs Parltrack/WMM)."""
    rows: list[dict[str, Any]] = []
    for mep in profiles:
        mep_id = str(mep.get("mep_identifier"))
        mep_name = mep.get("name") or ""
        group = mep.get("political_group") or ""
        for row in (mep.get("declarations") or {}).get("conflicts_of_interest") or []:
            proc = row.get("procedure") or ""
            title = (row.get("title") or "")[:160]
            rows.append(
                {
                    "mep_id": mep_id,
                    "mep_name": mep_name,
                    "group": group,
                    "procedure": proc or None,
                    "role": row.get("role"),
                    "date": row.get("date"),
                    "aware": bool(row.get("awareness_of_conflict")),
                    "title": title,
                    "doc_id": row.get("doc_id"),
                }
            )
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "row_count": len(rows),
        "rows": rows,
    }


def _range(amount: dict | None) -> list | None:
    if not amount:
        return None
    return [amount.get("min"), amount.get("max")]


def build_org_finance(organizations: list[dict]) -> dict[str, Any]:
    """Register money fields per organisation for the site (all self-declared)."""
    from datetime import datetime, timezone

    by_id: dict[str, dict[str, Any]] = {}
    for org in organizations:
        rid = org.get("register_id")
        if not rid:
            continue
        fin = org.get("finance") or {}
        named = lambda rows: [[r["name"], *(_range(r.get("amount_eur")) or [None, None])] for r in rows or []]  # noqa: E731
        row = {
            "kind": fin.get("kind"),
            "period": [fin.get("period_start"), fin.get("period_end")] if fin.get("period_start") else None,
            "lobby_costs": _range(fin.get("lobby_costs_eur")),
            "total_budget": _range(fin.get("total_budget_eur")),
            "revenue": _range(fin.get("revenue_eur")),
            "eu_grants": named(fin.get("eu_grants")),
            "eu_grants_total": fin.get("eu_grants_total_eur"),
            "funding_sources": fin.get("funding_sources"),
            "contributions": named(fin.get("contributions")),
            "clients": named(fin.get("clients")),
            "intermediaries": named(fin.get("intermediaries")),
            "staff_persons": org.get("staff_persons"),
            "staff_fte": org.get("staff_fte"),
            "ep_accredited": org.get("accredited_persons"),
            "member_of": (org.get("member_of") or "")[:300],
            "has_members": (org.get("has_members") or "")[:300],
            "intergroups": (org.get("intergroups") or "")[:300],
            "registered": org.get("registration_date"),
            "updated": org.get("last_update"),
        }
        row = {k: v for k, v in row.items() if v not in (None, "", [])}
        if row:
            by_id[rid] = row
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "EU Transparency Register (self-declared by each organisation)",
        "org_count": len(by_id),
        "by_register_id": by_id,
    }


def build_org_extras(
    organizations: list[dict],
    parsed_dir: Path,
    *,
    max_meetings: int = 8,
    max_accredited: int = 12,
) -> dict[str, Any]:
    """Compact register extras: EC meetings, accredited staff, policy interests."""
    import json
    from datetime import datetime, timezone
    from pathlib import Path as PathType

    parsed_dir = PathType(parsed_dir)
    ec_path = parsed_dir / "ec_meetings" / "2429.json"
    ec_by: dict[str, list] = {}
    if ec_path.exists():
        ec_by = json.loads(ec_path.read_text(encoding="utf-8")).get("by_register_id") or {}

    accredited_by: dict[str, list[dict[str, str]]] = {}
    accred_path = parsed_dir / "lobby" / "accredited.json"
    if accred_path.exists():
        for person in json.loads(accred_path.read_text(encoding="utf-8")).get("persons") or []:
            rid = person.get("register_id")
            if not rid:
                continue
            bucket = accredited_by.setdefault(rid, [])
            if len(bucket) >= max_accredited:
                continue
            bucket.append(
                {
                    "name": f"{person.get('first_name', '')} {person.get('last_name', '')}".strip(),
                    "until": person.get("accreditation_end"),
                }
            )

    by_register_id: dict[str, dict[str, Any]] = {}
    for org in organizations:
        rid = org.get("register_id")
        if not rid:
            continue
        row: dict[str, Any] = {}
        interests = org.get("interests") or []
        if interests:
            row["interests"] = interests[:10]
        if rid in accredited_by:
            row["accredited"] = accredited_by[rid]
        meetings = ec_by.get(rid) or []
        if meetings:
            row["ec_meetings"] = [
                {
                    "date": m.get("date"),
                    "subject": (m.get("subject") or "")[:200],
                    "cabinet": (m.get("cabinet") or "")[:120],
                    "location": m.get("location"),
                    "representatives": [r.get("name") for r in (m.get("representatives") or [])[:3] if r.get("name")],
                }
                for m in meetings[:max_meetings]
            ]
            row["ec_meeting_count"] = len(meetings)
        if row:
            by_register_id[rid] = row

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "org_count": len(by_register_id),
        "by_register_id": by_register_id,
    }

