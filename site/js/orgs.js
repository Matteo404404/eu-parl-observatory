import { esc, fmt, eur, loadJson, param, setParams, setupPage, sortableTable, csvDownload, orgHref, debounce, errorBox } from "./page.js";
import { bars } from "./charts.js";

setupPage();
const $ = (id) => document.getElementById(id);
const [stats, analytics] = await Promise.all([loadJson("data/stats.json"), loadJson("data/analytics.json").catch(() => null)]);
const labels = stats.tag_labels || {};
const tagCounts = Object.entries(stats.tag_counts || {}).sort((a, b) => b[1] - a[1]);
tagCounts.forEach(([t, n]) => $("tag").insertAdjacentHTML("beforeend", '<option value="' + esc(t) + '">' + esc(labels[t] || t) + " (" + fmt(n) + ")</option>"));

$("charts").innerHTML =
  '<div class="two-col"><section>' +
  bars(tagCounts.map(([t, n]) => ({ label: labels[t] || t, value: n, href: "orgs.html?tag=" + encodeURIComponent(t) })), {
    title: "Organisations per topic tag",
    sub: "Number of registered organisations whose own register text matches each topic’s keywords. One organisation can carry several tags.",
  }) +
  "</section><section>" +
  '<div id="most-named"></div>' +
  "</section></div>" +
  ((analytics?.lobby_footprint?.by_tag || []).length
    ? '<h3>Topic footprint</h3><p class="meta">For each topic tag: tagged organisations, their meetings with the Commission, and how often MEP declarations name them.</p><div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">Topic</th><th scope="col" class="num">Organisations</th><th scope="col" class="num">Commission meetings</th><th scope="col" class="num">Mentions in MEP declarations</th></tr></thead><tbody>' +
      analytics.lobby_footprint.by_tag.map((r) => '<tr><td><a href="orgs.html?tag=' + encodeURIComponent(r.tag) + '">' + esc(labels[r.tag] || r.tag) + '</a></td><td class="num">' + fmt(r.register_orgs) + '</td><td class="num">' + fmt(r.ec_meetings) + '</td><td class="num">' + fmt(r.mep_link_mentions) + "</td></tr>").join("") +
      "</tbody></table></div>"
    : "");

const box = $("table");
$("count").textContent = "Loading " + fmt(stats.lobby_organizations) + " organisations…";
let orgs;
try {
  orgs = await loadJson("data/organizations_browse.json");
} catch (err) {
  errorBox(box, err);
  throw err;
}
[...new Set(orgs.map((o) => o.country).filter(Boolean))].sort().forEach((c) => $("country").insertAdjacentHTML("beforeend", '<option value="' + esc(c) + '">' + esc(c) + "</option>"));
["q", "tag", "country"].forEach((k) => ($(k).value = param(k)));
$("most-named").innerHTML = bars(
  orgs.filter((o) => o.mep_links > 0).sort((a, b) => b.mep_links - a.mep_links).slice(0, 10).map((o) => ({ label: o.name, value: o.mep_links, href: orgHref(o.register_id) })),
  { title: "Registered organisations named by the most MEPs", sub: "Number of MEPs whose financial declarations name the organisation, matched to its register entry by name. Most ties are unpaid memberships; a declared tie is not a finding." }
);

const columns = [
  { key: "name", label: "Organisation", wide: true, render: (o) => '<a href="' + orgHref(o.register_id) + '">' + esc(o.name) + "</a>" + (o.acronym && o.acronym !== o.name ? ' <span class="meta">' + esc(o.acronym) + "</span>" : "") },
  { key: "country", label: "Country" },
  { key: "category", label: "Category", render: (o) => esc((o.category || "").split(",")[0]) },
  { key: "tags", label: "Topic tags", sort: (o) => (o.tags || []).join(" "), render: (o) => (o.tags || []).map((t) => '<span class="tag">' + esc(labels[t] || t) + "</span>").join(""), csv: (o) => o.tags || [] },
  { key: "budget_max_eur", label: "Lobbying costs, upper bound", num: true, render: (o) => (o.budget_max_eur ? eur(o.budget_max_eur) : "—") },
  { key: "accredited_persons", label: "EP passes", num: true },
  { key: "ec_meeting_count", label: "Commission meetings", num: true },
  { key: "mep_links", label: "MEPs naming it", num: true },
];
const table = sortableTable(box, columns, [], { sortKey: "ec_meeting_count", pageSize: 50, caption: "Registered organisations" });
const rows = () => {
  const q = $("q").value.trim().toLowerCase();
  return orgs.filter((o) => (!$("tag").value || (o.tags || []).includes($("tag").value)) && (!$("country").value || o.country === $("country").value) && (!q || (o.name + " " + (o.acronym || "") + " " + o.register_id).toLowerCase().includes(q)));
};
const refresh = () => {
  const r = rows();
  $("count").textContent = fmt(r.length) + " of " + fmt(orgs.length) + " organisations";
  setParams({ q: $("q").value.trim(), tag: $("tag").value, country: $("country").value });
  table.update(r);
};
$("q").addEventListener("input", debounce(refresh, 220));
["tag", "country"].forEach((k) => $(k).addEventListener("change", refresh));
$("csv").addEventListener("click", () => csvDownload("organisations-filtered.csv", [{ key: "register_id", label: "Register id" }, ...columns], rows()));
refresh();
