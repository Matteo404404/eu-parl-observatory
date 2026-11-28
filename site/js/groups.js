import { esc, fmt, loadJson, setupPage, sortableTable } from "./page.js";
import { stackedBars } from "./charts.js";

setupPage();
const $ = (id) => document.getElementById(id);
const [curated, stats] = await Promise.all([loadJson("data/curated.json"), loadJson("data/stats.json").catch(() => ({}))]);
const sums = (curated.group_summaries || []).map((g) => (g.code === "?" ? { ...g, code: "No group recorded" } : g));
const href = (g) => "meps.html?group=" + encodeURIComponent(g);

sortableTable(
  $("summary"),
  [
    { key: "code", label: "Group", render: (g) => '<a href="' + href(g.code) + '">' + esc(g.code) + "</a>" },
    { key: "mep_count", label: "MEPs", num: true },
    { key: "documented", label: "With declaration data", num: true },
    { key: "with_outside_income", label: "Declaring outside income", num: true },
    { key: "link_total", label: "Organisation ties declared", num: true },
  ],
  sums,
  { sortKey: "mep_count" }
);

const FLOWS = [
  { key: "member_unpaid", label: "Unpaid role", color: "var(--accent)" },
  { key: "receives", label: "Receives money", color: "var(--series-2)" },
  { key: "advisory_paid", label: "Paid advisory role", color: "var(--series-3)" },
  { key: "meets", label: "Declared meeting", color: "var(--series-4)" },
].filter((f) => sums.some((g) => g.flows?.[f.key]));
$("flows").innerHTML = stackedBars(
  sums.map((g) => ({ label: g.code, href: href(g.code), values: g.flows || {} })),
  FLOWS,
  { title: "Organisation ties in MEP declarations, by group and type", sub: "Number of ties named in the financial declarations of each group’s members. Larger groups have more members and so more ties." }
);

const mx = curated.register_tag_matrix;
if (mx?.groups?.length) {
  const labels = { ...(stats.tag_labels || {}), ...(mx.tag_labels || {}), other: "Other / untagged" };
  const max = Math.max(1, ...mx.groups.flatMap((g) => mx.tags.map((t) => mx.cells[g]?.[t] || 0)));
  $("matrix").innerHTML =
    '<p class="meta">' + esc(mx.note || "") + ' Shading is proportional to the count.</p><div class="table-scroll"><table class="data-table heat"><thead><tr><th scope="col">Group</th>' +
    mx.tags.map((t) => '<th scope="col" class="num">' + esc(labels[t] || t) + "</th>").join("") +
    "</tr></thead><tbody>" +
    mx.groups
      .map(
        (g) =>
          '<tr><th scope="row"><a href="' + href(g) + '">' + esc(g) + "</a></th>" +
          mx.tags.map((t) => {
            const v = mx.cells[g]?.[t] || 0;
            return '<td class="cell" style="background:color-mix(in srgb, var(--accent) ' + Math.round((v / max) * 45) + '%, transparent)">' + (v ? fmt(v) : '<span class="meta">0</span>') + "</td>";
          }).join("") +
          "</tr>"
      )
      .join("") +
    "</tbody></table></div>";
}

const blocks = curated.groups || [];
$("about").innerHTML = blocks
  .map((b) => '<dl class="kv">' + (b.groups || []).filter((g) => sums.some((s) => s.code === g.code)).map((g) => '<dt><a href="' + href(g.code) + '">' + esc(g.code) + "</a></dt><dd>" + esc(g.name || "") + (g.summary?.trim() ? ". " + esc(g.summary.trim()) : "") + "</dd>").join("") + "</dl>")
  .join("");
