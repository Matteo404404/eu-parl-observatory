import { esc, fmt, eur, pct, loadJson, param, setupPage, setTitle, pageHead, mepHref, sourceLink } from "./page.js";

setupPage();
const view = document.getElementById("view");
const a = param("a");
const b = param("b");
const { meps } = await loadJson("data/mep_index.json");
const options = meps.slice().sort((x, y) => x.name.localeCompare(y.name)).map((m) => '<option value="' + esc(m.id) + '">' + esc(m.name + " (" + (m.group || "") + ", " + (m.country || "") + ")") + "</option>").join("");

view.innerHTML =
  pageHead({ crumb: '<a href="meps.html">← All MEPs</a>', title: "Compare two MEPs", lead: "Key figures from two members’ declarations and votes, side by side. Figures are counts of documented records, not scores." }) +
  '<form class="page-toolbar" id="pick"><label>First MEP <select class="field" name="a" required><option value="">Choose…</option>' + options + '</select></label><label>Second MEP <select class="field" name="b" required><option value="">Choose…</option>' + options + '</select></label><button class="btn">Compare</button></form><div id="out"></div>';
const form = document.getElementById("pick");
form.a.value = a;
form.b.value = b;

if (a && b) {
  const [ma, mb] = await Promise.all([a, b].map((id) => loadJson("data/mep/" + encodeURIComponent(id) + ".json").catch(() => null)));
  if (ma && mb) {
    setTitle(ma.name + " and " + mb.name);
    const rows = [
      ["Group", (m) => esc(m.political_group || "—")],
      ["Country", (m) => esc(m.country || "—")],
      ["Declared outside income per year", (m) => (m.interests?.annual_outside_income_eur ? eur(m.interests.annual_outside_income_eur) : "€0")],
      ["Outside roles declared", (m) => fmt(m.interests?.outside_roles ?? 0)],
      ["Events paid by third parties", (m) => fmt(m.interests?.paid_events ?? 0)],
      ["Organisations named in declarations", (m) => fmt((m.lobby_links || []).length)],
      ["Conflict-of-interest declarations", (m) => fmt(m.conflict_count ?? 0)],
      ["Of them stating a conflict", (m) => fmt((m.conflicts || []).filter((c) => c.awareness_of_conflict).length)],
      ["Roll-call turnout", (m) => pct(m.voting?.turnout)],
      ["Votes with group majority", (m) => pct(m.voting?.group_loyalty)],
      ["Official profile", (m) => sourceLink(m.profile_url, "EP profile")],
    ];
    const orgs = (m) => new Set((m.lobby_links || []).map((l) => (l.organization || "").toLowerCase().trim()).filter(Boolean));
    const shared = [...orgs(ma)].filter((n) => orgs(mb).has(n));
    document.getElementById("out").innerHTML =
      '<div class="table-scroll"><table class="data-table"><thead><tr><th scope="col"></th><th scope="col"><a href="' + mepHref(ma.id) + '">' + esc(ma.name) + '</a></th><th scope="col"><a href="' + mepHref(mb.id) + '">' + esc(mb.name) + "</a></th></tr></thead><tbody>" +
      rows.map(([label, f]) => '<tr><th scope="row">' + esc(label) + "</th><td>" + f(ma) + "</td><td>" + f(mb) + "</td></tr>").join("") +
      "</tbody></table></div>" +
      '<section class="page-section"><h2>Organisations both declarations name</h2>' + (shared.length ? '<ul class="plain-list">' + shared.map((n) => "<li>" + esc(n) + "</li>").join("") + "</ul>" : '<p class="meta">None.</p>') + "</section>";
  } else document.getElementById("out").innerHTML = '<p class="note">One of the two profiles could not be loaded.</p>';
}
