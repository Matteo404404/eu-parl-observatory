import { esc, fmt, eur, eurRange, loadJson, mepHref, orgHref, registerUrl, setupPage, sortableTable, csvDownload, sourceLink, safeUrl } from "./page.js";

setupPage();
const view = document.getElementById("view");
const topic = new URLSearchParams(location.search).get("t");
const FIELD = { name: "name", acronym: "acronym", goals: "stated goals", legislative: "EU files it follows", curated: "added by hand" };

if (!topic) await renderIndex();
else await renderTracker(topic);

async function renderIndex() {
  const data = await loadJson("data/trackers/index.json");
  view.innerHTML = `
    <div class="page-head">
      <span class="section-kicker">Trackers</span>
      <h1>Topic trackers</h1>
      <p class="page-lead">One page per topic, built the same way for every topic: the registered organisations whose own register entry mentions it, their declared money and staff, their meetings with the Commission, and members of the European Parliament tied to them by documented declarations.</p>
    </div>
    <div class="page-note">Every topic uses the same evidence standard and the same wording. An organisation appears because its own register text mentions the topic; that includes companies, associations, campaigners and critics alike, and says nothing about its position. Member ties are declarations only: an event paid by the organisation, or a line in the member’s declaration of interests naming it.</div>
    <div class="card-grid">${data.trackers
      .map(
        (t) => `<a class="page-card" href="trackers.html?t=${encodeURIComponent(t.id)}"><h3>${esc(t.title)}</h3><p>${fmt(t.organisations)} organisations · ${fmt(t.ec_meetings)} Commission meetings · ${fmt(t.members_tied)} ${t.members_tied === 1 ? "member" : "members"} with documented ties</p></a>`
      )
      .join("")}</div>`;
}

async function renderTracker(id) {
  let t;
  try {
    t = await loadJson(`data/trackers/${encodeURIComponent(id)}.json`);
  } catch {
    view.innerHTML = '<p class="meta">Unknown tracker. <a href="trackers.html">All trackers</a></p>';
    return;
  }
  document.title = `${t.title} tracker · EU Parl Observatory`;
  const tot = t.totals;
  const months = Object.entries(t.meetings_by_month || {});
  const max = Math.max(1, ...months.map(([, v]) => v));
  view.innerHTML = `
    <p><a href="trackers.html">← All trackers</a></p>
    <div class="page-head">
      <span class="section-kicker">Tracker</span>
      <h1>${esc(t.title)}</h1>
      <p class="page-lead">Registered organisations whose own entry in the EU Transparency Register mentions ${esc(t.terms)}.</p>
    </div>
    <div class="page-note">Inclusion means the organisation’s register text mentions the topic. It covers industry, associations, campaigners and critics alike and says nothing about anyone’s position. Money and staff are what each organisation declared for its latest closed financial year. Member ties are documented declarations only. Press reporting, when listed, is kept apart and not counted.</div>
    <div class="fact-row">
      <div class="fact"><strong>${fmt(tot.organisations)}</strong><span>organisations</span></div>
      <div class="fact"><strong>${esc(eurRange(tot.lobby_costs_range))}</strong><span>declared lobbying costs, sum of ranges</span></div>
      <div class="fact"><strong>${eur(tot.eu_grants_total)}</strong><span>EU grants declared</span></div>
      <div class="fact"><strong>${fmt(tot.staff_fte)}</strong><span>staff, full-time equivalent</span></div>
      <div class="fact"><strong>${fmt(tot.ep_accredited)}</strong><span>EP access passes</span></div>
      <div class="fact"><strong>${fmt(tot.ec_meetings)}</strong><span>Commission meetings</span></div>
      <div class="fact"><strong>${fmt(tot.members_tied)}</strong><span>MEPs with documented ties</span></div>
    </div>

    <section class="page-section">
      <h2>Organisations</h2>
      <p class="meta">“Why included” shows the register field and the words that matched. Figures are self-declared in the register.</p>
      <div class="page-toolbar"><input type="search" id="oq" placeholder="Search organisations" aria-label="Search organisations" /><button type="button" class="btn btn-ghost btn-sm" id="ocsv">Download CSV</button></div>
      <div id="orgs"></div>
    </section>

    <section class="page-section">
      <h2>Meetings with the European Commission</h2>
      <p class="meta">Meetings of Commissioners, their cabinets and directors-general with these organisations, by month. Source: Commission transparency log.</p>
      ${months.length ? `<div class="timeline-bars" role="img" aria-label="Meetings per month">${months.map(([m, v]) => `<span title="${esc(m)}: ${v}" style="height:${(100 * v) / max}%"></span>`).join("")}</div><div class="timeline-axis"><span>${esc(months[0][0])}</span><span>${esc(months[months.length - 1][0])}</span></div>` : '<p class="meta">No Commission meetings recorded.</p>'}
      <div class="page-toolbar"><input type="search" id="mq" placeholder="Search meeting subjects" aria-label="Search meeting subjects" /></div>
      <ul class="item-list" id="meetings"></ul>
    </section>

    <section class="page-section">
      <h2>Members with documented ties</h2>
      <p class="meta">Only declarations count: an event whose travel or stay the organisation paid, declared with the organisation’s register number, or a line in the member’s declaration of private interests that names the organisation and also gives its register number, its acronym, or a registered name no other organisation shares. Each tie shows the exact line, the PDF, and why the organisation is in this tracker, so a thin topic link is visible.</p>
      <div class="page-toolbar"><button type="button" class="btn btn-ghost btn-sm" id="tcsv">Download CSV</button></div>
      <div id="ties"></div>
    </section>

    <section class="page-section">
      <h2>Name matches, not confirmed</h2>
      <p class="meta">Declaration lines that contain an organisation’s name but cannot be tied to its register entry: another organisation has the same or a translated name, and the line gives neither a register number nor an acronym. They are not counted above.</p>
      <div id="unconfirmed"></div>
    </section>

    <section class="page-section">
      <h2>Reported elsewhere</h2>
      ${(t.reported_elsewhere || []).length ? `<ul class="item-list">${t.reported_elsewhere.map((r) => `<li><span class="label-reporting">Reporting</span> <strong>${esc(r.outlet)}</strong>, ${esc(r.date || "")}: ${safeUrl(r.url) ? `<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.title || r.url)}</a>` : esc(r.title || "")}<span class="meta">${esc(r.summary || "")}</span></li>`).join("")}</ul><p class="meta">Press reporting, listed for context. It is not part of the counts above.</p>` : '<p class="meta">No press investigations listed yet. Entries are added by hand, with outlet, date and link, only after the article has been read.</p>'}
    </section>

    <section class="page-section">
      <h2>Not covered yet</h2>
      <ul class="item-list">
        <li>Members’ meetings with these organisations: the Parliament’s meeting pages refuse automated requests, so they are not collected.</li>
        <li>Intergroups and friendship groups: no official membership list has been collected; nothing is inferred.</li>
        <li>Money over time: the register publishes only each organisation’s latest closed financial year.</li>
      </ul>
    </section>

    ${(t.excluded || []).length ? `<section class="page-section"><h2>Excluded by hand</h2><ul class="item-list">${t.excluded.map((e) => `<li><strong>${esc(e.name || e.register_id)}</strong><span class="meta">${esc(e.reason || "")}</span></li>`).join("")}</ul></section>` : ""}

    <section class="page-section">
      <h2>Sources</h2>
      <div class="source-chip-row">${sourceLink("https://transparency-register.europa.eu/", "EU Transparency Register")}${sourceLink("https://ec.europa.eu/transparency-initiative/meetings/", "Commission meetings log")}${sourceLink("https://www.europarl.europa.eu/meps/en/home", "MEP declarations")}</div>
      <p class="meta">Data built ${esc((t.generated_at || "").slice(0, 10))}. Download every dataset on the <a href="data.html">data page</a>.</p>
    </section>`;

  const orgCols = [
    { key: "name", label: "Organisation", render: (o) => `<a href="${orgHref(o.register_id)}">${esc(o.name)}</a>` },
    { key: "country", label: "Country" },
    {
      key: "why",
      label: "Why included",
      sort: (o) => (o.why[0] || {}).field,
      render: (o) => o.why.map((w) => `<span class="meta">${esc(FIELD[w.field] || w.field)}: <strong>${esc(w.term)}</strong>${w.excerpt && w.field !== "name" ? ` · “${esc(w.excerpt)}”` : ""}</span>`).join(""),
      csv: (o) => o.why.map((w) => `${w.field}: ${w.term}`).join(" | "),
    },
    { key: "lobby_costs", label: "Lobbying costs", num: true, sort: (o) => (o.lobby_costs ? o.lobby_costs[1] ?? o.lobby_costs[0] : null), render: (o) => esc(eurRange(o.lobby_costs)), csv: (o) => (o.lobby_costs || []).join("-") },
    { key: "eu_grants_total", label: "EU grants", num: true, render: (o) => (o.eu_grants_total ? eur(o.eu_grants_total) : "—") },
    { key: "staff_fte", label: "Staff (FTE)", num: true },
    { key: "ep_accredited", label: "EP passes", num: true },
    { key: "ec_meetings", label: "Commission meetings", num: true },
    { key: "register_id", label: "Register", render: (o) => sourceLink(registerUrl(o.register_id), "Entry"), csv: (o) => registerUrl(o.register_id) },
  ];
  const orgTable = sortableTable(document.getElementById("orgs"), orgCols, t.organisations, { sortKey: "ec_meetings" });
  const oq = document.getElementById("oq");
  const orgFiltered = () => {
    const s = oq.value.trim().toLowerCase();
    return t.organisations.filter((o) => !s || `${o.name} ${o.country}`.toLowerCase().includes(s));
  };
  oq.addEventListener("input", () => orgTable.update(orgFiltered()));
  document.getElementById("ocsv").addEventListener("click", () => csvDownload(`tracker-${t.id}-organisations.csv`, orgCols, orgFiltered()));

  const mq = document.getElementById("mq");
  const paintMeetings = () => {
    const s = mq.value.trim().toLowerCase();
    const rows = t.recent_meetings.filter((m) => !s || `${m.subject} ${m.organisation} ${m.cabinet}`.toLowerCase().includes(s)).slice(0, 60);
    document.getElementById("meetings").innerHTML = rows
      .map((m) => `<li><strong>${esc(m.date || "")}</strong> · ${esc(m.subject)}<span class="meta"><a href="${orgHref(m.register_id)}">${esc(m.organisation)}</a> · ${esc(m.cabinet || "")}</span></li>`)
      .join("") || '<li class="meta">No meeting matches.</li>';
  };
  mq.addEventListener("input", paintMeetings);
  paintMeetings();

  const tieCols = [
    { key: "name", label: "MEP", render: (x) => `<a href="${mepHref(x.mep_id)}">${esc(x.name)}</a>` },
    { key: "group", label: "Group" },
    { key: "kind", label: "Documented item" },
    { key: "organisation", label: "Organisation", render: (x) => `<a href="${orgHref(x.register_id)}">${esc(x.organisation)}</a>` },
    { key: "date", label: "Date" },
    { key: "source_line", label: "Exact source line", render: (x) => `<span class="source-line">${esc(x.source_line || "")}</span>` },
    { key: "basis", label: "How it is tied" },
    {
      key: "org_why",
      label: "Why the organisation is in this tracker",
      sort: (x) => x.org_why?.field,
      render: (x) => (x.org_why ? `<span class="meta">${esc(FIELD[x.org_why.field] || x.org_why.field)}: <strong>${esc(x.org_why.term)}</strong>${x.org_why.excerpt && x.org_why.field !== "name" ? ` · “${esc(x.org_why.excerpt)}”` : ""}</span>` : "—"),
      csv: (x) => (x.org_why ? `${x.org_why.field}: ${x.org_why.term} | ${x.org_why.excerpt || ""}` : ""),
    },
    { key: "source_url", label: "Source", render: (x) => sourceLink(x.source_url, "PDF"), csv: (x) => x.source_url },
  ];
  sortableTable(document.getElementById("ties"), tieCols, t.member_ties, { sortKey: "name", desc: false, empty: "No member has a documented tie to these organisations in the collected declarations." });
  sortableTable(document.getElementById("unconfirmed"), tieCols, t.unconfirmed_name_matches || [], { sortKey: "name", desc: false, empty: "None." });
  document.getElementById("tcsv").addEventListener("click", () => csvDownload(`tracker-${t.id}-member-ties.csv`, tieCols, t.member_ties));
}
