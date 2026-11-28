import { esc, fmt, eur, loadJson, mepHref, orgHref, fileHref, setupPage, csvDownload } from "./page.js";

setupPage();
const data = await loadJson("data/changes.json").catch(() => ({ history: [] }));
const view = document.getElementById("view");
if (!data.history.length) {
  view.innerHTML = `<p class="meta">No differences recorded yet. The last comparison ran ${esc((data.checked_at || "").slice(0, 10))} and found the same data as the build before it.</p>`;
} else {
  view.innerHTML = data.history.map(section).join("");
  view.querySelectorAll("[data-csv]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const d = data.history[Number(btn.dataset.i)];
      const key = btn.dataset.csv;
      const rows = d[key] || [];
      const cols = Object.keys(rows[0] || {}).map((k) => ({ key: k, label: k }));
      csvDownload(`changes-${(d.to || "").slice(0, 10)}-${key}.csv`, cols, rows);
    })
  );
}

function list(i, d, key, title, render) {
  const rows = d[key] || [];
  const n = d.counts[key] ?? rows.length;
  if (!n) return `<h3>${esc(title)}: none</h3>`;
  return `<h3>${esc(title)}: ${fmt(n)}</h3><ul class="item-list">${rows.slice(0, 40).map(render).join("")}</ul>${rows.length > 40 ? `<p class="meta">Showing 40 of ${fmt(rows.length)} listed.</p>` : ""}<p><button type="button" class="btn btn-ghost btn-sm" data-csv="${key}" data-i="${i}">Download CSV</button></p>`;
}

function section(d, i) {
  const c = d.counts;
  return `<section class="page-section">
    <h2>${esc((d.from || "?").slice(0, 10))} → ${esc((d.to || "?").slice(0, 10))}</h2>
    <div class="fact-row">
      <div class="fact"><strong>${fmt(c.new_registrants)}</strong><span>new registrants</span></div>
      <div class="fact"><strong>${fmt(c.removed_registrants)}</strong><span>left the register</span></div>
      <div class="fact"><strong>${fmt(c.changed_lobby_costs)}</strong><span>changed lobbying costs</span></div>
      <div class="fact"><strong>${fmt(c.new_conflict_declarations)}</strong><span>new conflict declarations</span></div>
      <div class="fact"><strong>${fmt(c.changed_interest_declarations)}</strong><span>updated interest declarations</span></div>
      <div class="fact"><strong>${fmt(c.commission_meetings_before)} → ${fmt(c.commission_meetings_after)}</strong><span>Commission meetings on record</span></div>
    </div>
    ${list(i, d, "new_registrants", "New registrants", (o) => `<li><a href="${orgHref(o.register_id)}">${esc(o.name)}</a></li>`)}
    ${list(i, d, "changed_lobby_costs", "Changed declared lobbying costs (upper bound)", (o) => `<li><a href="${orgHref(o.register_id)}">${esc(o.name)}</a><span class="meta">${eur(o.before)} → ${eur(o.after)}</span></li>`)}
    ${list(i, d, "new_conflict_declarations", "New conflict-of-interest declarations", (r) => `<li><a href="${mepHref(r.mep_id)}">${esc(r.mep_name)}</a> · ${esc(r.date || "")} · ${esc(r.role || "")}${r.procedure ? ` · <a href="${fileHref(r.procedure)}">${esc(r.procedure)}</a>` : ""}<span class="meta">${r.aware ? "declared a conflict" : "no conflict declared"}</span></li>`)}
    ${list(i, d, "changed_interest_declarations", "Updated declarations of private interests", (r) => `<li><a href="${mepHref(r.id)}">${esc(r.name)}</a><span class="meta">${esc(r.before || "none")} → ${esc(r.after || "")}</span></li>`)}
    ${list(i, d, "removed_registrants", "Left the register", (o) => `<li>${esc(o.name)}</li>`)}
  </section>`;
}
