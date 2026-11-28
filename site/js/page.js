// Shared helpers for the standalone pages (interests, files, trackers, meetings, changes, data).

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

export function eur(n) {
  return n == null || n === "" ? "—" : "€" + fmt(Math.round(n));
}

export function eurRange(r) {
  if (!r) return "—";
  const [lo, hi] = r;
  if (lo != null && hi != null) return lo === hi ? eur(lo) : `${eur(lo)}–${eur(hi)}`;
  if (hi != null) return `up to ${eur(hi)}`;
  return lo != null ? `${eur(lo)} or more` : "—";
}

export async function loadJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`failed ${path}`);
  return res.json();
}

export function safeUrl(url) {
  try {
    const u = new URL(String(url), location.href);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
}

export function sourceLink(url, label) {
  const safe = safeUrl(url);
  if (!safe) return "";
  const domain = new URL(safe).hostname.replace(/^www\./, "");
  return `<a class="source-chip" href="${esc(safe)}" target="_blank" rel="noopener noreferrer"><span class="source-chip-label">${esc(label || domain)}</span><span class="source-chip-domain">${esc(domain)}</span></a>`;
}

export const mepHref = (id) => `index.html#mep/${encodeURIComponent(id)}`;
export const orgHref = (rid) => `index.html#org/${encodeURIComponent(rid)}`;
export const fileHref = (key) => `files.html?f=${encodeURIComponent(key)}`;
export const registerUrl = (rid) =>
  `https://transparency-register.europa.eu/search-register-or-update/organisation-detail_en?id=${encodeURIComponent(rid)}`;

export function setupPage() {
  const saved = localStorage.getItem("euparl_theme") || "dark";
  document.documentElement.dataset.theme = saved === "light" ? "light" : "";
  document.getElementById("theme-toggle")?.addEventListener("click", () => {
    const light = document.documentElement.dataset.theme === "light";
    document.documentElement.dataset.theme = light ? "" : "light";
    localStorage.setItem("euparl_theme", light ? "dark" : "light");
  });
  const toggle = document.getElementById("nav-toggle");
  const nav = document.getElementById("mobile-nav");
  toggle?.addEventListener("click", () => {
    const open = nav.classList.toggle("hidden") === false;
    toggle.setAttribute("aria-expanded", String(open));
  });
}

function csvCell(v) {
  const s = Array.isArray(v) ? v.join("; ") : String(v ?? "");
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// byte order mark so spreadsheet programs read the file as UTF-8
const BOM = String.fromCharCode(0xfeff);

export function csvDownload(filename, columns, rows) {
  const lines = [columns.map((c) => csvCell(c.label)).join(",")];
  rows.forEach((r) => lines.push(columns.map((c) => csvCell(c.csv ? c.csv(r) : r[c.key])).join(",")));
  const blob = new Blob([BOM + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Sortable table. columns: {key, label, num, render(row), sort(row), csv(row)} */
export function sortableTable(box, columns, rows, { sortKey, desc = true, empty = "No rows." } = {}) {
  let key = sortKey || columns[0].key;
  let down = desc;
  const paint = () => {
    const col = columns.find((c) => c.key === key) || columns[0];
    const val = (r) => (col.sort ? col.sort(r) : r[col.key]);
    const sorted = [...rows].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return down ? -c : c;
    });
    box.innerHTML = rows.length
      ? `<div class="table-scroll"><table class="data-table"><thead><tr>${columns
          .map(
            (c) =>
              `<th scope="col" class="${c.num ? "num" : ""}" aria-sort="${c.key === key ? (down ? "descending" : "ascending") : "none"}"><button type="button" data-sort="${esc(c.key)}">${esc(c.label)}${c.key === key ? (down ? " ↓" : " ↑") : ""}</button></th>`
          )
          .join("")}</tr></thead><tbody>${sorted
          .map((r) => `<tr>${columns.map((c) => `<td class="${c.num ? "num" : ""}">${c.render ? c.render(r) : esc(r[c.key] ?? "—")}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`
      : `<p class="meta">${esc(empty)}</p>`;
    box.querySelectorAll("[data-sort]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (key === btn.dataset.sort) down = !down;
        else {
          key = btn.dataset.sort;
          down = !!columns.find((c) => c.key === key)?.num;
        }
        paint();
      })
    );
  };
  paint();
  return {
    update(newRows) {
      rows = newRows;
      paint();
    },
  };
}
