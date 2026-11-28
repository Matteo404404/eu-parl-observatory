import { esc, fmt, eur, pct, loadJson, param, setupPage, setTitle, pageHead, sourceLink, sources, orgHref, fileHref, oeilUrl, errorBox, hostsDown, host } from "./page.js";

setupPage();
const view = document.getElementById("view");
const id = param("id");

const FLOW_LABELS = {
  receives: "Receives money",
  member_paid: "Paid role",
  advisory_paid: "Paid advisory role",
  meets: "Meeting",
  member_unpaid: "Unpaid role",
  gifted: "Gift",
  funded_trip: "Funded trip",
};
const FLOW_ORDER = ["receives", "member_paid", "advisory_paid", "meets", "member_unpaid"];
const EVIDENCE = { documented: "Curated, with sources", register: "Register declaration", accredited: "EP accreditation", aggregated: "Member's declaration", unknown: "Other" };
const DPI_SECTIONS = [
  ["paid_outside_activities", "Paid activities alongside the mandate"],
  ["memberships_and_other_activities", "Board memberships and other outside activities"],
  ["holdings", "Holdings in companies or partnerships"],
  ["third_party_support", "Support from third parties (staff, money, material)"],
  ["other_interests", "Other interests"],
  ["previous_occupations", "Occupations in the three years before taking office"],
  ["additional_information", "Additional information"],
];
const PERIOD = { monthly: "per month", yearly: "per year", one_off: "one-off", per_session: "per session" };
const POSITION = { FOR: "voted for", AGAINST: "voted against", ABSTENTION: "abstained", DID_NOT_VOTE: "did not vote" };

if (!id) {
  location.replace("meps.html");
} else {
  try {
    const [m, orgIndex, down] = await Promise.all([
      loadJson("data/mep/" + encodeURIComponent(id) + ".json"),
      loadJson("data/org_mep_index.json").catch(() => null),
      hostsDown(),
    ]);
    render(m, orgIndex, down);
  } catch (err) {
    setTitle("MEP not found");
    view.innerHTML = pageHead({ title: "MEP not found", lead: 'No profile with id ' + esc(id) + ' in this build. <a href="meps.html">Browse all MEPs</a>.' });
  }
}

function cap(s) {
  const t = String(s || "").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "—";
}

function normName(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}

function render(m, orgIndex, down) {
  setTitle(m.name);
  const conflicts = m.conflicts || [];
  const links = m.lobby_links || [];
  const dpi = m.interests;
  const v = m.voting;
  const listed = v ? (v.votes_cast || 0) + (v.did_not_vote || 0) : 0;
  const assistants = m.assistants ? m.assistants.groups.reduce((a, g) => a + g.names.length, 0) : 0;
  const tabs = [
    ["overview", "Overview", null],
    ["interests", "Declared interests", dpi ? dpi.outside_roles + dpi.holdings + dpi.third_party_support + dpi.paid_events : null],
    ["conflicts", "Conflict declarations", m.conflict_count ?? conflicts.length],
    ["files", "Files and votes", (m.declared_file_votes || []).length],
    ["organisations", "Organisations", links.length],
    ["income", "Outside activities", (m.outside_activities || []).length],
    ["meetings", "Meetings", m.ep_meetings?.collected ? m.ep_meetings.count : null],
    ["assistants", "Assistants", m.assistants ? assistants : null],
  ];
  const saved = new Set(JSON.parse(localStorage.getItem("euparl_saved") || "[]"));
  const epAssistants = m.declarations_url ? m.declarations_url.replace(/\/declarations$/, "/assistants") : "";
  view.innerHTML =
    pageHead({
      crumb: '<a href="meps.html">← All MEPs</a>',
      kicker: "Member of the European Parliament, 10th term",
      title: m.name,
      lead: esc([m.political_group, m.country, m.national_party].filter(Boolean).join(" · ")) + (m.mandate_active === false ? ' · <strong>mandate ended' + (m.mandate_ended ? " " + esc(m.mandate_ended) : "") + "</strong>" : ""),
      source: "Official pages: " + [sourceLink(m.profile_url, "EP profile"), sourceLink(m.declarations_url, "EP declarations")].filter(Boolean).join(" · "),
    }) +
    '<p><button type="button" class="btn btn-sm" id="save" aria-pressed="' + saved.has(String(m.id)) + '">' + (saved.has(String(m.id)) ? "Saved" : "Save to my list") + '</button> <button type="button" class="btn btn-sm" id="copy">Copy link</button> <a class="btn btn-sm" href="compare.html?a=' + encodeURIComponent(m.id) + '">Compare with another MEP</a></p>' +
    '<div class="fact-row">' +
    fact(dpi?.annual_outside_income_eur ? eur(dpi.annual_outside_income_eur) : "€0", "declared outside income per year (euro amounts stated monthly or yearly)") +
    fact(fmt(dpi ? dpi.outside_roles : (m.outside_activities || []).length), "outside roles declared") +
    fact(fmt(m.conflict_count ?? conflicts.length), "conflict-of-interest declarations filed") +
    fact(fmt(conflicts.filter((c) => c.awareness_of_conflict).length), "of them stating a conflict") +
    (listed ? fact(pct(v.turnout), "roll-call turnout this term") : "") +
    "</div>" +
    '<nav class="tabs" role="tablist" aria-label="Profile sections">' +
    tabs.map(([t, label, n]) => '<a role="tab" href="#' + t + '" id="tab-' + t + '" aria-controls="pane-' + t + '">' + esc(label) + (n != null ? '<span class="count">' + fmt(n) + "</span>" : "") + "</a>").join("") +
    "</nav>" +
    pane("overview", overview(m, listed)) +
    pane("interests", interestsPane(m)) +
    pane("conflicts", conflictsPane(conflicts)) +
    pane("files", filesPane(m)) +
    pane("organisations", orgsPane(links, orgIndex)) +
    pane("income", incomePane(m)) +
    pane("meetings", meetingsPane(m)) +
    pane("assistants", assistantsPane(m, epAssistants, down));

  const show = () => {
    const want = location.hash.slice(1);
    const tab = tabs.some(([t]) => t === want) ? want : "overview";
    tabs.forEach(([t]) => {
      document.getElementById("pane-" + t).hidden = t !== tab;
      document.getElementById("tab-" + t).setAttribute("aria-selected", String(t === tab));
    });
  };
  window.addEventListener("hashchange", show);
  show();

  document.getElementById("save").addEventListener("click", (e) => {
    const sid = String(m.id);
    saved.has(sid) ? saved.delete(sid) : saved.add(sid);
    localStorage.setItem("euparl_saved", JSON.stringify([...saved]));
    e.target.setAttribute("aria-pressed", String(saved.has(sid)));
    e.target.textContent = saved.has(sid) ? "Saved" : "Save to my list";
  });
  document.getElementById("copy").addEventListener("click", (e) => {
    navigator.clipboard?.writeText(location.href.split("#")[0]).then(() => (e.target.textContent = "Link copied"));
  });
}

function fact(value, label) {
  return '<div class="fact"><strong>' + value + "</strong><span>" + esc(label) + "</span></div>";
}
function pane(t, html) {
  return '<section role="tabpanel" id="pane-' + t + '" aria-labelledby="tab-' + t + '" hidden>' + html + "</section>";
}

function overview(m, listed) {
  const v = m.voting;
  const ext = m.external_links || {};
  const epf = m.europarty_funding;
  const os = m.opensanctions;
  const osId = os?.id || os?.opensanctions_id;
  const rows = [];
  if ((m.committees || []).length) rows.push(["Committees", esc(m.committees.join(", "))]);
  if (listed)
    rows.push([
      "Roll-call votes since " + esc(v.since || "2024-07-16"),
      "Voted in " + fmt(v.votes_cast) + " of " + fmt(listed) + " (" + pct(v.turnout) + "). " +
        (v.group_loyalty != null ? "Voted with the group majority in " + fmt(v.with_group) + " of " + fmt(v.with_group + v.against_group) + " (" + pct(v.group_loyalty) + ")." : "No group majority to compare (non-attached member)."),
    ]);
  if (epf) rows.push(["Europarty funding (APPF " + esc(epf.financial_year || "") + ")", esc(epf.party || epf.abbreviation || "") + ": contributions from legal persons " + eur(epf.contributions_legal_persons_eur || 0)]);
  if (osId) rows.push(["OpenSanctions", "Listed as a politically exposed person, as every MEP is by office. " + sourceLink("https://www.opensanctions.org/entities/" + encodeURIComponent(osId) + "/", "OpenSanctions entry")]);
  return (
    (rows.length ? '<dl class="kv">' + rows.map(([k, val]) => "<dt>" + k + "</dt><dd>" + val + "</dd>").join("") + "</dl>" : "") +
    (listed ? '<p class="meta">Turnout counts for, against and abstain as voting; "did not vote" can mean absent or present without voting. Voting against one’s group is normal parliamentary work. Source: HowTheyVote.eu (ODbL). ' + sourceLink(ext.howtheyvote, "This member on HowTheyVote") + "</p>" : "") +
    ((m.money_at_a_glance || []).length ? "<h3>Summary of the declarations</h3><ul class=\"plain-list\">" + m.money_at_a_glance.map((l) => "<li>" + esc(l) + "</li>").join("") + "</ul>" : "") +
    (m.summary ? '<p class="meta">' + esc(m.summary) + "</p>" : "") +
    "<h3>Sources for this profile</h3>" +
    sources([sourceLink(m.profile_url, "EP profile"), sourceLink(m.declarations_url, "EP declarations page"), ...(m.sources || []).filter((s) => s.url !== m.profile_url).map((s) => sourceLink(s.url, s.title))])
  );
}

function interestsPane(m) {
  const s = m.interests;
  if (!s) return '<p class="meta">No readable declaration of private interests for this MEP.</p>' + sources([sourceLink(m.declarations_url, "EP declarations page")]);
  const item = (it) => {
    const money = it.amount != null ? " <strong>" + esc(fmt(it.amount)) + " " + esc(it.currency || "") + "</strong> " + esc(PERIOD[it.period] || "") : it.unpaid ? ' <span class="meta">unpaid</span>' : "";
    return "<li>" + esc(it.text || "") + money + '<span class="source-line">Source line: ' + esc(it.source_line || "") + "</span></li>";
  };
  const sections = DPI_SECTIONS.filter(([k]) => (s.sections?.[k] || []).length)
    .map(([k, label]) => "<h3>" + esc(label) + '</h3><ul class="item-list">' + s.sections[k].map(item).join("") + "</ul>")
    .join("");
  const events = (s.attendance || [])
    .map((a) => {
      const who = (a.third_parties || []).map((t) => '<a href="' + orgHref(t.register_id) + '">' + esc(t.name || t.register_id) + "</a>").join(", ");
      const when = a.attended_from ? a.attended_from + (a.attended_to && a.attended_to !== a.attended_from ? " to " + a.attended_to : "") : "dates in the PDF";
      return "<li>" + esc(when) + (who ? " · paid by " + who : " · the third party is named in the PDF only") + " " + sourceLink(a.pdf_url, "Attendance declaration (PDF)") + "</li>";
    })
    .join("");
  return (
    '<p class="meta">The member’s own declaration of private interests' + (s.declared_on ? ", dated " + esc(s.declared_on) : "") + (s.is_latest_filed === false ? " (the newest filed version has no readable text, so the previous one is shown)" : "") + ". Each item shows the exact line it was read from. " + sourceLink(s.dpi_url, "Declaration of private interests (PDF)") + "</p>" +
    (sections || '<p class="meta">The declaration lists no outside activities.</p>') +
    (events ? '<h3>Events attended with travel or stay paid by a third party</h3><p class="meta">An organisation is named only when the declaration gives its Transparency Register number.</p><ul class="item-list">' + events + "</ul>" : "") +
    '<p class="meta"><a href="interests.html">Compare declared interests of all MEPs</a></p>'
  );
}

function conflictsPane(conflicts) {
  if (!conflicts.length) return '<p class="meta">No conflict-of-interest declaration on record for this MEP.</p>';
  const rows = conflicts
    .map((c) => {
      const oeil = oeilUrl(c.procedure);
      return (
        '<tr><td class="nowrap">' + esc(c.date || "—") + "</td><td>" + esc(cap(c.role)) + '</td><td>' +
        (c.procedure ? '<a href="' + fileHref(c.procedure) + '">' + esc(c.procedure) + "</a>" + (oeil ? " " + sourceLink(oeil, "Legislative Observatory") : "") : '<span class="meta">no legislative file</span>') +
        '</td><td class="yes">' + (c.awareness_of_conflict ? "Yes" : "No") + "</td><td>" + sourceLink(c.source_url, "Declaration (PDF)") +
        (c.pdf_excerpt ? '<details class="excerpt"><summary>Text of the declaration</summary><pre>' + esc(c.pdf_excerpt) + "</pre></details>" : "") +
        "</td></tr>"
      );
    })
    .join("");
  return (
    '<p class="meta">Before taking a role on a file, such as rapporteur or shadow rapporteur, a member files a declaration stating whether they are aware of a conflict of interest. "Yes" means the member declared one; the declaration is the member’s own statement. Source: European Parliament Open Data.</p>' +
    '<div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">Date</th><th scope="col">Role</th><th scope="col">Legislative file</th><th scope="col">Declared a conflict</th><th scope="col">Source</th></tr></thead><tbody>' + rows + "</tbody></table></div>"
  );
}

function filesPane(m) {
  const rows = m.declared_file_votes || [];
  if (!rows.length) return '<p class="meta">No conflict-of-interest declaration of this MEP is tied to a legislative file.</p>';
  return (
    '<p class="meta">What the member declared for each file and how the member voted in its main roll-call votes afterwards. These are two documented facts side by side, not cause and effect.</p><ul class="item-list">' +
    rows
      .map((r) => {
        const votes = (r.votes || []).length
          ? r.votes.map((v) => '<span class="meta">' + esc(v.date) + " · " + esc(v.title) + ": <strong>" + esc(POSITION[v.position] || "no record") + "</strong> " + sourceLink(v.url, "Vote record") + "</span>").join("")
          : '<span class="meta">No main roll-call vote on this file after the declaration in the vote data' + (r.earlier_votes ? " (" + r.earlier_votes + " earlier vote" + (r.earlier_votes > 1 ? "s" : "") + " not paired)" : "") + ".</span>";
        return '<li><a href="' + fileHref(r.procedure) + '">' + esc(r.reference || r.procedure) + "</a> " + esc(r.title || "(title not in the vote data)") + '<span class="meta">Declared ' + esc(r.declared_on || "") + " as " + esc(r.role || "") + ": " + (r.aware ? "declared a conflict" : "no conflict declared") + " · " + sourceLink(r.source_url, "Declaration (PDF)") + "</span>" + votes + "</li>";
      })
      .join("") +
    "</ul>"
  );
}

function orgsPane(links, orgIndex) {
  if (!links.length) return '<p class="meta">No organisation is named in this member’s collected financial declarations.</p>';
  const byName = orgIndex?.by_norm_name || {};
  const rows = [...links]
    .sort((a, b) => FLOW_ORDER.indexOf(a.flow) - FLOW_ORDER.indexOf(b.flow))
    .map((l) => {
      const reg = byName[normName(l.organization)];
      return (
        "<tr><td>" + (reg?.register_id ? '<a href="' + orgHref(reg.register_id) + '">' + esc(l.organization) + "</a>" : esc(l.organization)) + "</td><td>" + esc(FLOW_LABELS[l.flow] || l.flow || "") + "</td><td>" +
        esc(l.plain_label || "") + (l.amount ? " · " + eur(l.amount) : "") + (l.date ? " · " + esc(l.date) : "") + "</td><td>" + esc(EVIDENCE[l.evidence_level] || l.evidence_level || "") + "</td><td>" + sourceLink(l.source_url, l.source_title || "Source") + "</td></tr>"
      );
    })
    .join("");
  return (
    '<p class="meta">Organisations named in the member’s declarations, by type of tie. A name links to its register page on this site only when it matches a Transparency Register entry exactly. A declared role is a documented fact, not a finding of wrongdoing.</p>' +
    '<div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">Organisation</th><th scope="col">Tie</th><th scope="col">As declared</th><th scope="col">Evidence</th><th scope="col">Source</th></tr></thead><tbody>' + rows + "</tbody></table></div>"
  );
}

function incomePane(m) {
  const acts = m.outside_activities || [];
  if (!acts.length) return '<p class="meta">No outside activity rows for this MEP in the collected financial data. See the <a href="#interests">declared interests</a> tab for the member’s own declaration.</p>';
  return (
    '<p class="meta">Outside activities as summarised from the member’s financial declarations (Where’s My MEP and EP declarations).</p><ul class="item-list">' +
    acts.map((a) => "<li><strong>" + esc(a.role || "Role") + '</strong><span class="meta">' + esc(FLOW_LABELS[a.flow] || a.flow || "") + (a.income_eur ? " · " + eur(a.income_eur) : "") + "</span></li>").join("") +
    "</ul>"
  );
}

function meetingsPane(m) {
  const em = m.ep_meetings || {};
  const epPage = m.declarations_url ? m.declarations_url.replace(/\/declarations$/, "/meetings/past") : "https://www.europarl.europa.eu/meps/en/" + m.id + "/meetings/past";
  if (!em.collected)
    return '<p class="meta">Meetings with interest representatives are not collected yet: the Parliament’s pages refuse automated requests. The Parliament publishes them on the member’s own page.</p>' + sources([sourceLink(epPage, "EP page: past meetings")]);
  if (!em.count) return '<p class="meta">The Parliament’s page listed no declared meetings when it was read' + (em.fetched_at ? " (" + esc(em.fetched_at.slice(0, 10)) + ")" : "") + ".</p>" + sources([sourceLink(em.source_url || epPage, "EP page: past meetings")]);
  return (
    '<p class="meta">Meetings the member declared on the Parliament’s website. A declared meeting is a documented contact, not evidence of influence. An organisation links to the register only when the EP page links the entry or the name matches exactly one register entry.</p><ul class="item-list">' +
    em.meetings
      .map((mt) => {
        const who = (mt.attendees || []).map((a) => (a.register_id ? '<a href="' + orgHref(a.register_id) + '">' + esc(a.name) + "</a>" : esc(a.name))).join(", ");
        const extra = [mt.capacity, ...(mt.procedures || []), ...(mt.committees || []), mt.location].filter(Boolean).map(esc).join(" · ");
        return "<li>" + (who || "—") + '<span class="meta">' + esc(mt.date || "") + (mt.title ? " · " + esc(mt.title) : "") + (extra ? " · " + extra : "") + "</span></li>";
      })
      .join("") +
    "</ul>" + sources([sourceLink(em.source_url || epPage, "EP page: past meetings")])
  );
}

function assistantsPane(m, epPage, down) {
  const a = m.assistants;
  const pt = a?.source_url && down[host(a.source_url)];
  const ptNote = a?.source_url ? '<p class="meta">Copied from Parltrack (ODbL)' + (a.updated ? " on " + esc(a.updated.slice(0, 10)) : "") + ". " + (pt ? "Parltrack was unreachable when this site’s links were last checked (" + esc(pt.checked_at || "") + "); the Parliament’s own page is the source to use." : sourceLink(a.source_url, "This member on Parltrack")) + "</p>" : "";
  if (!a) return '<p class="meta">No assistants listed in the collected data.</p>' + sources([sourceLink(epPage, "EP page: assistants")]);
  return (
    '<p class="meta">Staff the Parliament lists on the member’s page. Names only; nothing else is linked to them.</p>' + sources([sourceLink(epPage, "EP page: assistants")]) +
    a.groups.map((g) => "<h3>" + esc(g.type) + '</h3><ul class="plain-list">' + g.names.map((n) => "<li>" + esc(n) + "</li>").join("") + "</ul>").join("") +
    ptNote
  );
}
