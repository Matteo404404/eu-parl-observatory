from __future__ import annotations

import argparse
import sys

from euparl.audit import audit_conflicts, format_audit_report
from euparl.build import build_site, fetch_raw
from euparl.config import CONTENT
from euparl.ep_api import enrich_mep, fetch_meps_term
from euparl.wmm import load_wmm_profile, write_mep_yaml


def cmd_fetch(_args: argparse.Namespace) -> None:
    fetch_raw()
    print("fetch done.")


def cmd_build(args: argparse.Namespace) -> None:
    build_site(enrich_meps=args.enrich_meps, mep_limit=args.mep_limit)
    print("build done.")


def cmd_wmm(args: argparse.Namespace) -> None:
    ep_meta = None
    if args.enrich:
        ep_meta = enrich_mep(args.mep_id)
    path = write_mep_yaml(args.mep_id, ep_meta, force=args.force)
    print(f"wrote {path}")


def cmd_wmm_batch(args: argparse.Namespace) -> None:
    mep_dir = CONTENT / "meps"
    existing = {p.stem for p in mep_dir.glob("*.yaml")} if mep_dir.exists() else set()
    candidates: list[tuple[str, dict]] = []

    if args.ids:
        for mid in args.ids.split(","):
            mid = mid.strip()
            if mid and (args.force or mid not in existing):
                candidates.append((mid, {}))
    else:
        for row in fetch_meps_term():
            pid = str(row.get("identifier") or (row.get("id") or "").split("/")[-1])
            if pid in existing and not args.force:
                continue
            meta = enrich_mep(pid) if args.enrich else {"identifier": pid, "label": row.get("label", "")}
            country = (meta.get("country") or "").lower()
            if args.country:
                want = args.country.lower()
                if want == "de":
                    if country not in ("germany", "de"):
                        continue
                elif want not in country:
                    continue
            candidates.append((pid, meta))
            if args.limit and len(candidates) >= args.limit:
                break

    done = 0
    for pid, meta in candidates:
        try:
            write_mep_yaml(pid, meta or None, force=args.force)
            done += 1
            print(f"ok {pid}")
        except FileExistsError as exc:
            print(f"skip {pid}: {exc}")
        except Exception as exc:
            print(f"fail {pid}: {exc}")
    print(f"wmm-batch done: {done} profiles")


def cmd_wmm_show(args: argparse.Namespace) -> None:
    profile = load_wmm_profile(args.mep_id)
    print(f"{profile.name} income {profile.income_min}-{profile.income_max}")
    print(f"activities: {len(profile.activities)} meetings: {len(profile.meetings)}")
    for a in profile.activities[:5]:
        print(f"  {a.flow} {a.income_label} | {a.role[:60]}")
    for m in profile.meetings[:5]:
        print(f"  meets {m.iso_date} | {m.organization[:40]} | {m.subject[:50]}")


def cmd_audit(_args: argparse.Namespace) -> None:
    report = audit_conflicts()
    print(format_audit_report(report))


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="euparl", description="EU Parl Observatory pipeline")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("fetch", help="download official XML datasets")
    sub.add_parser("audit", help="show conflict PDF ingest status and disk estimates")

    p_build = sub.add_parser("build", help="process data and write site/data/")
    p_build.add_argument("--enrich-meps", action="store_true", help="call EP API per MEP (slow)")
    p_build.add_argument("--mep-limit", type=int, default=None, help="limit MEP enrichment")

    p_wmm = sub.add_parser("wmm", help="fetch one MEP profile from Where's My MEP → YAML")
    p_wmm.add_argument("mep_id", help="EP numeric identifier")
    p_wmm.add_argument("--enrich", action="store_true", help="merge EP API metadata")
    p_wmm.add_argument("--force", action="store_true", help="overwrite existing YAML")

    p_wb = sub.add_parser("wmm-batch", help="batch WMM → content/meps/*.yaml")
    p_wb.add_argument("--country", default=None, help="filter by country code e.g. DE")
    p_wb.add_argument("--limit", type=int, default=10, help="max MEPs to process")
    p_wb.add_argument("--ids", default=None, help="comma-separated MEP ids")
    p_wb.add_argument("--enrich", action="store_true", help="EP API metadata (required for --country)")
    p_wb.add_argument("--force", action="store_true", help="overwrite existing files")

    p_ws = sub.add_parser("wmm-show", help="print parsed WMM data for one MEP")
    p_ws.add_argument("mep_id")

    args = parser.parse_args(argv)
    if args.command == "fetch":
        cmd_fetch(args)
    elif args.command == "audit":
        cmd_audit(args)
    elif args.command == "build":
        cmd_build(args)
    elif args.command == "wmm":
        cmd_wmm(args)
    elif args.command == "wmm-batch":
        cmd_wmm_batch(args)
    elif args.command == "wmm-show":
        cmd_wmm_show(args)
    else:
        parser.print_help()
        sys.exit(1)


if __name__ == "__main__":
    main()
