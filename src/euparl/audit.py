"""Pipeline coverage audit — disk use and ingest gaps."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from euparl.config import DATA_PARSED, DATA_RAW

# Match transparent-scrape: text shorter than this is treated as not ingested.
MIN_CONFLICT_PDF_TEXT = 100


def _pdf_text_ok(text: str | None) -> bool:
    return len((text or "").strip()) > MIN_CONFLICT_PDF_TEXT


def audit_conflicts(
    parsed_dir: Path | None = None,
    raw_dir: Path | None = None,
) -> dict[str, Any]:
    """Summarize conflict declaration metadata vs PDF text ingest."""
    parsed_dir = parsed_dir or DATA_PARSED
    raw_dir = raw_dir or (DATA_RAW / "declarations")
    conflicts_dir = parsed_dir / "declarations" / "conflicts"

    mep_files = sorted(p for p in conflicts_dir.glob("*.json") if p.stem.isdigit())
    total_rows = 0
    rows_with_text = 0
    rows_missing_text = 0
    meps_with_rows = 0
    meps_with_text = 0
    text_chars = 0

    for path in mep_files:
        decls = json.loads(path.read_text()).get("declarations") or []
        if not decls:
            continue
        meps_with_rows += 1
        mep_has_text = False
        for row in decls:
            total_rows += 1
            if _pdf_text_ok(row.get("pdf_text")):
                rows_with_text += 1
                text_chars += len((row.get("pdf_text") or "").strip())
                mep_has_text = True
            else:
                rows_missing_text += 1
        if mep_has_text:
            meps_with_text += 1

    raw_pdfs = list(raw_dir.glob("DCI-*.pdf")) if raw_dir.exists() else []
    raw_bytes = sum(os.path.getsize(p) for p in raw_pdfs)
    avg_pdf = raw_bytes / len(raw_pdfs) if raw_pdfs else 0
    est_remaining_bytes = int(rows_missing_text * avg_pdf) if avg_pdf else 0

    financial_dir = raw_dir / "financial"
    fin_bytes = sum(os.path.getsize(p) for p in financial_dir.rglob("*.pdf")) if financial_dir.exists() else 0

    return {
        "mep_json_files": len(mep_files),
        "meps_with_declaration_rows": meps_with_rows,
        "meps_with_pdf_text": meps_with_text,
        "total_declaration_rows": total_rows,
        "rows_with_pdf_text": rows_with_text,
        "rows_missing_pdf_text": rows_missing_text,
        "ingest_pct": round(100 * rows_with_text / total_rows, 2) if total_rows else 0,
        "raw_conflict_pdfs": len(raw_pdfs),
        "raw_conflict_bytes": raw_bytes,
        "avg_conflict_pdf_bytes": int(avg_pdf),
        "est_remaining_conflict_bytes": est_remaining_bytes,
        "est_total_conflict_bytes": raw_bytes + est_remaining_bytes,
        "financial_pdf_bytes": fin_bytes,
        "parsed_pdf_text_chars": text_chars,
        "min_text_chars": MIN_CONFLICT_PDF_TEXT,
        "note": (
            "Metadata is complete for all MEP JSON files. PDF text ingests incrementally "
            "via `tscrape postprocess --conflict-pdfs` in transparent-scrape."
        ),
    }


def format_audit_report(report: dict[str, Any]) -> str:
    def mb(n: int) -> str:
        return f"{n / 1024 / 1024:.1f} MB"

    def gb(n: int) -> str:
        return f"{n / 1024 / 1024 / 1024:.2f} GB"

    lines = [
        "Conflict-of-interest pipeline",
        f"  MEP metadata files:          {report['mep_json_files']} (full roster)",
        f"  MEPs with dossier rows:      {report['meps_with_declaration_rows']}",
        f"  MEPs with >=1 PDF parsed:    {report['meps_with_pdf_text']}",
        f"  Declaration rows (metadata): {report['total_declaration_rows']}",
        f"  Rows with PDF text:          {report['rows_with_pdf_text']} ({report['ingest_pct']}%)",
        f"  Rows still missing text:     {report['rows_missing_pdf_text']}",
        f"  Raw conflict PDFs on disk:   {report['raw_conflict_pdfs']} ({mb(report['raw_conflict_bytes'])})",
        f"  Est. total conflict PDFs:    ~{mb(report['est_total_conflict_bytes'])}",
        f"  Est. remaining downloads:    ~{mb(report['est_remaining_conflict_bytes'])}",
        f"  Financial PDFs on disk:      {gb(report['financial_pdf_bytes'])}",
        "",
        report["note"],
    ]
    return "\n".join(lines)
