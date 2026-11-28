"""Export WMM profiles to eu-parl-observatory MEP YAML schema."""

from __future__ import annotations

import re
from datetime import date
from pathlib import Path
from typing import Any

import yaml

from transparent_scrape.sources.ep_api import _mep_web_urls
from transparent_scrape.sources.wmm import WMM_BASE, WmmProfile, load_wmm_profile


def _map_political_group(label: str) -> str:
    mapping = {
        "European People's Party (EPP)": "PPE",
        "Progressive Alliance of Socialists and Democrats (S&D)": "S&D",
        "Greens/European Free Alliance (Greens/EFA)": "Greens/EFA",
        "Renew Europe Group": "Renew",
        "European Conservatives and Reformists Group": "ECR",
        "The Left group in the European Parliament": "The Left",
        "Non-attached Members (Non-attached)": "NI",
        "Patriots for Europe Group": "PfE",
        "Europe of Sovereign Nations Group": "ESN",
    }
    for k, v in mapping.items():
        if k in label or label in k:
            return v
    if "EPP" in label:
        return "PPE"
    if "S&D" in label:
        return "S&D"
    if "Greens" in label:
        return "Greens/EFA"
    return label[:20]


def build_mep_yaml_dict(profile: WmmProfile, ep_meta: dict[str, Any] | None = None) -> dict[str, Any]:
    ep = ep_meta or {}
    name = ep.get("label") or profile.name or f"MEP {profile.mep_id}"
    country = ep.get("country") or profile.country or "DE"
    if country == "Germany":
        country = "DE"
    group = ep.get("political_group") or _map_political_group(profile.political_group or "")
    party = ep.get("national_party") or ""
    initials = "".join(w[0] for w in name.replace(",", "").split() if w)[:2].upper()

    money_lines: list[str] = []
    if profile.income_min == profile.income_max == 0:
        money_lines.append("Declared outside income €0/yr (EP declaration via WMM)")
    elif profile.income_min is not None:
        money_lines.append(
            f"Declared outside income €{profile.income_min}–{profile.income_max}/yr (EP declaration via WMM)"
        )

    paid = [a for a in profile.activities if a.income_eur and a.income_eur > 0]
    if paid:
        top = paid[0]
        money_lines.append(f"Receives €{top.income_eur}/yr from {top.organization} (top paid role)")
    if profile.meetings:
        money_lines.append(
            f"{len(profile.meetings)} disclosed lobby meetings (last 6 months) — meetings only, not payments"
        )
    elif profile.has_no_meetings:
        money_lines.append("No disclosed lobby meetings in last 6 months (WMM)")

    outside_activities = []
    lobby_links: list[dict] = []
    gifts = []

    for act in profile.activities:
        inc = act.income_eur or 0
        outside_activities.append({"role": act.role, "income_eur": inc, "flow": act.flow})
        if act.activity_type.lower() in ("gift", "gift/hospitality"):
            gifts.append({"role": act.role, "income_label": act.income_label})
        if inc > 0 or act.flow == "member_unpaid":
            lobby_links.append(
                {
                    "organization": act.organization,
                    "flow": act.flow,
                    "link_type": "network",
                    "amount": inc if inc > 0 else None,
                    "currency": "EUR" if inc > 0 else None,
                    "income_band_eur": str(inc) if inc > 0 else "unpaid",
                    "date": None,
                    "plain_label": f"{act.role} — {act.income_label}",
                    "evidence_level": "aggregated",
                    "source_url": f"{WMM_BASE}/{profile.mep_id}",
                    "source_title": "Where's My MEP — financial declarations",
                }
            )

    for mt in profile.meetings:
        lobby_links.append(
            {
                "organization": mt.organization,
                "flow": "meets",
                "link_type": "meeting",
                "amount": None,
                "currency": None,
                "income_band_eur": None,
                "date": mt.iso_date,
                "plain_label": mt.subject[:200] if mt.subject else "Disclosed register meeting",
                "evidence_level": "aggregated",
                "source_url": f"{WMM_BASE}/{profile.mep_id}",
                "source_title": "Where's My MEP — lobby meetings",
            }
        )

    meeting_count = len(profile.meetings)
    has_paid = any(a.income_eur and a.income_eur > 0 for a in profile.activities)
    if has_paid or meeting_count:
        status = "published"
    elif profile.income_min == 0 and meeting_count == 0:
        status = "clean"
    else:
        status = "draft"

    slug = re.sub(r"[^a-z0-9]+", "-", name.lower().split()[-1])[:30]
    today = date.today().isoformat()
    return {
        "id": f"mep-{slug}-{profile.mep_id}",
        "mep_identifier": profile.mep_id,
        "name": name,
        "country": country[:2].upper() if len(country) > 2 else country,
        "political_group": group,
        "national_party": party,
        "initials": initials,
        "role": f"MEP — {group}",
        "profile_url": ep.get("profile_url") or f"https://www.europarl.europa.eu/meps/en/{profile.mep_id}",
        "money_at_a_glance": money_lines or ["WMM profile parsed — review money_at_a_glance"],
        "declarations": {
            "financial_interests": [],
            "gifts_hospitality": gifts,
            "outside_activities": outside_activities,
        },
        "lobby_links": lobby_links,
        "totals": {
            "declared_lobby_meetings_count": meeting_count,
            "estimated_lobby_spend_received": None,
            "declared_outside_income_eur_min": profile.income_min,
            "declared_outside_income_eur_max": profile.income_max,
        },
        "summary": (
            f"Auto-generated from Where's My MEP + EP metadata. "
            f"{len(paid)} paid activity(s), {meeting_count} disclosed meeting(s)."
        ),
        "sources": [
            {"title": "Where's My MEP", "url": f"{WMM_BASE}/{profile.mep_id}", "publisher": "Where's My MEP"},
            {
                "title": "EP declarations",
                "url": _mep_web_urls(
                    profile.mep_id,
                    ep.get("family_name") or "",
                    ep.get("given_name") or "",
                    ep.get("label") or name,
                )[1],
                "publisher": "European Parliament",
            },
        ],
        "status": status,
        "last_reviewed": today,
        "wmm_auto": True,
    }


def write_mep_yaml(
    mep_id: str,
    out_dir: Path,
    ep_meta: dict | None = None,
    *,
    force: bool = False,
    profile: WmmProfile | None = None,
) -> Path:
    out = out_dir / f"{mep_id}.yaml"
    if out.exists() and not force:
        existing = yaml.safe_load(out.read_text(encoding="utf-8")) or {}
        if existing.get("status") in ("published", "clean") and not existing.get("wmm_auto"):
            raise FileExistsError(f"{out} exists (curated) — use --force to overwrite")

    if profile is None:
        profile = load_wmm_profile(mep_id)
    doc = build_mep_yaml_dict(profile, ep_meta)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8") as f:
        yaml.dump(doc, f, allow_unicode=True, sort_keys=False, default_flow_style=False, width=100)
    return out
