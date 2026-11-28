from __future__ import annotations

import json
import shutil
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from euparl.accredited_xml import aggregate_by_org, load_accredited
from urllib.parse import quote

from euparl.config import DATA_PARSED, DATA_PROCESSED, DATA_RAW, ROOT, SITE, SITE_DATA, SITE_URL
from euparl.catalog import write_catalog, write_csvs
from euparl.changes import snapshot, write_changes
from euparl.content_loader import load_curated
from euparl.extras import build_stage2
from euparl.ep_api import fetch_enriched_meps, fetch_meps_term
from euparl.lobby_xml import load_organizations
from euparl.insights import (
    GROUP_COLORS,
    TAG_LABELS,
    _match_register,
    _register_index,
    build_analytics,
    build_funding_sections,
    build_group_summaries,
    build_key_concepts,
    build_conflicts_summary,
    build_dossier_index,
    build_org_extras,
    build_org_finance,
    build_org_mep_index,
    build_register_tag_matrix,
    mep_detail_export,
    mep_index_row,
    split_sources,
)
from euparl.enrichment import (
    external_links_for_mep,
    load_epdb_status,
    load_parltrack_meps,
    load_parltrack_status,
    link_meetings,
    load_ep_meetings,
    load_voting_summary,
    register_name_index,
    parltrack_for_mep,
    voting_for_mep,
)
from euparl.triangulate import (
    build_appf_site_payload,
    build_ec_meetings_summary,
    triangulate_all,
)

def _write_json(path: Path, obj: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        # compact: GitHub Pages serves these files to readers' browsers
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def write_org_finance_shards(payload: dict) -> None:
    """One small file per last two digits of the register id, so an org page loads ~1% of it."""
    out_dir = SITE_DATA / "org_finance"
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)
    shards: dict[str, dict] = {}
    for rid, row in (payload.get("by_register_id") or {}).items():
        shards.setdefault(rid[-2:], {})[rid] = row
    for key, rows in shards.items():
        with (out_dir / f"{key}.json").open("w", encoding="utf-8") as f:
            json.dump({"source": payload.get("source"), "by_register_id": rows}, f, ensure_ascii=False, separators=(",", ":"))


def write_org_shards(browse: list[dict], extras: dict[str, dict], org_mep_index: dict) -> None:
    """Organisation page data, one file per last two digits of the register id."""
    out_dir = SITE_DATA / "org"
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)
    linked = org_mep_index.get("by_register_id") or {}
    shards: dict[str, dict] = {}
    for row in browse:
        rid = row["register_id"]
        extra = extras.get(rid) or {}
        shards.setdefault(rid[-2:], {})[rid] = {
            **row,
            "interests": extra.get("interests") or row.get("interests") or [],
            "accredited": extra.get("accredited") or [],
            "ec_meetings": extra.get("ec_meetings") or [],
            "meps": (linked.get(rid) or {}).get("meps") or [],
        }
    for key, rows in shards.items():
        _write_json(out_dir / f"{key}.json", {"by_register_id": rows})


PAGES = (
    "", "meps.html", "orgs.html", "files.html", "declarations.html", "interests.html", "trackers.html",
    "meetings.html", "money.html", "votes.html", "groups.html", "network.html", "data.html",
    "methodology.html", "changes.html",
)


def write_site_seo(conflicts_summary: dict) -> None:
    """sitemap + robots for GitHub Pages: every page plus the most declared legislative files."""
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    urls = [
        f"  <url><loc>{SITE_URL}/{page}</loc><lastmod>{today}</lastmod>"
        f"<changefreq>weekly</changefreq><priority>{'1.0' if not page else '0.8'}</priority></url>"
        for page in PAGES
    ]
    for row in (conflicts_summary.get("top_procedures") or [])[:80]:
        proc = (row.get("procedure") or "").strip()
        if not proc:
            continue
        loc = f"{SITE_URL}/files.html?f={quote(proc, safe='')}"
        urls.append(
            f"  <url><loc>{loc}</loc><lastmod>{today}</lastmod>"
            "<changefreq>monthly</changefreq><priority>0.6</priority></url>"
        )
    sitemap = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls)
        + "\n</urlset>\n"
    )
    (SITE / "sitemap.xml").write_text(sitemap, encoding="utf-8")
    (SITE / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\nSitemap: {SITE_URL}/sitemap.xml\n",
        encoding="utf-8",
    )


def process_lobbies(org_xml: Path, accred_xml: Path | None = None) -> dict:
    parsed_path = DATA_PARSED / "lobby" / "organizations.json"
    if parsed_path.exists():
        payload = json.loads(parsed_path.read_text(encoding="utf-8"))
        orgs = payload.get("organizations") or []
        tag_counts = Counter()
        for org in orgs:
            for t in org.get("tags") or []:
                tag_counts[t] += 1
        return {
            "generated_at": payload.get("fetched_at") or datetime.now(timezone.utc).isoformat(),
            "total": len(orgs),
            "tag_counts": payload.get("tag_counts") or dict(tag_counts),
            "organizations": orgs,
            "top_by_tag": {
                tag: [o["register_id"] for o in orgs if tag in (o.get("tags") or [])][:50]
                for tag in tag_counts
            },
        }

    orgs = load_organizations(org_xml)
    accred_counts = {}
    if accred_xml and accred_xml.exists():
        accred_counts = aggregate_by_org(load_accredited(accred_xml))
        for org in orgs:
            org["accredited_persons"] = accred_counts.get(org["register_id"], 0)

    tag_counts = Counter()
    for org in orgs:
        for t in org.get("tags") or []:
            tag_counts[t] += 1

    featured = [o for o in orgs if o.get("tags")]
    featured.sort(key=lambda x: (x.get("budget_max_eur") or 0), reverse=True)

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total": len(orgs),
        "tag_counts": dict(tag_counts),
        "organizations": orgs,
        "top_by_tag": {
            tag: [o["register_id"] for o in orgs if tag in (o.get("tags") or [])][:50]
            for tag in tag_counts
        },
    }


# ponytail: graph shows paid roles + register meetings only; unpaid board noise stays in MEP profiles
_GRAPH_FLOWS = frozenset({"receives", "meets", "advisory_paid", "member_paid"})


def _network_org_node(link: dict, reg_index: dict[str, dict]) -> tuple[str, str] | None:
    org = (link.get("organization") or "").strip()
    if not org:
        return None
    flow = link.get("flow") or ""
    if flow not in _GRAPH_FLOWS:
        return None
    reg = _match_register(org, reg_index)
    if reg:
        rid = reg.get("register_id") or org
        return f"org-reg-{rid}", reg.get("name") or org
    if flow == "meets" and len(org) >= 6:
        return f"org-{org.lower()[:56].replace(' ', '-')}", org
    if flow in ("receives", "advisory_paid", "member_paid") and len(org) >= 10:
        return f"org-{org.lower()[:56].replace(' ', '-')}", org
    return None


def build_mep_network(profiles: list[dict], organizations: list[dict] | None = None) -> dict:
    """MEP ↔ organisation edges — paid income and disclosed lobby meetings only."""
    reg_index = _register_index(organizations or [])
    published = [
        m
        for m in profiles
        if m.get("status") in ("published", "clean") and (m.get("lobby_links") or m.get("money_at_a_glance"))
    ]
    nodes: dict[str, dict] = {}
    edges: list[dict] = []
    group_org_counts: dict[str, dict[str, int]] = {}
    flow_counts: dict[str, int] = {}

    for mep in published:
        mid = f"mep-{mep.get('mep_identifier')}"
        nodes[mid] = {
            "id": mid,
            "type": "mep",
            "label": mep.get("name", ""),
            "group": mep.get("political_group"),
            "country": mep.get("country"),
        }
        grp = mep.get("political_group") or "?"
        group_org_counts.setdefault(grp, {})

        for link in mep.get("lobby_links") or []:
            node = _network_org_node(link, reg_index)
            if not node:
                continue
            oid, org_label = node
            if oid not in nodes:
                nodes[oid] = {"id": oid, "type": "org", "label": org_label[:80]}
            flow = link.get("flow") or link.get("link_type") or "link"
            flow_counts[flow] = flow_counts.get(flow, 0) + 1
            edges.append(
                {
                    "id": f"{mid}-{oid}-{len(edges)}",
                    "source": mid,
                    "target": oid,
                    "flow": flow,
                    "link_type": link.get("link_type"),
                    "plain_label": link.get("plain_label"),
                }
            )
            if flow not in ("member_unpaid",):
                group_org_counts[grp][org_label] = group_org_counts[grp].get(org_label, 0) + 1

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mep_count": len(published),
        "edge_count": len(edges),
        "flow_counts": flow_counts,
        "group_org_counts": group_org_counts,
        "nodes": list(nodes.values()),
        "edges": edges,
    }


def build_stats(lobby_payload: dict, meps: list[dict], curated: dict, triangulated: list[dict]) -> dict:
    orgs = lobby_payload.get("organizations") or []
    tagged = sum(1 for o in orgs if o.get("tags"))
    published = sum(1 for m in triangulated if m.get("status") in ("published", "clean"))
    with_wmm = sum(1 for m in triangulated if (m.get("data_layers") or {}).get("wmm"))
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "lobby_organizations": len(orgs),
        "lobby_tagged": tagged,
        "mep_count": len(meps),
        "curated_meps": published,
        "mep_profiles_total": len(triangulated),
        "mep_profiles_wmm": with_wmm,
        "mep_profiles_scaffold": sum(1 for m in triangulated if m.get("status") == "scaffold"),
        "curated_orgs": len(curated.get("organizations") or []),
        "tag_counts": lobby_payload.get("tag_counts") or {},
        "accredited_total": sum(o.get("accredited_persons", 0) for o in orgs),
    }


def build_site(*, enrich_meps: bool = False, mep_limit: int | None = None) -> None:
    org_xml = DATA_RAW / "lobby_organisations.xml"
    accred_xml = DATA_RAW / "lobby_accredited.xml"
    if not org_xml.exists():
        raise FileNotFoundError(f"missing {org_xml}, run fetch first")

    previous = snapshot(SITE_DATA)  # before anything is overwritten, for the "what changed" page

    print("parsing lobby register...")
    lobby_payload = process_lobbies(org_xml, accred_xml)
    _write_json(DATA_PROCESSED / "organizations.json", lobby_payload)

    print("loading MEPs...")
    triangulated = triangulate_all(DATA_PARSED, ROOT / "content")
    print(f"triangulated {len(triangulated)} MEP profiles")

    meps = []
    for m in triangulated:
        meps.append(
            {
                "identifier": m.get("mep_identifier"),
                "label": m.get("name"),
                "political_group": m.get("political_group"),
                "country": m.get("country"),
                "national_party": m.get("national_party"),
                "profile_url": m.get("profile_url"),
                "status": m.get("status"),
                "appf_abbreviation": (m.get("europarty_funding") or {}).get("abbreviation")
                if isinstance(m.get("europarty_funding"), dict)
                else None,
            }
        )
    _write_json(
        DATA_PROCESSED / "meps.json",
        {"generated_at": datetime.now(timezone.utc).isoformat(), "meps": meps},
    )

    curated = load_curated()
    published = [m for m in triangulated if m.get("status") in ("published", "clean")]

    if curated.get("groups"):
        groups_doc = curated["groups"][0] if curated["groups"] else {}
        auto_counts: dict[str, int] = {}
        for m in triangulated:
            if m.get("status") not in ("published", "clean"):
                continue
            code = m.get("political_group") or "?"
            auto_counts[code] = auto_counts.get(code, 0) + 1
        for g in groups_doc.get("groups") or []:
            code = g.get("code")
            g["auto_documented_count"] = auto_counts.get(code, 0)
            g["documented_count"] = max(g.get("documented_count") or 0, auto_counts.get(code, 0))
        groups_doc["auto_note"] = (
            "auto_documented_count = MEPs with WMM/financial/conflict data triangulated from official sources"
        )

    appf_payload = build_appf_site_payload(DATA_PARSED) if (DATA_PARSED / "appf").exists() else None
    ec_payload = (
        build_ec_meetings_summary(DATA_PARSED)
        if (DATA_PARSED / "ec_meetings" / "2429.json").exists()
        else None
    )
    voting_summary = load_voting_summary(DATA_PARSED)
    parltrack_meps = load_parltrack_meps(DATA_PARSED)
    parltrack_status = load_parltrack_status(DATA_PARSED)
    epdb_status = load_epdb_status(DATA_PARSED)

    ep_meetings = load_ep_meetings(DATA_PARSED)
    if ep_meetings:
        orgs = lobby_payload.get("organizations") or []
        orgs_by_id = {o["register_id"]: o for o in orgs if o.get("register_id")}
        names = register_name_index(orgs)
        for m in triangulated:
            payload = ep_meetings.get(str(m.get("mep_identifier")))
            if payload:
                m["ep_meetings"] = link_meetings(payload, orgs_by_id, names)
                m.setdefault("totals", {})["declared_lobby_meetings_count"] = m["ep_meetings"]["count"]

    mep_network = build_mep_network(triangulated, lobby_payload.get("organizations") or [])
    group_summaries = build_group_summaries(triangulated)
    tag_matrix = build_register_tag_matrix(triangulated, lobby_payload.get("organizations") or [])

    stats = build_stats(lobby_payload, meps, curated, triangulated)
    stats["tag_labels"] = TAG_LABELS
    stats["group_colors"] = GROUP_COLORS
    if voting_summary:
        stats["vote_count"] = voting_summary.get("vote_count")
        stats["voting_mep_count"] = voting_summary.get("mep_count")

    network_meta = {
        "edge_count": mep_network["edge_count"],
        "flow_counts": mep_network["flow_counts"],
    }
    org_mep_index = build_org_mep_index(triangulated, lobby_payload.get("organizations") or [])
    org_extras = build_org_extras(lobby_payload.get("organizations") or [], DATA_PARSED)
    extras_lookup = org_extras.get("by_register_id") or {}

    analytics = build_analytics(
        profiles=triangulated,
        organizations=lobby_payload.get("organizations") or [],
        stats=stats,
        network_meta=network_meta,
        ec_meetings=ec_payload,
        voting_summary=voting_summary,
        org_mep_index=org_mep_index,
        org_extras=org_extras,
    )
    conflicts_summary = build_conflicts_summary(triangulated)
    dossier_index = build_dossier_index(triangulated)
    stats["conflict_declarations"] = conflicts_summary.get("total_declarations") or 0
    stats["conflict_aware"] = conflicts_summary.get("awareness_declared") or 0
    stats["mep_meetings_collected"] = sum(1 for m in triangulated if m.get("ep_meetings"))
    analytics.setdefault("coverage", {})["mep_meetings_collected"] = stats["mep_meetings_collected"]

    glossary_payload = build_key_concepts(
        stats=stats,
        organizations=lobby_payload.get("organizations") or [],
        profiles=triangulated,
        curated_glossary=curated.get("glossary") or [],
        appf=appf_payload,
        ec_meetings=ec_payload,
    )
    funding_payload = build_funding_sections(
        curated_funding=curated.get("funding") or [],
        appf=appf_payload,
        organizations=lobby_payload.get("organizations") or [],
        ec_meetings=ec_payload,
    )
    sources_inst, sources_press = split_sources(curated.get("sources") or [])

    curated_site = {
        "organizations": curated.get("organizations") or [],
        "ecosystem": curated.get("ecosystem") or [],
        "meps_scaffold_count": sum(1 for m in triangulated if m.get("status") == "scaffold"),
        "concepts": glossary_payload["concepts"],
        "topic_briefings": glossary_payload["topic_briefings"],
        "funding_official": funding_payload["official"],
        "funding_press": funding_payload["press"],
        "groups": curated.get("groups") or [],
        "sources_institutional": sources_inst,
        "sources_press": sources_press,
        "group_summaries": group_summaries,
        "register_tag_matrix": tag_matrix,
    }

    SITE_DATA.mkdir(parents=True, exist_ok=True)
    mep_dir = SITE_DATA / "mep"
    mep_dir.mkdir(parents=True, exist_ok=True)
    for old in mep_dir.glob("*.json"):
        old.unlink()

    stage2 = build_stage2(triangulated, lobby_payload.get("organizations") or [], DATA_PARSED, DATA_RAW, SITE_DATA, ROOT / "content")
    stats.update(stage2["stats"])
    _write_json(SITE_DATA / "meps.json", {"meps": meps})
    mep_index_rows = [
                {
                    **mep_index_row(
                        m,
                        voting=voting_for_mep(str(m.get("mep_identifier")), voting_summary),
                    ),
                    **(stage2["index"].get(str(m.get("mep_identifier"))) or {}),
                }
                for m in triangulated
    ]
    _write_json(SITE_DATA / "mep_index.json", {"meps": mep_index_rows})
    for m in triangulated:
        mid = str(m.get("mep_identifier"))
        pt_row = parltrack_for_mep(mid, parltrack_meps)
        _write_json(
            mep_dir / f"{mid}.json",
            {
                **mep_detail_export(
                    m,
                    voting=voting_for_mep(mid, voting_summary),
                    external_links=external_links_for_mep(mid, pt_row),
                ),
                **stage2["detail"].get(mid, {}),
            },
        )
    _write_json(
        DATA_PROCESSED / "mep_profiles_full.json",
        {"generated_at": stats["generated_at"], "profiles": triangulated},
    )
    _write_json(SITE_DATA / "curated.json", curated_site)
    _write_json(
        SITE_DATA / "mep_network_meta.json",
        {
            "generated_at": mep_network["generated_at"],
            "mep_count": mep_network["mep_count"],
            "edge_count": mep_network["edge_count"],
            "flow_counts": mep_network["flow_counts"],
            "group_org_counts": mep_network["group_org_counts"],
        },
    )
    _write_json(SITE_DATA / "mep_network.json", mep_network)
    _write_json(SITE_DATA / "stats.json", stats)
    _write_json(SITE_DATA / "analytics.json", analytics)
    _write_json(SITE_DATA / "org_mep_index.json", org_mep_index)
    _write_json(SITE_DATA / "conflicts_summary.json", conflicts_summary)
    _write_json(SITE_DATA / "dossier_index.json", dossier_index)
    write_site_seo(conflicts_summary)
    if appf_payload:
        _write_json(SITE_DATA / "appf_funding.json", appf_payload)
    if ec_payload:
        _write_json(SITE_DATA / "ec_meetings_summary.json", ec_payload)
    (SITE_DATA / "org_extras.json").unlink(missing_ok=True)  # replaced by the org/ shards
    write_org_finance_shards(build_org_finance(lobby_payload.get("organizations") or []))
    if voting_summary:
        _write_json(
            SITE_DATA / "voting_summary.json",
            {
                k: voting_summary.get(k)
                for k in (
                    "source",
                    "license",
                    "license_url",
                    "attribution",
                    "fetched_at",
                    "vote_count",
                    "mep_count",
                    "term",
                    "since",
                    "ranking_min_votes",
                    "lowest_loyalty",
                )
            },
        )
    _write_json(
        SITE_DATA / "external_sources.json",
        {
            "generated_at": stats["generated_at"],
            "howtheyvote": (
                {
                    "attribution": voting_summary.get("attribution"),
                    "license": voting_summary.get("license"),
                    "license_url": voting_summary.get("license_url"),
                    "url": "https://howtheyvote.eu/",
                    "vote_count": voting_summary.get("vote_count"),
                }
                if voting_summary
                else None
            ),
            "parltrack": (
                {
                    "attribution": parltrack_meps.get("attribution"),
                    "license": parltrack_meps.get("license"),
                    "license_url": parltrack_meps.get("license_url"),
                    "url": "https://parltrack.eu/",
                    "mep_count": parltrack_meps.get("mep_count"),
                    "dumps_checked_at": (parltrack_status or {}).get("checked_at"),
                }
                if parltrack_meps
                else None
            ),
            "epdb": (
                {
                    "url": "https://www.epdb.eu/",
                    "api_base": epdb_status.get("api_base"),
                    "reachable": epdb_status.get("reachable"),
                    "checked_at": epdb_status.get("checked_at"),
                    "note": epdb_status.get("note"),
                }
                if epdb_status
                else None
            ),
        },
    )

    # full list in processed/; site gets compact files for GitHub Pages
    browse = [
        {
            "register_id": o["register_id"],
            "name": o["name"],
            "acronym": o.get("acronym"),
            "country": o.get("country"),
            "category": o.get("category"),
            "tags": o.get("tags") or [],
            "budget_max_eur": o.get("budget_max_eur"),
            "accredited_persons": o.get("accredited_persons", 0),
            "register_url": o.get("register_url"),
            "goals_excerpt": (o.get("goals") or "")[:280],
            "interests": (o.get("interests") or [])[:6],
            "ec_meeting_count": (extras_lookup.get(o["register_id"]) or {}).get("ec_meeting_count") or 0,
        }
        for o in lobby_payload["organizations"]
    ]
    write_org_shards(browse, extras_lookup, org_mep_index)
    links_by_org = org_mep_index.get("by_register_id") or {}
    # the list page needs only what it filters and sorts on; the rest is in org/
    _write_json(
        SITE_DATA / "organizations_browse.json",
        [
            {
                **{k: o[k] for k in ("register_id", "name", "acronym", "country", "category", "tags",
                                     "budget_max_eur", "accredited_persons", "ec_meeting_count")},
                "mep_links": (links_by_org.get(o["register_id"]) or {}).get("mep_count") or 0,
            }
            for o in browse
        ],
    )

    tagged_detail = [o for o in lobby_payload["organizations"] if o.get("tags")]
    _write_json(
        DATA_PROCESSED / "organizations_tagged.json",
        {
            "generated_at": lobby_payload["generated_at"],
            "total": len(tagged_detail),
            "organizations": tagged_detail,
        },
    )
    # compact graph payload for static site (budget desc, cap 150)
    graph_orgs = sorted(
        tagged_detail,
        key=lambda x: (x.get("budget_max_eur") or 0, x.get("accredited_persons") or 0),
        reverse=True,
    )[:150]
    _write_json(
        SITE_DATA / "organizations_graph.json",
        {
            "generated_at": lobby_payload["generated_at"],
            "organizations": [
                {
                    "register_id": o["register_id"],
                    "name": o["name"],
                    "acronym": o.get("acronym"),
                    "tags": o.get("tags") or [],
                }
                for o in graph_orgs
            ],
        },
    )
    write_csvs(
        SITE_DATA,
        organizations=lobby_payload["organizations"],
        finance=stage2["finance"],
        profiles=triangulated,
        mep_index=mep_index_rows,
        interests=stage2["interests"],
        files=stage2["files_index"],
        ec_meetings=stage2["ec_meetings"],
    )
    write_changes(SITE_DATA, previous, snapshot(SITE_DATA))
    write_catalog(SITE_DATA)
    print(f"site data written to {SITE_DATA}")


def fetch_raw() -> None:
    from transparent_scrape.core.pipeline import RunOptions, run_sources

    data_root = ROOT / "data"
    print("running transparent-scrape (ep, lobby, appf, ec_meetings)...")
    results = run_sources(
        data_root,
        ["ep", "lobby", "appf", "ec_meetings"],
        options=RunOptions(
            wmm_batch=False,
            extract_pdf=False,
            skip_existing=False,
        ),
    )
    for r in results:
        for p in r.paths:
            print(f"  {r.source}: {p.name}")
