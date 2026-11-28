import { esc, fmt, loadJson, setupPage, sortableTable, sourceLink, hostsDown, host } from "./page.js";

setupPage();
const [cat, ext, curated, down] = await Promise.all([
  loadJson("data/catalog.json"),
  loadJson("data/external_sources.json").catch(() => ({})),
  loadJson("data/curated.json").catch(() => ({})),
  hostsDown(),
]);
const size = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " kB");
const cols = [
  { key: "path", label: "File", render: (e) => (e.path.endsWith("/") ? "<code>" + esc(e.path) + "</code> (" + fmt(e.files) + " files)" : '<a href="' + esc(e.path) + '" download>' + esc(e.path.replace(/^data\//, "")) + "</a>") },
  { key: "title", label: "Contents", wide: true, render: (e) => esc(e.title || "Site support file") },
  { key: "source", label: "Source and terms", wide: true, render: (e) => esc(e.source || "") },
  { key: "bytes", label: "Size", num: true, render: (e) => size(e.bytes) },
];
sortableTable(document.getElementById("csv"), cols, cat.entries.filter((e) => e.path.startsWith("data/csv/")), { sortKey: "path", desc: false });
sortableTable(document.getElementById("json"), cols, cat.entries.filter((e) => !e.path.startsWith("data/csv/")), { sortKey: "path", desc: false });

const S = [
  ["EU Transparency Register", "https://transparency-register.europa.eu/", "Organisations, declared lobbying costs, staff, EP passes, clients and grants (open data XML)."],
  ["European Parliament: MEP pages", "https://www.europarl.europa.eu/meps/en/home", "Member profiles, declarations of private interests, attendance declarations, assistants."],
  ["European Parliament Open Data", "https://data.europarl.europa.eu/", "MEP roster and conflict-of-interest declarations with their PDFs."],
  ["European Commission meetings log", "https://ec.europa.eu/transparencyinitiative/meetings/", "Meetings of Commissioners, cabinets and directors-general with interest representatives."],
  ["Authority for European Political Parties and Foundations (APPF)", "https://www.appf.europa.eu/en/donations-and-contributions", "Contributions and donations to europarties, 2020 to 2024 in this build."],
  ["Where’s My MEP", "https://www.wheresmymep.eu/", "Financial declarations summarised per MEP (third-party aggregator)."],
  ["HowTheyVote.eu", "https://howtheyvote.eu/", "Roll-call votes of the 10th term (ODbL 1.0)."],
  ["Legislative Observatory (OEIL)", "https://oeil.europarl.europa.eu/oeil/en/search", "Official procedure files, linked from each legislative file."],
  ["Parltrack", ext.parltrack?.url || "https://parltrack.eu/", "Assistants per MEP (ODbL 1.0)."],
  ["OpenSanctions", "https://www.opensanctions.org/", "Politically exposed person entries matched to MEPs."],
];
document.getElementById("sources-list").innerHTML =
  '<div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">Source</th><th scope="col">What this site takes from it</th></tr></thead><tbody>' +
  S.map(([name, url, what]) => {
    const d = down[host(url)];
    return "<tr><td>" + sourceLink(url, name) + (d ? '<span class="meta"> · unreachable when links were checked on ' + esc(d.checked_at || "") + "</span>" : "") + "</td><td>" + esc(what) + "</td></tr>";
  }).join("") +
  (curated.sources_institutional || []).map((s) => "<tr><td>" + sourceLink(s.url, s.title) + "</td><td>" + esc(s.note || "") + "</td></tr>").join("") +
  "</tbody></table></div>" +
  (ext.epdb ? '<p class="meta">EPDB (European Parliament vote research database) is checked as a status probe only; it was not reachable' + (ext.epdb.checked_at ? " on " + esc(ext.epdb.checked_at.slice(0, 10)) : "") + " and no data from it is used.</p>" : "");
