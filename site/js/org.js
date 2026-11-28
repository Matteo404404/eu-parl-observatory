import { esc, fmt, eur, eurRange, loadJson, param, setupPage, setTitle, pageHead, sourceLink, sources, mepHref, registerUrl, plural } from "./page.js";

setupPage();
const view = document.getElementById("view");
const rid = param("id");
const FLOW = { receives: "receives money", member_paid: "paid role", advisory_paid: "paid advisory role", meets: "meeting", member_unpaid: "unpaid role" };

if (!rid) location.replace("orgs.html");
else {
  const key = rid.slice(-2);
  const [shard, finance, stats] = await Promise.all([
    loadJson("data/org/" + encodeURIComponent(key) + ".json").catch(() => ({})),
    loadJson("data/org_finance/" + encodeURIComponent(key) + ".json").catch(() => ({})),
    loadJson("data/stats.json").catch(() => ({})),
  ]);
  const o = shard.by_register_id?.[rid];
  if (!o) {
    setTitle("Organisation not found");
    view.innerHTML = pageHead({ title: "Organisation not found", lead: "No register entry with id " + esc(rid) + ' in this build. <a href="orgs.html">Browse the register</a>.' });
  } else render(o, finance.by_register_id?.[rid], stats.tag_labels || {});
}

function render(o, f, tagLabels) {
  setTitle(o.name);
  const reg = o.register_url || registerUrl(o.register_id);
  view.innerHTML =
    pageHead({
      crumb: '<a href="orgs.html">← All organisations</a>',
      kicker: "EU Transparency Register entry " + o.register_id,
      title: o.name + (o.acronym && o.acronym !== o.name ? " (" + o.acronym + ")" : ""),
      lead: esc([o.category, o.country].filter(Boolean).join(" · ")),
      source: "Source: " + sourceLink(reg, "this organisation’s entry in the EU Transparency Register") + ". Everything on this page is self-declared by the organisation unless stated otherwise.",
    }) +
    '<div class="fact-row">' +
    fact(f?.lobby_costs ? eurRange(f.lobby_costs) : o.budget_max_eur ? "up to " + eur(o.budget_max_eur) : "not declared", "lobbying costs, latest closed year") +
    fact(fmt(o.accredited_persons || 0), "EP access passes") +
    fact(fmt(o.ec_meeting_count || 0), "meetings with the Commission") +
    fact(fmt((o.meps || []).length), "MEPs naming it in declarations") +
    "</div>" +
    (o.goals_excerpt ? '<section class="page-section"><h2>Stated goals</h2><p>' + esc(o.goals_excerpt) + (o.goals_excerpt.length >= 280 ? "…" : "") + '</p><p class="meta">Excerpt of the organisation’s own text in the register.</p></section>' : "") +
    financeSection(f, reg) +
    meetingsSection(o) +
    mepsSection(o) +
    '<section class="page-section"><h2>Policy interests and topic tags</h2>' +
    ((o.interests || []).length ? "<p>" + o.interests.map((i) => '<span class="tag">' + esc(i) + "</span>").join(" ") + '</p><p class="meta">Policy areas the organisation ticked in the register.</p>' : '<p class="meta">No policy areas declared.</p>') +
    ((o.tags || []).length ? "<p>" + o.tags.map((t) => '<a class="tag" href="orgs.html?tag=' + encodeURIComponent(t) + '">' + esc(tagLabels[t] || t) + "</a>").join(" ") + '</p><p class="meta">Topic tags are keyword matches on the organisation’s own register text, used as a search aid. They are not a judgment. <a href="methodology.html#tags">How tags work</a>.</p>' : "") +
    "</section>" +
    ((o.accredited || []).length ? '<section class="page-section"><h2>People with EP access passes</h2><p class="meta">Up to 12 names from the register’s list of accredited persons.</p><ul class="plain-list">' + o.accredited.map((p) => "<li>" + esc(p.name) + (p.until ? ' <span class="meta">until ' + esc(p.until) + "</span>" : "") + "</li>").join("") + "</ul></section>" : "");
}

function fact(value, label) {
  return '<div class="fact"><strong>' + esc(value) + "</strong><span>" + esc(label) + "</span></div>";
}

function financeSection(f, reg) {
  if (!f) return "";
  const row = (label, value) => (value && value !== "—" ? "<dt>" + esc(label) + "</dt><dd>" + value + "</dd>" : "");
  const named = (title, rows, limit = 12) =>
    rows?.length
      ? "<h3>" + esc(title) + '</h3><div class="table-scroll"><table class="data-table"><tbody>' + rows.slice(0, limit).map(([name, lo, hi]) => "<tr><td>" + esc(name) + '</td><td class="num">' + esc(eurRange([lo, hi])) + "</td></tr>").join("") + "</tbody></table></div>" + (rows.length > limit ? '<p class="meta">and ' + fmt(rows.length - limit) + " more on the register page</p>" : "")
      : "";
  const text = (title, value) => (value ? "<h3>" + esc(title) + '</h3><p class="meta" style="white-space:pre-line">' + esc(value) + "</p>" : "");
  const staff = f.staff_persons != null ? fmt(f.staff_persons) + " people" + (f.staff_fte != null ? " (" + f.staff_fte + " full-time equivalent)" : "") : "";
  return (
    '<section class="page-section"><h2>Declared finances</h2><p class="meta">' + (f.period ? "Financial year " + esc(f.period[0] || "") + " to " + esc(f.period[1] || "") : "Latest closed financial year") + ". Figures as the organisation entered them in the register; neither the register nor this site verifies them.</p>" +
    '<dl class="kv">' +
    row("Lobbying costs", esc(eurRange(f.lobby_costs))) +
    row("Total budget", esc(eurRange(f.total_budget))) +
    row("Revenue from lobbying clients", esc(eurRange(f.revenue))) +
    row("EU grants (total declared)", f.eu_grants_total ? eur(f.eu_grants_total) : "") +
    row("Staff working on EU representation", esc(staff)) +
    row("EP access passes", f.ep_accredited ? fmt(f.ep_accredited) : "") +
    row("Funding sources", esc((f.funding_sources || []).join(", "))) +
    row("Registered / last updated", esc([f.registered, f.updated].filter(Boolean).join(" / "))) +
    "</dl>" +
    named("EU grants", f.eu_grants) + named("Main contributions", f.contributions) + named("Clients (revenue band per client)", f.clients) + named("Consultancies hired (cost band)", f.intermediaries) +
    text("Declared memberships and affiliations", [f.member_of, f.has_members].filter(Boolean).join("\n\n")) +
    text("Intergroups and forums", f.intergroups) +
    sources([sourceLink(reg, "Register entry")]) +
    "</section>"
  );
}

function meetingsSection(o) {
  const ms = o.ec_meetings || [];
  if (!o.ec_meeting_count) return "";
  return (
    '<section class="page-section"><h2>Meetings with the European Commission</h2><p class="meta">' + plural(o.ec_meeting_count, "meeting") + " in the Commission’s own log" + (ms.length < o.ec_meeting_count ? ", the latest " + ms.length + " shown" : "") + '. A meeting is a documented contact; the log does not record what was said. <a href="meetings.html?q=' + encodeURIComponent(o.name) + '">All of them on the meetings page</a>.</p>' +
    '<ul class="item-list">' + ms.map((m) => "<li><strong>" + esc(m.date || "") + "</strong> · " + esc(m.subject || "Meeting") + '<span class="meta">' + esc(m.cabinet || "") + (m.location ? " · " + esc(m.location) : "") + "</span></li>").join("") + "</ul>" +
    sources([sourceLink("https://ec.europa.eu/transparencyinitiative/meetings/", "Commission meetings log")]) +
    "</section>"
  );
}

function mepsSection(o) {
  const meps = o.meps || [];
  if (!meps.length) return '<section class="page-section"><h2>MEPs naming this organisation</h2><p class="meta">No MEP names this organisation in the collected declarations.</p></section>';
  return (
    '<section class="page-section"><h2>MEPs naming this organisation</h2><p class="meta">Members whose financial declarations name this organisation, with the type of tie as declared. A declared role or payment is a documented fact, not a finding of wrongdoing.</p>' +
    '<div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">MEP</th><th scope="col">Group</th><th scope="col">As declared</th><th scope="col">Source</th></tr></thead><tbody>' +
    meps.map((m) => '<tr><td><a href="' + mepHref(m.id) + '">' + esc(m.name) + "</a></td><td>" + esc(m.group || "") + "</td><td>" + esc(m.plain_label || FLOW[m.flow] || m.flow || "") + "</td><td>" + sourceLink(m.source_url, "Declaration source") + "</td></tr>").join("") +
    "</tbody></table></div></section>"
  );
}
