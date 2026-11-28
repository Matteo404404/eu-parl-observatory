// Shared helpers for every page: header, footer, search, formatting, tables, CSV.

export const SITE_NAME = "EU Parl Observatory";

const NAV = [
  { href: "meps.html", label: "MEPs", primary: true, also: ["mep.html", "compare.html"] },
  { href: "orgs.html", label: "Organisations", primary: true, also: ["org.html"] },
  { href: "files.html", label: "Legislative files", primary: true },
  { href: "declarations.html", label: "Conflict declarations", primary: true },
  { href: "trackers.html", label: "Trackers", primary: true },
  { href: "money.html", label: "Money", primary: true },
  { href: "votes.html", label: "Votes", primary: true },
  { href: "interests.html", label: "Declared interests" },
  { href: "meetings.html", label: "Commission meetings" },
  { href: "groups.html", label: "Political groups" },
  { href: "network.html", label: "Network map" },
  { href: "changes.html", label: "What changed" },
  { href: "data.html", label: "Data and sources" },
  { href: "methodology.html", label: "Methodology" },
];

export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function fmt(n) {
  if (n == null || n === "") return "—";
  return Number(n).toLocaleString("en-GB");
}

export function fmtCompact(n) {
  const v = Number(n) || 0;
  if (v >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (v >= 10_000) return Math.round(v / 1000) + "k";
  return fmt(v);
}

export function eur(n) {
  return n == null || n === "" ? "—" : "€" + fmt(Math.round(n));
}

export function eurRange(r) {
  if (!r) return "—";
  const [lo, hi] = r;
  if (lo != null && hi != null) return lo === hi ? eur(lo) : eur(lo) + "–" + eur(hi);
  if (hi != null) return "up to " + eur(hi);
  return lo != null ? eur(lo) + " or more" : "—";
}

export function pct(rate) {
  if (rate == null || Number.isNaN(Number(rate))) return "—";
  return (Number(rate) * 100).toFixed(1) + "%";
}

export const plural = (n, one, many = one + "s") => fmt(n) + " " + (Number(n) === 1 ? one : many);

const cache = new Map();
export function loadJson(path) {
  if (!cache.has(path)) {
    cache.set(
      path,
      fetch(path).then((res) => {
        if (!res.ok) throw new Error("Could not load " + path + " (HTTP " + res.status + ")");
        return res.json();
      })
    );
  }
  return cache.get(path);
}

export function safeUrl(url) {
  try {
    const u = new URL(String(url), location.href);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
}

export function host(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** A link to an official or third-party source: the label says what it is, the title says where it goes. */
export function sourceLink(url, label) {
  const safe = safeUrl(url);
  if (!safe) return "";
  const h = host(safe);
  return '<a class="src" href="' + esc(safe) + '" target="_blank" rel="noopener noreferrer" title="Opens ' + esc(h) + '">' + esc(label || h) + "</a>";
}

export const sources = (links) => (links.filter(Boolean).length ? '<p class="src-row">' + links.filter(Boolean).join("") + "</p>" : "");

export const mepHref = (id) => "mep.html?id=" + encodeURIComponent(id);
export const orgHref = (rid) => "org.html?id=" + encodeURIComponent(rid);
export const fileHref = (key) => "files.html?f=" + encodeURIComponent(key);
export const registerUrl = (rid) =>
  "https://transparency-register.europa.eu/search-register-or-update/organisation-detail_en?id=" + encodeURIComponent(rid);

/** Legislative Observatory: the procedure file needs the full reference with its type, e.g. 2025/2145(DEC);
 * a bare 2025/2145 answers 404 there, so it gets the search, which lists exactly that file. */
export function oeilUrl(ref) {
  const r = String(ref || "").trim();
  if (/^\d{4}\/\d{4}\([A-Z]{3}\)$/.test(r)) return "https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=" + r;
  const bare = r.replace(/\([^)]*\)/g, "").trim();
  if (!/^\d{4}\/\d{3,4}$/.test(bare)) return "";
  return "https://oeil.europarl.europa.eu/oeil/en/search?fullText.term=" + encodeURIComponent(bare);
}

export const param = (name) => new URLSearchParams(location.search).get(name) || "";

/** Keep filters in the address so a filtered view can be shared. */
export function setParams(values) {
  const p = new URLSearchParams(location.search);
  Object.entries(values).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
  const qs = p.toString();
  history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
}

export function debounce(fn, ms = 160) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/** Hosts the link checker found unreachable, so pages can say so next to their links. */
export async function hostsDown() {
  try {
    const s = await loadJson("data/link_status.json");
    return s.hosts_down || {};
  } catch {
    return {};
  }
}

export function setTitle(title) {
  document.title = title ? title + " · " + SITE_NAME : SITE_NAME;
}

function current() {
  const file = location.pathname.split("/").pop() || "index.html";
  return NAV.find((n) => n.href === file || (n.also || []).includes(file))?.href || "";
}

function navLink(n, cur) {
  return '<a href="' + n.href + '"' + (n.href === cur ? ' aria-current="page"' : "") + ">" + esc(n.label) + "</a>";
}

function renderHeader() {
  const cur = current();
  const more = NAV.filter((n) => !n.primary);
  const header = document.createElement("header");
  header.className = "site-header";
  header.innerHTML =
    '<div class="wrap header-inner">' +
    '<a class="brand" href="./">EU Parl Observatory <span>transparency data</span></a>' +
    '<nav class="main-nav" aria-label="Main">' +
    NAV.filter((n) => n.primary).map((n) => navLink(n, cur)).join("") +
    '<details class="nav-more' + (more.some((n) => n.href === cur) ? " current" : "") + '"><summary>More</summary><div class="nav-more-panel">' +
    more.map((n) => navLink(n, cur)).join("") +
    "</div></details></nav>" +
    '<button type="button" class="header-btn" id="search-open" aria-haspopup="dialog">Search <kbd>/</kbd></button>' +
    '<button type="button" class="header-btn" id="theme-toggle" title="Switch colour theme"></button>' +
    '<button type="button" class="header-btn menu-btn" id="menu-toggle" aria-expanded="false" aria-controls="mobile-nav">Menu</button>' +
    "</div>" +
    '<nav id="mobile-nav" class="mobile-nav" aria-label="Main" hidden><div class="wrap">' +
    '<a href="./"' + (cur === "" && /\/(index\.html)?$/.test(location.pathname) ? ' aria-current="page"' : "") + ">Home</a>" +
    NAV.map((n) => navLink(n, cur)).join("") +
    "</div></nav>";
  document.body.prepend(header);
  const skip = document.querySelector(".skip-link");
  if (skip) document.body.prepend(skip);

  const details = header.querySelector(".nav-more");
  document.addEventListener("click", (e) => {
    if (details.open && !details.contains(e.target)) details.open = false;
  });
  const menu = header.querySelector("#menu-toggle");
  const mobile = header.querySelector("#mobile-nav");
  menu.addEventListener("click", () => {
    mobile.hidden = !mobile.hidden;
    menu.setAttribute("aria-expanded", String(!mobile.hidden));
  });
  const themeBtn = header.querySelector("#theme-toggle");
  const themeLabel = () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    themeBtn.textContent = next === "dark" ? "Dark" : "Light";
    themeBtn.setAttribute("aria-label", "Switch to " + next + " theme");
  };
  themeLabel();
  themeBtn.addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme === "dark";
    document.documentElement.dataset.theme = dark ? "light" : "dark";
    localStorage.setItem("euparl_theme", dark ? "light" : "dark");
    themeLabel();
    document.dispatchEvent(new Event("themechange"));
  });
}

function renderFooter() {
  const f = document.createElement("footer");
  f.className = "site-footer";
  f.innerHTML =
    '<div class="wrap footer-inner"><p>Independent civic project, not affiliated with EU institutions. Registered lobbying is legal; this site shows declared ties and public records, never accusations.</p>' +
    '<p class="footer-links"><a href="methodology.html">Methodology</a><a href="data.html">Data and sources</a>' +
    '<a href="https://github.com/Matteo404404/eu-parl-observatory/blob/main/docs/LEGAL.md">Legal notice</a>' +
    '<a href="https://github.com/Matteo404404/eu-parl-observatory/issues">Report an error</a></p></div>';
  document.body.append(f);
}

function setupSearch() {
  const dlg = document.createElement("dialog");
  dlg.className = "search-dlg";
  dlg.setAttribute("aria-label", "Search the site");
  dlg.innerHTML =
    '<form method="dialog" role="search"><input type="search" id="site-search" placeholder="MEP, organisation or file code such as 2025/2145" autocomplete="off" aria-label="Search MEPs, organisations and legislative files" /><button class="btn" value="close">Close</button></form>' +
    '<div class="search-results" id="site-search-results" aria-live="polite"><p class="meta">Type at least two letters.</p></div>';
  document.body.append(dlg);
  const input = dlg.querySelector("input");
  const out = dlg.querySelector("#site-search-results");
  let data = null;
  const load = () =>
    (data ||= Promise.all([
      loadJson("data/mep_index.json").then((d) => d.meps).catch(() => []),
      loadJson("data/files/index.json").then((d) => d.files).catch(() => []),
      loadJson("data/organizations_browse.json").catch(() => []),
    ]));
  const open = () => {
    dlg.showModal();
    input.select();
    load();
  };
  document.getElementById("search-open").addEventListener("click", open);
  document.addEventListener("keydown", (e) => {
    const typing = e.target.matches("input, textarea, select");
    if (((e.metaKey || e.ctrlKey) && e.key === "k") || (e.key === "/" && !typing && !dlg.open)) {
      e.preventDefault();
      open();
    }
  });
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close();
  });
  const group = (title, rows) => (rows.length ? "<h3>" + esc(title) + "</h3>" + rows.join("") : "");
  const item = (href, label, sub) => '<a href="' + esc(href) + '">' + esc(label) + (sub ? "<span>" + esc(sub) + "</span>" : "") + "</a>";
  input.addEventListener(
    "input",
    debounce(async () => {
      const q = input.value.trim().toLowerCase();
      if (q.length < 2) {
        out.innerHTML = '<p class="meta">Type at least two letters.</p>';
        return;
      }
      out.innerHTML = '<p class="meta">Searching…</p>';
      const [meps, files, orgs] = await load();
      const has = (...xs) => xs.join(" ").toLowerCase().includes(q);
      const pages = NAV.filter((n) => has(n.label)).map((n) => item(n.href, n.label, "page"));
      const m = meps.filter((r) => has(r.name, r.country, r.group, r.party)).slice(0, 8).map((r) => item(mepHref(r.id), r.name, [r.group, r.country].filter(Boolean).join(" · ")));
      const f = files.filter((r) => has(r.key, r.reference, r.title)).slice(0, 6).map((r) => item(fileHref(r.key), r.reference || r.key, r.title || ""));
      const o = orgs.filter((r) => has(r.name, r.acronym)).slice(0, 8).map((r) => item(orgHref(r.register_id), r.name, r.country || ""));
      out.innerHTML = group("Pages", pages) + group("MEPs", m) + group("Legislative files", f) + group("Organisations", o) || '<p class="meta">Nothing found.</p>';
    })
  );
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      out.querySelector("a")?.click();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      out.querySelector("a")?.focus();
    }
  });
  out.addEventListener("keydown", (e) => {
    const links = [...out.querySelectorAll("a")];
    const i = links.indexOf(document.activeElement);
    if (e.key === "ArrowDown" && i < links.length - 1) (e.preventDefault(), links[i + 1].focus());
    if (e.key === "ArrowUp") (e.preventDefault(), i > 0 ? links[i - 1].focus() : input.focus());
  });
}

export function setupPage() {
  renderHeader();
  renderFooter();
  setupSearch();
}

/** Page heading block shared by every page. */
export function pageHead({ kicker, title, lead, source, crumb }) {
  return (
    (crumb ? '<p class="crumb">' + crumb + "</p>" : "") +
    '<div class="page-head">' +
    (kicker ? '<span class="section-kicker">' + esc(kicker) + "</span>" : "") +
    "<h1>" + esc(title) + "</h1>" +
    (lead ? '<p class="page-lead">' + lead + "</p>" : "") +
    (source ? '<p class="page-source">' + source + "</p>" : "") +
    "</div>"
  );
}

export function errorBox(box, err) {
  box.innerHTML = '<p class="note">' + esc(err?.message || String(err)) + "</p>";
}

function csvCell(v) {
  const s = Array.isArray(v) ? v.join("; ") : String(v ?? "");
  return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// byte order mark so spreadsheet programs read the file as UTF-8
const BOM = String.fromCharCode(0xfeff);

export function csvDownload(filename, columns, rows) {
  const cols = columns.filter((c) => c.csv !== false);
  const lines = [cols.map((c) => csvCell(c.label)).join(",")];
  rows.forEach((r) => lines.push(cols.map((c) => csvCell(c.csv ? c.csv(r) : r[c.key])).join(",")));
  const blob = new Blob([BOM + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Sortable table. columns: {key, label, num, render(row), sort(row), csv(row)}; pageSize adds "Show more". */
export function sortableTable(box, columns, rows, { sortKey, desc = true, empty = "No rows.", pageSize = 0, caption = "" } = {}) {
  let key = sortKey || columns[0].key;
  let down = desc;
  let shown = pageSize;
  const paint = () => {
    const col = columns.find((c) => c.key === key) || columns[0];
    const val = (r) => (col.sort ? col.sort(r) : r[col.key]);
    const sorted = [...rows].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x == null && y == null) return 0;
      if (x == null || x === "") return 1;
      if (y == null || y === "") return -1;
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return down ? -c : c;
    });
    const visible = pageSize ? sorted.slice(0, shown) : sorted;
    box.innerHTML = rows.length
      ? '<div class="table-scroll' + (pageSize ? "" : " tall") + '"><table class="data-table">' + (caption ? '<caption class="visually-hidden">' + esc(caption) + "</caption>" : "") + "<thead><tr>" +
        columns
          .map(
            (c) =>
              '<th scope="col" class="' + (c.num ? "num" : "") + '" aria-sort="' + (c.key === key ? (down ? "descending" : "ascending") : "none") + '"><button type="button" data-sort="' + esc(c.key) + '">' + esc(c.label) + (c.key === key ? (down ? " ↓" : " ↑") : "") + "</button></th>"
          )
          .join("") +
        "</tr></thead><tbody>" +
        visible.map((r) => "<tr>" + columns.map((c) => '<td class="' + (c.num ? "num" : c.wide ? "wrap-text" : c.nowrap ? "nowrap" : "") + '">' + (c.render ? c.render(r) : esc(r[c.key] ?? "—")) + "</td>").join("") + "</tr>").join("") +
        "</tbody></table></div>" +
        (pageSize && sorted.length > shown ? '<p class="pager"><button type="button" class="btn btn-sm" data-more>Show ' + fmt(Math.min(pageSize, sorted.length - shown)) + ' more</button> <span class="meta">' + fmt(shown) + " of " + fmt(sorted.length) + " shown</span></p>" : "")
      : '<p class="meta">' + esc(empty) + "</p>";
    box.querySelectorAll("[data-sort]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (key === btn.dataset.sort) down = !down;
        else {
          key = btn.dataset.sort;
          down = !!columns.find((c) => c.key === key)?.num;
        }
        paint();
        box.querySelector('[data-sort="' + CSS.escape(key) + '"]')?.focus();
      })
    );
    box.querySelector("[data-more]")?.addEventListener("click", () => {
      shown += pageSize;
      paint();
    });
  };
  paint();
  return {
    update(newRows) {
      rows = newRows;
      shown = pageSize;
      paint();
    },
  };
}
