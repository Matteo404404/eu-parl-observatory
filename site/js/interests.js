import { esc, fmt, eur, loadJson, mepHref, setupPage, sortableTable, csvDownload, sourceLink } from "./page.js";

setupPage();

const columns = [
  { key: "name", label: "MEP", render: (r) => `<a href="${mepHref(r.id)}">${esc(r.name)}</a>` },
  { key: "group", label: "Group" },
  { key: "country", label: "Country" },
  { key: "annual_outside_income_eur", label: "Declared outside income per year", num: true, render: (r) => (r.annual_outside_income_eur ? eur(r.annual_outside_income_eur) : "—") },
  { key: "amounts_not_summed", label: "Amounts not summed", num: true },
  { key: "outside_roles", label: "Outside roles", num: true },
  { key: "holdings", label: "Holdings", num: true },
  { key: "third_party_support", label: "Third-party support", num: true },
  { key: "paid_events", label: "Events paid by third parties", num: true },
  { key: "declared_on", label: "Declaration date" },
  { key: "dpi_url", label: "Source", render: (r) => sourceLink(r.dpi_url, "Declaration PDF"), csv: (r) => r.dpi_url },
];

const data = await loadJson("data/interests.json");
const rows = data.rows;
const groups = [...new Set(rows.map((r) => r.group).filter(Boolean))].sort();
const sel = document.getElementById("group");
groups.forEach((g) => sel.insertAdjacentHTML("beforeend", `<option>${esc(g)}</option>`));

const table = sortableTable(document.getElementById("table"), columns, rows, { sortKey: "annual_outside_income_eur" });
const q = document.getElementById("q");
const filtered = () => {
  const s = q.value.trim().toLowerCase();
  return rows.filter((r) => (!sel.value || r.group === sel.value) && (!s || [r.name, r.country, r.group].join(" ").toLowerCase().includes(s)));
};
const refresh = () => {
  const f = filtered();
  document.getElementById("count").textContent = `${fmt(f.length)} of ${fmt(rows.length)} MEPs with a readable declaration`;
  table.update(f);
};
q.addEventListener("input", refresh);
sel.addEventListener("change", refresh);
document.getElementById("csv").addEventListener("click", () => csvDownload("declared-interests.csv", columns, filtered()));
refresh();
