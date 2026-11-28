import { esc, fmt, loadJson, mepHref, orgHref, fileHref, oeilUrl, setupPage, setTitle, sortableTable, csvDownload, sourceLink } from "./page.js";

setupPage();
const view = document.getElementById("view");
const key = new URLSearchParams(location.search).get("f");
const METHOD = {
  reference: "linked by the EP",
  title_code: "code in declaration title",
  text_code: "code in declaration text",
  title_exact: "file title matched exactly",
  title_prefix: "file title matched (start)",
  title_tokens: "file title matched (75%+ of words)",
};

if (!key) await renderIndex();
else await renderFile(key);

async function renderIndex() {
  setTitle("Legislative files");
  const data = await loadJson("data/files/index.json");
  const m = data.match_methods || {};
  const matched = Object.entries(m).filter(([k]) => k !== "unmatched").reduce((a, [, v]) => a + v, 0);
  view.innerHTML = `
    <div class="page-head">
      <span class="section-kicker">Per legislative file</span>
      <h1>Legislative files</h1>
      <p class="page-lead">Every file named in a member’s conflict-of-interest declaration: who declared, in which role, and how the main roll-call votes went by group.</p>
      <p class="page-source">Sources: European Parliament declarations (Open Data), HowTheyVote.eu roll-call votes (ODbL), Commission meetings log. Each file links its official procedure file.</p>
    </div>
    <div class="page-note">A declaration and a vote are shown side by side as two documented facts. They do not show that one caused the other. ${fmt(matched)} of ${fmt(matched + (m.unmatched || 0))} declarations are tied to a file; most of the rest are for positions such as delegation membership, which have no file.</div>
    <div class="page-toolbar">
      <input type="search" id="q" placeholder="Search title or procedure code" aria-label="Search files" />
      <button type="button" class="btn btn-ghost btn-sm" id="csv">Download CSV</button>
    </div>
    <p class="meta" id="count"></p>
    <div id="table"></div>`;
  const columns = [
    { key: "reference", label: "Procedure", sort: (r) => r.reference || r.key, render: (r) => `<a href="${fileHref(r.key)}">${esc(r.reference || r.key)}</a>`, csv: (r) => r.reference || r.key },
    { key: "title", label: "Title", render: (r) => esc(r.title || "Title not in vote data") },
    { key: "declarations", label: "Declarations", num: true },
    { key: "aware", label: "Declared a conflict", num: true },
    { key: "meps", label: "MEPs", num: true },
    { key: "votes", label: "Main votes", num: true },
    { key: "ec_meetings", label: "Commission meetings naming it", num: true },
    { key: "oeil", label: "Official file", csv: (r) => oeilUrl(r.reference || r.key), render: (r) => sourceLink(oeilUrl(r.reference || r.key), "Legislative Observatory") },
  ];
  const table = sortableTable(document.getElementById("table"), columns, data.files, { sortKey: "declarations", pageSize: 100 });
  const q = document.getElementById("q");
  const filtered = () => {
    const s = q.value.trim().toLowerCase();
    return data.files.filter((f) => !s || `${f.key} ${f.reference || ""} ${f.title || ""}`.toLowerCase().includes(s));
  };
  const refresh = () => {
    const f = filtered();
    document.getElementById("count").textContent = `${fmt(f.length)} files`;
    table.update(f);
  };
  q.addEventListener("input", refresh);
  document.getElementById("csv").addEventListener("click", () => csvDownload("legislative-files.csv", columns, filtered()));
  refresh();
}

async function renderFile(k) {
  const shard = await loadJson(`data/files/${encodeURIComponent(k.slice(0, 4))}.json`).catch(() => ({}));
  const f = shard[k];
  if (!f) {
    view.innerHTML = `<p class="meta">No declarations name this file. <a href="files.html">All files</a></p>`;
    return;
  }
  const ref = f.reference || k;
  setTitle(ref);
  const decl = f.declarations || [];
  const votes = f.votes || [];
  const ec = f.ec_meetings || [];
  view.innerHTML = `
    <p class="crumb"><a href="files.html">← All files</a></p>
    <div class="page-head">
      <span class="section-kicker">Legislative file ${esc(ref)}</span>
      <h1>${esc(f.title || ref)}</h1>
      <p class="page-source">Official procedure file: ${sourceLink(oeilUrl(ref), "Legislative Observatory")}</p>
    </div>
    <div class="fact-row">
      <div class="fact"><strong>${fmt(decl.length)}</strong><span>conflict-of-interest declarations</span></div>
      <div class="fact"><strong>${fmt(decl.filter((d) => d.aware).length)}</strong><span>declared a conflict</span></div>
      <div class="fact"><strong>${fmt(votes.length)}</strong><span>main roll-call votes</span></div>
      <div class="fact"><strong>${fmt(ec.length)}</strong><span>Commission meetings naming it</span></div>
    </div>
    <div class="page-note">Declarations and votes are documented facts shown side by side. A vote after a declaration does not show that the declaration influenced it.</div>
    <section class="page-section">
      <h2>Declarations</h2>
      <div id="decl"></div>
    </section>
    <section class="page-section">
      <h2>Main votes by political group</h2>
      ${votes.length ? `<ul class="item-list">${votes.map(voteItem).join("")}</ul><p class="meta">Source: HowTheyVote.eu (ODbL), counts per group as recorded in the roll-call vote.</p>` : '<p class="meta">No main roll-call vote on this file in the vote data.</p>'}
    </section>
    <section class="page-section">
      <h2>Commission meetings whose subject names this file</h2>
      ${ec.length ? `<ul class="item-list">${ec.map(ecItem).join("")}</ul><p class="meta">Matched when the meeting subject contains the procedure code or the full file title. Source: Commission transparency log.</p>` : '<p class="meta">No meeting subject in the Commission log names this file by code or full title.</p>'}
    </section>
    <section class="page-section">
      <h2>MEP meetings with interest representatives</h2>
      <p class="meta">Not collected yet: the Parliament’s meeting pages refuse automated requests. See the <a href="data.html">data page</a> for the import route.</p>
    </section>`;
  sortableTable(
    document.getElementById("decl"),
    [
      { key: "name", label: "MEP", render: (d) => `<a href="${mepHref(d.mep_id)}#conflicts">${esc(d.name)}</a>` },
      { key: "group", label: "Group" },
      { key: "role", label: "Role" },
      { key: "date", label: "Date", nowrap: true },
      { key: "aware", label: "Declared conflict", sort: (d) => (d.aware ? 1 : 0), render: (d) => (d.aware ? "Yes" : "No") },
      { key: "match", label: "How tied to the file", render: (d) => esc(METHOD[d.match] || d.match || "") },
      { key: "source_url", label: "Source", render: (d) => sourceLink(d.source_url, "Declaration PDF") },
    ],
    decl,
    { sortKey: "date", desc: false }
  );
}

function voteItem(v) {
  const groups = Object.entries(v.by_group || {})
    .sort()
    .map(([g, c]) => `<span>${esc(g)}: ${fmt(c.FOR)} for · ${fmt(c.AGAINST)} against · ${fmt(c.ABSTENTION)} abst.</span>`)
    .join("");
  return `<li><strong>${esc(v.date)}</strong> · ${esc(v.title)}${v.result ? ` · ${esc(v.result)}` : ""} ${sourceLink(v.url, "Vote record")}<div class="group-votes">${groups}</div></li>`;
}

function ecItem(m) {
  const orgs = (m.organisations || [])
    .map((o) => (o.register_id ? `<a href="${orgHref(o.register_id)}">${esc(o.name)}</a>` : esc(o.name)))
    .join(", ");
  return `<li><strong>${esc(m.date || "")}</strong> · ${esc(m.subject)}<span class="meta">${esc(m.cabinet || "")}${orgs ? ` · ${orgs}` : ""} · matched by ${esc(m.match)}</span></li>`;
}

