import { esc, fmt, pct, loadJson, setupPage, sortableTable, csvDownload, mepHref, sourceLink, debounce } from "./page.js";
import { bars } from "./charts.js";

setupPage();
const $ = (id) => document.getElementById(id);
const [{ meps }, vs] = await Promise.all([loadJson("data/mep_index.json"), loadJson("data/voting_summary.json").catch(() => ({}))]);
const voting = meps.filter((m) => m.turnout != null);
const median = (xs) => {
  const s = xs.filter((x) => x != null).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
$("facts").innerHTML = [
  [fmt(vs.vote_count), "roll-call votes since " + esc(vs.since || "2024-07-16")],
  [fmt(voting.length), "MEPs with vote records"],
  [pct(median(voting.map((m) => m.turnout))), "median turnout"],
  [pct(median(voting.map((m) => m.group_loyalty))), "median share of votes with the group majority"],
].map(([v, l]) => '<div class="fact"><strong>' + v + "</strong><span>" + l + "</span></div>").join("");

const groups = [...new Set(voting.map((m) => m.group).filter(Boolean))].sort();
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const byGroup = (key) =>
  groups
    .map((g) => {
      const xs = voting.filter((m) => m.group === g && m[key] != null).map((m) => m[key]);
      return xs.length ? { label: g, value: avg(xs), note: "(" + xs.length + " MEPs)" } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.value - a.value);
$("charts").innerHTML =
  '<div class="two-col"><section>' +
  bars(byGroup("turnout"), { title: "Average turnout by political group", sub: "Mean share of roll-call votes in which the group’s MEPs voted for, against or abstained.", format: pct }) +
  "</section><section>" +
  bars(byGroup("group_loyalty"), { title: "Average share of votes with the group majority", sub: "Mean share of votes in which an MEP voted like most of their group. Non-attached MEPs (NI) have no group majority.", format: pct }) +
  "</section></div>";

const cols = [
  { key: "name", label: "MEP", render: (m) => '<a href="' + mepHref(m.id) + '">' + esc(m.name) + "</a>" },
  { key: "group", label: "Group" },
  { key: "country", label: "Country" },
  { key: "votes_cast", label: "Votes cast", num: true },
  { key: "turnout", label: "Turnout", num: true, render: (m) => pct(m.turnout) },
  { key: "group_loyalty", label: "With group majority", num: true, render: (m) => pct(m.group_loyalty) },
];
const table = sortableTable($("table"), cols, [], { sortKey: "name", desc: false, pageSize: 100 });
groups.forEach((g) => $("group").insertAdjacentHTML("beforeend", '<option value="' + esc(g) + '">' + esc(g) + "</option>"));
const rows = () => {
  const q = $("q").value.trim().toLowerCase();
  return voting.filter((m) => (!$("group").value || m.group === $("group").value) && (!q || (m.name + " " + m.country).toLowerCase().includes(q)));
};
const refresh = () => {
  const r = rows();
  $("count").textContent = fmt(r.length) + " MEPs";
  table.update(r);
};
$("q").addEventListener("input", debounce(refresh));
$("group").addEventListener("change", refresh);
$("csv").addEventListener("click", () => csvDownload("votes-per-mep.csv", [{ key: "id", label: "EP id" }, ...cols], rows()));
$("source").innerHTML = "Source: " + sourceLink("https://howtheyvote.eu/", "HowTheyVote.eu") + " roll-call data, " + sourceLink(vs.license_url || "https://opendatacommons.org/licenses/odbl/1-0/", "ODbL 1.0") + (vs.fetched_at ? ", downloaded " + esc(vs.fetched_at.slice(0, 10)) : "") + ".";
refresh();
