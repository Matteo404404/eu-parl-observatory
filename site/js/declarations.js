import { esc, fmt, loadJson, setupPage, sortableTable, csvDownload, mepHref, fileHref, oeilUrl, sourceLink, debounce, errorBox } from "./page.js";
import { monthColumns, bars } from "./charts.js";

setupPage();
const $ = (id) => document.getElementById(id);
let s;
try {
  s = await loadJson("data/conflicts_summary.json");
} catch (err) {
  errorBox($("view"), err);
  throw err;
}
const role = (r) => {
  const t = String(r || "").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "—";
};
const lastMonth = Object.keys(s.by_month || {}).sort().pop() || "";
$("facts").innerHTML = [
  [fmt(s.total_declarations), "declarations filed"],
  [fmt(s.meps_with_declarations), "MEPs with at least one"],
  [fmt(s.awareness_declared), "declarations stating a conflict"],
  [fmt(s.meps_with_aware_conflict), "MEPs who stated a conflict"],
  [fmt(s.ingest_pct) + "%", "with the PDF text searchable"],
].map(([v, l]) => '<div class="fact"><strong>' + v + "</strong><span>" + l + "</span></div>").join("");

$("charts").innerHTML =
  monthColumns(s.by_month, {
    title: "Declarations filed per month",
    sub: "Number of conflict-of-interest declarations by declaration date. The data runs to " + esc(lastMonth) + "; the last month may be incomplete.",
    what: "declarations",
  }) +
  bars(Object.entries(s.by_role || {}).map(([r, n]) => ({ label: role(r), value: n })), {
    title: "Declarations by role",
    sub: "Number of declarations per role the member took on. Rapporteurs and shadow rapporteurs file one per file.",
  });

const procCols = [
  { key: "procedure", label: "Legislative file", render: (r) => '<a href="' + fileHref(r.procedure) + '">' + esc(r.procedure) + "</a>" },
  { key: "count", label: "Declarations", num: true },
  { key: "mep_count", label: "MEPs", num: true },
  { key: "aware", label: "Stating a conflict", num: true },
  { key: "latest", label: "Latest declaration", nowrap: true },
  { key: "oeil", label: "Official file", csv: (r) => oeilUrl(r.procedure), render: (r) => sourceLink(oeilUrl(r.procedure), "Legislative Observatory") },
];
sortableTable($("files"), procCols, s.top_procedures || [], { sortKey: "count", pageSize: 15 });

const mepCols = [
  { key: "name", label: "MEP", render: (m) => '<a href="' + mepHref(m.id) + '#conflicts">' + esc(m.name) + "</a>" },
  { key: "group", label: "Group" },
  { key: "country", label: "Country" },
  { key: "conflicts", label: "Declarations filed", num: true },
  { key: "conflicts_aware", label: "Stating a conflict", num: true },
];
const { meps } = await loadJson("data/mep_index.json");
sortableTable($("meps"), mepCols, meps.filter((m) => m.conflicts > 0), { sortKey: "conflicts", pageSize: 15 });

// Declarations list: the recent feed at first, every declaration once the reader searches.
let all = null;
const feedCols = [
  { key: "date", label: "Date", nowrap: true },
  { key: "mep_name", label: "MEP", render: (r) => '<a href="' + mepHref(r.mep_id) + '#conflicts">' + esc(r.mep_name) + "</a>" },
  { key: "group", label: "Group" },
  { key: "role", label: "Role", render: (r) => esc(role(r.role)) },
  { key: "procedure", label: "File", render: (r) => (r.procedure ? '<a href="' + fileHref(r.procedure) + '">' + esc(r.procedure) + "</a>" : '<span class="meta">none</span>') },
  { key: "aware", label: "Stating a conflict", sort: (r) => (r.awareness_of_conflict || r.aware ? 1 : 0), render: (r) => (r.awareness_of_conflict || r.aware ? '<span class="yes">Yes</span>' : "No"), csv: (r) => (r.awareness_of_conflict || r.aware ? "yes" : "no") },
  { key: "source_url", label: "Source", render: (r) => sourceLink(r.source_url, "PDF"), csv: (r) => r.source_url },
];
const feed = sortableTable($("feed"), feedCols, [], { sortKey: "date", pageSize: 25 });
const rows = () => {
  const q = $("q").value.trim().toLowerCase();
  const base = all || s.feed || [];
  return base.filter(
    (r) =>
      ($("filter").value !== "aware" || r.awareness_of_conflict || r.aware) &&
      ($("filter").value !== "file" || r.procedure) &&
      (!q || [r.mep_name, r.group, r.role, r.procedure, r.title].join(" ").toLowerCase().includes(q))
  );
};
const refresh = () => {
  const r = rows();
  $("count").textContent = all ? fmt(r.length) + " of " + fmt(all.length) + " declarations" : "The " + fmt((s.feed || []).length) + " most recent declarations. Searching or filtering loads all " + fmt(s.total_declarations) + ".";
  feed.update(r);
};
const loadAll = async () => {
  if (all) return;
  $("count").textContent = "Loading all declarations…";
  all = (await loadJson("data/dossier_index.json")).rows || [];
};
$("q").addEventListener("input", debounce(async () => (await loadAll(), refresh())));
$("filter").addEventListener("change", async () => (await loadAll(), refresh()));
$("csv").addEventListener("click", async () => (await loadAll(), csvDownload("conflict-declarations.csv", feedCols, rows())));
refresh();
