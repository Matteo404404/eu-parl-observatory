import { esc, fmt, loadJson, orgHref, param, setParams, setupPage, csvDownload, sourceLink, debounce } from "./page.js";
import { monthColumns, bars } from "./charts.js";

setupPage();
const [data, summary] = await Promise.all([loadJson("data/commission_meetings.json"), loadJson("data/ec_meetings_summary.json").catch(() => null)]);
const decode = (s) => {
  const t = document.createElement("textarea");
  t.innerHTML = s || "";
  return t.value;
};
const rows = data.rows.map(([date, subject, cab, location, orgs]) => ({ date, subject, cabinet: data.cabinets[cab] || "", location, orgs }));
const q = document.getElementById("q");
const cab = document.getElementById("cab");
data.cabinets.forEach((c) => cab.insertAdjacentHTML("beforeend", '<option value="' + esc(c) + '">' + esc(decode(c)) + "</option>"));
q.value = param("q");
cab.value = param("cabinet");
document.getElementById("src").innerHTML = "Source: " + sourceLink(data.source_url, "Commission transparency log") + ", downloaded " + esc((data.fetched_at || "").slice(0, 10)) + ".";
if (summary?.by_cabinet?.length)
  document.getElementById("cabinets").innerHTML = bars(
    summary.by_cabinet.slice(0, 20).map((c) => ({ label: decode(c.cabinet).replace(/^Cabinet of (Commissioner )?/, ""), value: c.meeting_count, href: "meetings.html?cabinet=" + encodeURIComponent(c.cabinet) })),
    { title: "Meetings per Commissioner’s cabinet", sub: "Number of meetings with interest representatives logged by each cabinet. Select one to list its meetings." }
  );
let shown = 50;

const filtered = () => {
  const s = q.value.trim().toLowerCase();
  return rows.filter((r) => (!cab.value || r.cabinet === cab.value) && (!s || (r.subject + " " + r.orgs.map((o) => o[0]).join(" ")).toLowerCase().includes(s)));
};

function paint() {
  const f = filtered();
  setParams({ q: q.value.trim(), cabinet: cab.value });
  document.getElementById("count").textContent = fmt(f.length) + " of " + fmt(rows.length) + " meetings";
  const months = {};
  f.forEach((r) => {
    const k = (r.date || "").slice(0, 7);
    if (k) months[k] = (months[k] || 0) + 1;
  });
  document.getElementById("chart").innerHTML = monthColumns(months, { title: "Meetings per month" + (q.value || cab.value ? ", matching the filters" : ""), sub: "Number of meetings by meeting date.", what: "meetings" });
  document.getElementById("list").innerHTML =
    f
      .slice(0, shown)
      .map((r) => {
        const orgs = r.orgs.map(([n, id]) => (id ? '<a href="' + orgHref(id) + '">' + esc(n) + "</a>" : esc(n))).join(", ");
        return "<li><strong>" + esc(r.date || "") + "</strong> · " + esc(r.subject) + '<span class="meta">' + esc(decode(r.cabinet)) + (r.location ? " · " + esc(r.location) : "") + (orgs ? " · " + orgs : "") + "</span></li>";
      })
      .join("") || '<li class="meta">No meeting matches.</li>';
  document.getElementById("more").hidden = f.length <= shown;
}

const reset = () => {
  shown = 50;
  paint();
};
q.addEventListener("input", debounce(reset, 200));
cab.addEventListener("change", reset);
document.getElementById("more").addEventListener("click", () => {
  shown += 100;
  paint();
});
document.getElementById("csv").addEventListener("click", () =>
  csvDownload(
    "commission-meetings.csv",
    [
      { key: "date", label: "Date" },
      { key: "subject", label: "Subject" },
      { key: "cabinet", label: "Cabinet", csv: (r) => decode(r.cabinet) },
      { key: "location", label: "Location" },
      { key: "orgs", label: "Organisations", csv: (r) => r.orgs.map((o) => o[0]) },
      { key: "ids", label: "Register ids", csv: (r) => r.orgs.map((o) => o[1]).filter(Boolean) },
    ],
    filtered()
  )
);
paint();
