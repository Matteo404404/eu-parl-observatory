import { esc, fmt, eur, pct, loadJson, param, setParams, setupPage, sortableTable, csvDownload, mepHref, fileHref, debounce, errorBox } from "./page.js";

setupPage();
const box = document.getElementById("table");
try {
  const { meps } = await loadJson("data/mep_index.json");
  init(meps);
} catch (err) {
  errorBox(box, err);
}

function init(meps) {
  const $ = (id) => document.getElementById(id);
  const fill = (sel, values) => values.forEach((v) => sel.insertAdjacentHTML("beforeend", '<option value="' + esc(v) + '">' + esc(v) + "</option>"));
  const uniq = (f) => [...new Set(meps.flatMap(f).filter(Boolean))].sort();
  fill($("group"), uniq((m) => [m.group]));
  fill($("country"), uniq((m) => [m.country]));
  fill($("committee"), uniq((m) => m.committee_codes || []));
  const saved = new Set(JSON.parse(localStorage.getItem("euparl_saved") || "[]"));
  const picked = new Set();
  ["q", "group", "country", "committee"].forEach((k) => ($(k).value = param(k)));
  $("income").checked = param("income") === "1";
  $("declared").checked = param("declared") === "1";
  $("saved").checked = param("saved") === "1";
  const procedure = param("procedure");
  if (procedure) {
    $("procedure-note").hidden = false;
    $("procedure-note").innerHTML = "Showing members who filed a conflict-of-interest declaration for file <a href=\"" + fileHref(procedure) + "\">" + esc(procedure) + '</a>. <a href="meps.html">Show all MEPs</a>.';
  }

  const columns = [
    { key: "pick", label: "Compare", csv: false, sort: (m) => (picked.has(m.id) ? 1 : 0), render: (m) => '<input type="checkbox" data-pick="' + esc(m.id) + '"' + (picked.has(m.id) ? " checked" : "") + ' aria-label="Compare ' + esc(m.name) + '" />' },
    { key: "name", label: "MEP", render: (m) => '<a href="' + mepHref(m.id) + '">' + esc(m.name) + "</a>" + (saved.has(m.id) ? ' <span class="meta" title="Saved">★</span>' : "") },
    { key: "group", label: "Group" },
    { key: "country", label: "Country" },
    { key: "committees", label: "Committees", sort: (m) => (m.committee_codes || []).join(" "), render: (m) => { const c = m.committee_codes || []; return esc(c.slice(0, 3).join(", ")) + (c.length > 3 ? ' <span class="meta" title="' + esc(c.join(", ")) + '">+' + (c.length - 3) + "</span>" : ""); }, csv: (m) => m.committee_codes || [] },
    { key: "annual_outside_income_eur", label: "Declared outside income / yr", num: true, render: (m) => (m.annual_outside_income_eur ? eur(m.annual_outside_income_eur) : "—") },
    { key: "outside_roles", label: "Outside roles", num: true },
    { key: "links_total", label: "Organisations named", num: true },
    { key: "conflicts", label: "Conflict declarations", num: true },
    { key: "conflicts_aware", label: "Stating a conflict", num: true },
    { key: "turnout", label: "Turnout", num: true, render: (m) => pct(m.turnout), csv: (m) => m.turnout },
  ];
  const table = sortableTable(box, columns, [], { sortKey: "name", desc: false, pageSize: 100, caption: "Members of the European Parliament" });

  const rows = () => {
    const q = $("q").value.trim().toLowerCase();
    return meps.filter(
      (m) =>
        (!$("group").value || m.group === $("group").value) &&
        (!$("country").value || m.country === $("country").value) &&
        (!$("committee").value || (m.committee_codes || []).includes($("committee").value)) &&
        (!$("income").checked || m.annual_outside_income_eur > 0 || m.links_paid > 0) &&
        (!$("declared").checked || m.conflicts_aware > 0) &&
        (!$("saved").checked || saved.has(m.id)) &&
        (!procedure || (m.procedures || []).includes(procedure)) &&
        (!q || [m.name, m.country, m.group, m.party].join(" ").toLowerCase().includes(q))
    );
  };
  const refresh = () => {
    const r = rows();
    $("count").textContent = fmt(r.length) + " of " + fmt(meps.length) + " MEPs";
    setParams({ q: $("q").value.trim(), group: $("group").value, country: $("country").value, committee: $("committee").value, income: $("income").checked ? "1" : "", declared: $("declared").checked ? "1" : "", saved: $("saved").checked ? "1" : "" });
    table.update(r);
  };
  const updateCompare = () => {
    const ids = [...picked];
    $("compare").hidden = ids.length !== 2;
    $("compare").href = "compare.html?a=" + encodeURIComponent(ids[0] || "") + "&b=" + encodeURIComponent(ids[1] || "");
    $("compare-hint").textContent = ids.length === 2 ? "" : ids.length ? "Pick one more MEP to compare." : "";
  };
  box.addEventListener("change", (e) => {
    const id = e.target.dataset?.pick;
    if (!id) return;
    if (e.target.checked) {
      if (picked.size >= 2) picked.delete([...picked][0]);
      picked.add(id);
    } else picked.delete(id);
    box.querySelectorAll("[data-pick]").forEach((c) => (c.checked = picked.has(c.dataset.pick)));
    updateCompare();
  });
  $("q").addEventListener("input", debounce(refresh));
  ["group", "country", "committee", "income", "declared", "saved"].forEach((k) => $(k).addEventListener("change", refresh));
  $("csv").addEventListener("click", () => csvDownload("meps.csv", [{ key: "id", label: "EP id" }, ...columns], rows()));
  refresh();
}
