import { esc, fmt, eur, loadJson, setupPage, sortableTable, sourceLink, csvDownload } from "./page.js";
import { bars, stackedBars } from "./charts.js";

setupPage();
const $ = (id) => document.getElementById(id);
const [appf, curated, analytics] = await Promise.all([
  loadJson("data/appf_funding.json").catch(() => null),
  loadJson("data/curated.json").catch(() => ({})),
  loadJson("data/analytics.json").catch(() => null),
]);

// Europarty funding (APPF)
const years = (appf?.years || []).map(String);
if (years.length) {
  years.forEach((y) => $("appf-year").insertAdjacentHTML("beforeend", '<option value="' + y + '">' + y + "</option>"));
  $("appf-year").value = years[years.length - 1];
  const donorCols = [
    { key: "party", label: "Party" },
    { key: "name", label: "Contributor or donor" },
    { key: "country", label: "Country" },
    { key: "kind", label: "Type" },
    { key: "amount_eur", label: "Amount", num: true, render: (d) => eur(d.amount_eur) },
  ];
  const donors = sortableTable($("appf-donors"), donorCols, [], { sortKey: "amount_eur", pageSize: 20 });
  const paint = () => {
    const y = $("appf-year").value;
    const bucket = appf.by_year[y] || {};
    const rows = (bucket.summary || [])
      .map((r) => ({
        label: r.abbreviation || r.party || "",
        values: {
          legal: (r.contributions_legal_persons_eur || 0) + (r.donations_legal_persons_eur || 0),
          natural: (r.contributions_natural_persons_eur || 0) + (r.donations_natural_persons_eur || 0),
        },
      }))
      .filter((r) => r.values.legal + r.values.natural > 0)
      .sort((a, b) => b.values.legal + b.values.natural - (a.values.legal + a.values.natural));
    $("appf-chart").innerHTML = stackedBars(
      rows,
      [
        { key: "legal", label: "From legal persons (companies, associations)", color: "var(--accent)" },
        { key: "natural", label: "From natural persons", color: "var(--series-2)" },
      ],
      { title: "Contributions and donations received in " + y + ", by europarty", sub: "Euro, as published by the APPF. Public funding from the EU budget is not included.", format: eur }
    );
    donors.update(bucket.top_donors || []);
    $("appf-source").innerHTML = "Source: " + sourceLink(appf.source_url, "APPF, donations and contributions") + (bucket.fetched_at ? ", file downloaded " + esc(bucket.fetched_at.slice(0, 10)) : "") + ".";
  };
  $("appf-year").addEventListener("change", paint);
  $("appf-csv").addEventListener("click", () => csvDownload("appf-" + $("appf-year").value + "-contributors.csv", donorCols, appf.by_year[$("appf-year").value]?.top_donors || []));
  paint();
} else $("appf").innerHTML = '<p class="meta">No APPF data in this build.</p>';

// MEP outside income and ties
const inc = analytics?.income_buckets || {};
const flows = analytics?.flow_totals || {};
const flowLabels = analytics?.flow_labels || {};
$("mep-money").innerHTML =
  '<div class="two-col"><section>' +
  bars(
    [
      { label: "None declared", value: inc.none || 0 },
      { label: "Under €10,000", value: inc.under_10k || 0 },
      { label: "€10,000 to €50,000", value: inc["10k_50k"] || 0 },
      { label: "Over €50,000", value: inc.over_50k || 0 },
    ],
    { title: "MEPs by declared outside income", sub: "Number of MEPs per band of the highest yearly outside income in their financial declarations (Where’s My MEP and EP data)." }
  ) +
  "</section><section>" +
  bars(
    Object.entries(flows).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ label: flowLabels[k] || k, value: n })),
    { title: "Ties in MEP declarations, by type", sub: "Number of organisation ties named in all MEPs’ financial declarations. Most are unpaid memberships." }
  ) +
  '</section></div><p class="meta">Per-member figures with the exact declaration lines are on the <a href="interests.html">declared interests</a> page and each MEP’s profile.</p>';

// Official budgets and register figures
const official = curated.funding_official || [];
sortableTable(
  $("official"),
  [
    { key: "label", label: "What", wide: true },
    { key: "amount", label: "Amount", num: true },
    { key: "detail", label: "Detail", wide: true },
    { key: "source_url", label: "Source", render: (f) => sourceLink(f.source_url, f.source_label || "Source") },
  ],
  official,
  { sortKey: "label", desc: false, empty: "No figures in this build." }
);
const refs = curated.funding_press || [];
$("lookups").innerHTML = refs.length
  ? '<ul class="item-list">' + refs.map((f) => "<li><strong>" + esc(f.label) + "</strong>" + '<span class="meta">' + esc(f.detail || "") + "</span>" + (f.links || []).map((l) => sourceLink(l.url, l.label)).join(" · ") + "</li>").join("") + "</ul>"
  : '<p class="meta">None.</p>';
