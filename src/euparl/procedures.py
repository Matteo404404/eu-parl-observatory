"""Match conflict-of-interest declarations to legislative files (procedures).

Order of rules, first hit wins, each recorded as `procedure_method`:
1. reference   - the EP API links the procedure (refers_to)
2. title_code  - a procedure code in the declaration title
3. text_code   - a procedure code in the declaration PDF text
4. title_exact / title_prefix / title_tokens - the file title written in the
   declaration equals, starts, or shares at least 75% of its words with exactly one
   procedure title in HowTheyVote. Own-initiative style files must not be older than
   the year before the declaration, so a title is not tied to an earlier report.
Everything else stays unmatched; nothing is guessed.
"""

from __future__ import annotations

import csv
import gzip
import re
from pathlib import Path
from typing import Any

CODE = re.compile(r"(\d{4})\s*/\s*(\d{4})[A-Z]?\s*\(\s*([A-Z]{3})\s*\)")
_COMMITTEE_LINE = re.compile(r":\s*[A-Z]{4}\d?\s+-\s+")
_STOP = set(
    "the of and on for in to a an by with from as at or european union parliament council regulation "
    "directive amending report eu proposal draft opinion initiative ini".split()
)
# procedure types whose files are new each year, so an old one with the same title is another file
_YEARLY_TYPES = {"INI", "DEC", "BUD", "RSP", "IMM", "BUI", "RPS", "DCE", "INL"}


def proc_key(ref: str | None) -> str | None:
    """'2024/0234(COD)', 'proc/2024-0234' or '2024/0234' -> '2024/0234'."""
    if not ref:
        return None
    m = re.search(r"(\d{4})[/-](\d{4})", ref)
    return f"{m.group(1)}/{m.group(2)}" if m else None


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def _tokens(s: str) -> set[str]:
    return {w for w in _norm(s).split() if w not in _STOP and len(w) > 2}


def declared_title(pdf_text: str) -> str | None:
    """File title from the line after the committee line ("label: TITLE"), plus long continuation lines."""
    lines = (pdf_text or "").splitlines()
    for i, ln in enumerate(lines):
        if _COMMITTEE_LINE.search(ln) and i + 1 < len(lines) and ":" in lines[i + 1]:
            parts = [lines[i + 1].split(":", 1)[1].strip()]
            for nxt in lines[i + 2 : i + 5]:
                if len(nxt) < 45:
                    break
                parts.append(nxt.strip())
            title = " ".join(p for p in parts if p)
            return title or None
    return None


class ProcedureIndex:
    def __init__(self, procedures: dict[str, dict[str, Any]]) -> None:
        # procedures: key -> {"reference": "2024/0234(COD)", "title": "..."}
        self.procedures = procedures
        self.by_title: dict[str, set[str]] = {}
        for key, p in procedures.items():
            self.by_title.setdefault(_norm(p.get("title") or ""), set()).add(key)
        self.token_sets = [(_tokens(p.get("title") or ""), key) for key, p in procedures.items()]

    @classmethod
    def from_htv(cls, votes_csv_gz: Path) -> "ProcedureIndex":
        procs: dict[str, dict[str, Any]] = {}
        if votes_csv_gz.exists():
            with gzip.open(votes_csv_gz, "rt", encoding="utf-8", newline="") as fh:
                for row in csv.DictReader(fh):
                    key = proc_key(row.get("procedure_reference"))
                    if key and row.get("procedure_title"):
                        procs.setdefault(key, {"reference": row["procedure_reference"], "title": row["procedure_title"]})
        return cls(procs)

    def _allowed(self, key: str, declared_year: int | None) -> bool:
        ref = (self.procedures.get(key) or {}).get("reference") or ""
        m = re.search(r"\(([A-Z]{3})\)", ref)
        if declared_year and m and m.group(1) in _YEARLY_TYPES:
            return int(key[:4]) >= declared_year - 1
        return True

    def _unique(self, keys: set[str], declared_year: int | None) -> str | None:
        keys = {k for k in keys if self._allowed(k, declared_year)}
        return next(iter(keys)) if len(keys) == 1 else None

    def match_title(self, title: str, declared_year: int | None = None) -> tuple[str | None, str | None]:
        nt = _norm(title)
        if not nt:
            return None, None
        hit = self._unique(self.by_title.get(nt, set()), declared_year)
        if hit:
            return hit, "title_exact"
        if len(nt) >= 40:
            keys = {k for t, ks in self.by_title.items() for k in ks if t and (t.startswith(nt) or (len(t) >= 40 and nt.startswith(t)))}
            hit = self._unique(keys, declared_year)
            if hit:
                return hit, "title_prefix"
        tt = _tokens(title)
        if len(tt) >= 4:
            keys = {k for ks, k in self.token_sets if len(ks) >= 4 and len(ks & tt) / len(ks | tt) >= 0.75}
            hit = self._unique(keys, declared_year)
            if hit:
                return hit, "title_tokens"
        return None, None

    def resolve(self, decl: dict[str, Any]) -> tuple[str | None, str | None]:
        for ref in decl.get("refers_to") or []:
            if "proc/" in ref:
                return proc_key(ref), "reference"
        m = CODE.search(decl.get("title") or "")
        if m:
            return f"{m.group(1)}/{m.group(2)}", "title_code"
        text = decl.get("pdf_text") or ""
        m = CODE.search(text)
        if m:
            return f"{m.group(1)}/{m.group(2)}", "text_code"
        title = declared_title(text)
        if title:
            year = int(decl["document_date"][:4]) if (decl.get("document_date") or "")[:4].isdigit() else None
            return self.match_title(title, year)
        return None, None
