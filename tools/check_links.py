"""Check every link the site shows.

Internal links and data files are checked directly against site/. External links are grouped
into URL patterns and a sample of each pattern is opened in a real browser (Playwright,
Chromium, its own user agent), the way a reader would: europa.eu sites refuse plain scripts.

    python tools/check_links.py            # serves site/ itself on a free port
    python tools/check_links.py --samples 3

Writes site/data/link_status.json (pages read it to say when a source host is down) and
prints a table: pattern, sample URL, result. Exit code 1 when an internal link, a data file
or an external pattern is broken. A host that is down (5xx, TLS or network error) is
recorded, not counted as broken, because the site then says so next to its links.
"""

from __future__ import annotations

import argparse
import functools
import http.server
import json
import random
import re
import socketserver
import sys
import threading
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
DATA = SITE / "data"
PAGES = [
    "index.html", "meps.html", "orgs.html", "files.html", "declarations.html", "interests.html",
    "trackers.html", "meetings.html", "money.html", "votes.html", "groups.html", "network.html",
    "data.html", "methodology.html", "changes.html", "compare.html",
]
OLD_HASHES = ["#mep/101039", "#org/45953576620-17", "#procedure/2025%2F2145", "#conflicts", "#lobby", "#funding", "#profiles"]
# hosts that refuse automated browsers: a 403/429 there is reported, not counted as broken
REFUSING = {"www.appf.europa.eu", "www.chathamhouse.org", "european-union.europa.eu", "www.opensanctions.org"}


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


# ---------- internal: data files and generated internal links ----------

class Index:
    def __init__(self) -> None:
        self.meps = {m["id"] for m in load(DATA / "mep_index.json")["meps"]}
        self.orgs = {o["register_id"] for o in load(DATA / "organizations_browse.json")}
        self.files = {f["key"] for f in load(DATA / "files" / "index.json")["files"]}
        self.trackers = {t["id"] for t in load(DATA / "trackers" / "index.json")["trackers"]}

    def internal_ok(self, href: str) -> str | None:
        """None when the internal link resolves, else the reason."""
        u = urlparse(href)
        page = u.path.rsplit("/", 1)[-1] or "index.html"
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path.lstrip("/").startswith("data/"):
            rel = u.path.lstrip("/")
            return None if (SITE / rel).exists() else "missing data file " + rel
        if not (SITE / page).exists():
            return "missing page " + page
        if page == "mep.html" and q.get("id") not in self.meps:
            return "no MEP " + str(q.get("id"))
        if page == "org.html" and q.get("id") not in self.orgs:
            return "no organisation " + str(q.get("id"))
        if page == "files.html" and "f" in q and q["f"] not in self.files:
            return "no legislative file " + q["f"]
        if page == "trackers.html" and "t" in q and q["t"] not in self.trackers:
            return "no tracker " + q["t"]
        return None


def static_checks(idx: Index) -> list[str]:
    """Every id the pages turn into a link must exist; every catalogued file must exist."""
    problems: list[str] = []
    for mid in idx.meps:
        if not (DATA / "mep" / f"{mid}.json").exists():
            problems.append(f"mep.html?id={mid}: profile file missing")
    shards = {p.stem: load(p)["by_register_id"] for p in (DATA / "org").glob("*.json")}
    for rid in idx.orgs:
        if rid not in shards.get(rid[-2:], {}):
            problems.append(f"org.html?id={rid}: not in org shard")
    for entry in load(DATA / "catalog.json")["entries"]:
        if not (SITE / entry["path"]).exists():
            problems.append(f"catalogue lists missing {entry['path']}")
    refs: list[tuple[str, str, str]] = []  # (kind, id, where)
    for p in (DATA / "files").glob("*.json"):
        if p.name == "index.json":
            continue
        for key, f in load(p).items():
            refs += [("mep", d.get("mep_id"), f"files {key}") for d in f.get("declarations") or []]
            refs += [("org", o.get("register_id"), f"files {key}") for m in f.get("ec_meetings") or [] for o in m.get("organisations") or [] if o.get("register_id")]
    for tid in idx.trackers:
        t = load(DATA / "trackers" / f"{tid}.json")
        refs += [("org", o["register_id"], f"tracker {tid}") for o in t.get("organisations") or []]
        refs += [("org", m.get("register_id"), f"tracker {tid} meetings") for m in t.get("recent_meetings") or [] if m.get("register_id")]
        for tie in (t.get("member_ties") or []) + (t.get("unconfirmed_name_matches") or []):
            refs += [("mep", tie.get("mep_id"), f"tracker {tid} ties"), ("org", tie.get("register_id"), f"tracker {tid} ties")]
    refs += [("mep", r["id"], "interests") for r in load(DATA / "interests.json")["rows"]]
    refs += [("mep", r.get("mep_id"), "declarations") for r in load(DATA / "dossier_index.json")["rows"]]
    cm = load(DATA / "commission_meetings.json")
    refs += [("org", o[1], "commission meetings") for r in cm["rows"] for o in r[4] if len(o) > 1 and o[1]]
    for h in load(DATA / "changes.json").get("history") or []:
        refs += [("org", o.get("register_id"), "changes") for o in (h.get("new_registrants") or []) + (h.get("changed_lobby_costs") or [])]
        refs += [("mep", r.get("mep_id") or r.get("id"), "changes") for r in (h.get("new_conflict_declarations") or []) + (h.get("changed_interest_declarations") or [])]
    missing: dict[tuple[str, str], int] = defaultdict(int)
    for kind, rid, where in refs:
        if rid and rid not in (idx.meps if kind == "mep" else idx.orgs):
            missing[(kind, where.split(" ")[0])] += 1
    problems += [f"{n} links to unknown {kind} ids from {where}" for (kind, where), n in sorted(missing.items())]
    return problems


# ---------- serving and browsing ----------

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass


def serve() -> tuple[socketserver.TCPServer, str]:
    handler = functools.partial(QuietHandler, directory=str(SITE))
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f"http://127.0.0.1:{httpd.server_address[1]}/"


def pattern(url: str) -> str:
    u = urlparse(url)
    segs = []
    for s in u.path.split("/"):
        if re.search(r"\d", s):
            segs.append("{id}")
        elif re.fullmatch(r"[A-Z][A-Za-z_%\-']*_[A-Za-z_%\-']+", s):
            segs.append("{name}")
        else:
            segs.append(s)
    q = "&".join(sorted(f"{k}={{v}}" for k in parse_qs(u.query)))
    return u.netloc + "/".join(segs) + ("?" + q if q else "")


def detail_samples(n: int) -> list[str]:
    rnd = random.Random(7)
    meps = load(DATA / "mep_index.json")["meps"]
    picks = ["101039", "125104"] + [m["id"] for m in rnd.sample(meps, n)]
    orgs = sorted(load(DATA / "organizations_browse.json"), key=lambda o: -(o.get("ec_meeting_count") or 0))
    files = load(DATA / "files" / "index.json")["files"]
    trackers = [t["id"] for t in load(DATA / "trackers" / "index.json")["trackers"]]
    out = [f"mep.html?id={m}" for m in picks]
    out += [f"org.html?id={o['register_id']}" for o in orgs[:2] + rnd.sample(orgs, n)]
    out += ["files.html?f=" + f["key"].replace("/", "%2F") for f in sorted(files, key=lambda f: -f["declarations"])[:2] + rnd.sample(files, n)]
    out += [f"trackers.html?t={t}" for t in trackers]
    return out


def crawl(page, base: str, idx: Index, paths: list[str]):
    internal_bad: list[str] = []
    external: set[str] = set()
    errors: list[str] = []
    page.on("console", lambda m: errors.append(f"{page.url}: console {m.type}: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"{page.url}: {e}"))
    page.on("response", lambda r: errors.append(f"{page.url}: HTTP {r.status} {r.url}") if r.status >= 400 and r.url.startswith(base) else None)
    for path in paths:
        page.goto(base + path, wait_until="networkidle", timeout=90_000)
        page.wait_for_timeout(300)
        for href in page.eval_on_selector_all("a[href]", "els => els.map(e => e.href)"):
            if href.startswith(base):
                reason = idx.internal_ok(href[len(base):].split("#")[0] or "index.html")
                if reason:
                    internal_bad.append(f"{path} -> {href[len(base):]}: {reason}")
            elif href.startswith("http"):
                external.add(href.split("#")[0])
    for h in OLD_HASHES:
        page.goto(base + "index.html" + h, wait_until="networkidle")
        if page.url.split("/")[-1].startswith("index.html") and h not in ("#analytics",):
            internal_bad.append(f"old link index.html{h} did not redirect (at {page.url})")
    return internal_bad, external, errors


def open_external(page, url: str, retried: bool = False) -> tuple[str, str]:
    """Open like a reader. Returns (result, detail)."""
    status = {}

    def on_response(r) -> None:
        if r.request.is_navigation_request() and r.request.frame == page.main_frame:
            status.setdefault("code", r.status)

    page.on("response", on_response)
    try:
        resp = page.goto(url, wait_until="domcontentloaded", timeout=45_000)
        code = resp.status if resp else status.get("code")
        title = (page.title() or "")[:60]
    except Exception as e:  # noqa: BLE001 - every failure is a result here
        msg = str(e).splitlines()[0]
        if "Download is starting" in msg:
            return "ok", "file download"
        if "ERR_ABORTED" in msg and status.get("code", 0) and status["code"] < 400:
            return "ok", f"HTTP {status['code']} (file)"
        return "down", msg[:80]
    finally:
        page.remove_listener("response", on_response)
    if code == 429 and not retried:
        time.sleep(20)  # rate limit: wait once, as a reader clicking again later would
        return open_external(page, url, retried=True)
    if code is None:
        return "ok", title
    if code < 400 and "fullText.term=" in url:
        # the Legislative Observatory search must list exactly the file asked for
        term = parse_qs(urlparse(url).query)["fullText.term"][0]
        body = page.inner_text("body")
        hits = re.search(r"Showing (\d+) of ([\d,]+) results", body)
        if term not in body or not hits or int(hits.group(2).replace(",", "")) > 5:
            return "broken", f"HTTP {code} but the search does not list {term} ({hits.group(0) if hits else 'no result count'})"
        return "ok", f"HTTP {code}, {hits.group(0)} for {term}"
    if code < 400:
        if re.search(r"\b(404|not found|can.t find)\b", title, re.I):
            return "broken", f"HTTP {code}, page says: {title}"
        return "ok", f"HTTP {code} {title}"
    if code in (403, 429) and urlparse(url).netloc in REFUSING:
        return "refused", f"HTTP {code} (host refuses automated browsers)"
    if code == 429:
        return "refused", "HTTP 429 twice (rate limited; this sample not verified)"
    if code >= 500:
        return "down", f"HTTP {code}"
    return "broken", f"HTTP {code} {title}"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--samples", type=int, default=2, help="URLs opened per external pattern")
    ap.add_argument("--details", type=int, default=3, help="random MEP, organisation and file pages crawled besides fixed ones")
    args = ap.parse_args()
    from playwright.sync_api import sync_playwright

    idx = Index()
    problems = static_checks(idx)
    status_file = DATA / "link_status.json"
    if not status_file.exists():  # pages fetch it; a first run must not log a 404
        status_file.write_text('{"hosts_down": {}}', encoding="utf-8")
    httpd, base = serve()
    rows = []
    hosts_down: dict[str, dict] = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        internal_bad, external, errors = crawl(page, base, idx, PAGES + detail_samples(args.details))
        problems += internal_bad + errors
        groups: dict[str, list[str]] = defaultdict(list)
        for url in sorted(external):
            groups[pattern(url)].append(url)
        ext_page = browser.new_page(accept_downloads=False)
        last_host: dict[str, float] = {}
        for pat, urls in sorted(groups.items()):
            for url in random.Random(pat).sample(urls, min(args.samples, len(urls))):
                host = urlparse(url).netloc
                wait = 2.0 - (time.time() - last_host.get(host, 0))
                if wait > 0:
                    time.sleep(wait)  # be gentle with each host
                result, detail = open_external(ext_page, url)
                last_host[host] = time.time()
                rows.append({"pattern": pat, "sample": url, "result": result, "detail": detail, "urls_on_site": len(urls)})
                if result == "down":
                    hosts_down[host] = {"status": detail, "checked_at": datetime.now(timezone.utc).strftime("%Y-%m-%d")}
                if result != "ok":
                    break  # one failing sample is enough to report the pattern
        browser.close()
    httpd.shutdown()

    broken = [r for r in rows if r["result"] == "broken"]
    report = {
        "checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "internal_problems": problems,
        "patterns": rows,
        "hosts_down": hosts_down,
    }
    status_file.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print("| Pattern | Sample URL | Result |\n|---|---|---|")
    for r in rows:
        print(f"| {r['pattern']} | {r['sample']} | {r['result']}: {r['detail']} |")
    print(f"\nInternal problems: {len(problems)}")
    for line in problems[:50]:
        print("  " + line)
    print(f"External patterns: {len({r['pattern'] for r in rows})}, broken: {len(broken)}, hosts down: {sorted(hosts_down)}")
    return 1 if problems or broken else 0


if __name__ == "__main__":
    sys.exit(main())
