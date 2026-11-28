import { esc, fmt, loadJson, orgHref, setupPage, csvDownload, sourceLink } from "./page.js";

setupPage();
const data = await loadJson("data/commission_meetings.json");
const rows = data.rows.map(([date, subject, cab, location, orgs]) => ({ date, subject, cabinet: data.cabinets[cab] || "", location, orgs }));
const q = document.getElementById("q");
const cab = document.getElementById("cab");
data.cabinets.forEach((c) => cab.insertAdjacentHTML("beforeend", `<option>${esc(c)}</option>`));
document.getElementById("src").innerHTML = `Source: ${sourceLink(data.source_url, "Commission transparency log")} · fetched ${esc((data.fetched_at || "").slice(0, 10))}`;
let shown = 50;

const filtered = () => {
  const s = q.value.trim().toLowerCase();
  return rows.filter(
    (r) => (!cab.value || r.cabinet === cab.value) && (!s || `${r.subject} ${r.orgs.map((o) => o[0]).join(" ")}`.toLowerCase().includes(s))
  );
};

function paint() {
  const f = filtered();
  document.getElementById("count").textContent = `${fmt(f.length)} of ${fmt(rows.length)} meetings`;
  const months = {};
  f.forEach((r) => (months[(r.date || "").slice(0, 7)] = (months[(r.date || "").slice(0, 7)] || 0) + 1));
  const keys = Object.keys(months).filter(Boolean).sort();
  const max = Math.max(1, ...keys.map((k) => months[k]));
  document.getElementById("bars").innerHTML = keys.map((k) => `<span title="${esc(k)}: ${months[k]}" style="height:${(100 * months[k]) / max}%"></span>`).join("");
  document.getElementById("axis").innerHTML = keys.length ? `<span>${esc(keys[0])}</span><span>${esc(keys[keys.length - 1])}</span>` : "";
  document.getElementById("list").innerHTML =
    f
      .slice(0, shown)
      .map((r) => {
        const orgs = r.orgs.map(([n, id]) => (id ? `<a href="${orgHref(id)}">${esc(n)}</a>` : esc(n))).join(", ");
        return `<li><strong>${esc(r.date || "")}</strong> · ${esc(r.subject)}<span class="meta">${esc(r.cabinet)}${r.location ? ` · ${esc(r.location)}` : ""}${orgs ? ` · ${orgs}` : ""}</span></li>`;
      })
      .join("") || '<li class="meta">No meeting matches.</li>';
  document.getElementById("more").hidden = f.length <= shown;
}

const reset = () => {
  shown = 50;
  paint();
};
q.addEventListener("input", reset);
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
      { key: "cabinet", label: "Cabinet" },
      { key: "location", label: "Location" },
      { key: "orgs", label: "Organisations", csv: (r) => r.orgs.map((o) => o[0]) },
      { key: "ids", label: "Register ids", csv: (r) => r.orgs.map((o) => o[1]).filter(Boolean) },
    ],
    filtered()
  )
);
paint();
