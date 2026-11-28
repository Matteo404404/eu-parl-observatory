"""Per-MEP summary of structured private-interest declarations (DPI) and event attendance.

All figures are the member's own declarations. The annual figure only adds amounts
stated in EUR as monthly (x12) or yearly; other amounts are listed but not summed.
"""

from __future__ import annotations

import re
from typing import Any

OUTSIDE = ("paid_outside_activities", "memberships_and_other_activities")
SECTION_KEYS = (
    "previous_occupations",
    "paid_outside_activities",
    "memberships_and_other_activities",
    "holdings",
    "third_party_support",
    "other_interests",
    "additional_information",
)


def _key(text: str) -> str:
    return re.sub(r"[^\w]+", " ", (text or "").casefold()).strip()


def annual_eur(item: dict[str, Any]) -> float | None:
    if item.get("amount") is None or item.get("currency") != "EUR":
        return None
    return {"monthly": 12, "yearly": 1}.get(item.get("period") or "", 0) * item["amount"] or None


def summarise(structured: dict[str, Any] | None, orgs_by_id: dict[str, dict] | None = None) -> dict[str, Any] | None:
    if not structured:
        return None
    dpi = structured.get("dpi") or {}
    seen: dict[str, dict[str, Any]] = {}
    for key in OUTSIDE:
        for item in dpi.get(key) or []:
            seen.setdefault(_key(item.get("text") or item.get("source_line")), item)
    outside = list(seen.values())
    yearly = [annual_eur(i) for i in outside]
    attendance = []
    for row in structured.get("attendance") or []:
        ids = row.get("third_party_register_ids") or []
        attendance.append(
            {
                **{k: row.get(k) for k in ("pdf_url", "attended_from", "attended_to", "declared_on", "attendance_source_line")},
                "third_parties": [
                    {
                        "register_id": i["register_id"],
                        "name": ((orgs_by_id or {}).get(i["register_id"]) or {}).get("name"),
                        "source_line": i.get("source_line"),
                    }
                    for i in ids
                ],
            }
        )
    return {
        "dpi_url": dpi.get("pdf_url"),
        "declared_on": dpi.get("declared_on"),
        "is_latest_filed": dpi.get("is_latest_filed"),
        "dpi_count": structured.get("dpi_count"),
        "sections": {k: dpi.get(k) or [] for k in SECTION_KEYS} if dpi else {},
        "outside_roles": len(outside),
        "paid_outside_roles": sum(1 for i in outside if i.get("amount") is not None),
        "annual_outside_income_eur": round(sum(v for v in yearly if v)) if any(yearly) else 0,
        "amounts_not_summed": sum(1 for i, v in zip(outside, yearly) if i.get("amount") is not None and not v),
        "holdings": len(dpi.get("holdings") or []),
        "third_party_support": len(dpi.get("third_party_support") or []),
        "attendance": attendance,
        "paid_events": len(attendance),
    }
