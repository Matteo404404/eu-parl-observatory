const DATA = {
  stats: null,
  curated: null,
  analytics: null,
  orgMepIndex: null,
  conflictsSummary: null,
  orgExtras: null,
  appfFunding: null,
  ecMeetings: null,
  externalSources: null,
  votingSummary: null,
  dossierIndex: null,
  curatedOrgsByReg: {},
  mepIndex: [],
  meps: [],
  browse: [],
  network: null,
  groupColors: {},
  tagLabels: {},
};

const EVIDENCE_LABELS = {
  documented: "Curated",
  register: "Register",
  accredited: "Accredited",
  aggregated: "Declaration",
  unknown: "Other",
};

const FLOW_LABELS = {
  receives: "Receives money",
  pays: "Pays",
  meets: "Meetings",
  member_unpaid: "Unpaid role",
  member_paid: "Paid role",
  advisory_paid: "Paid advisory",
  gifted: "Gift",
  funded_trip: "Funded trip",
};

const FLOW_ORDER = ["receives", "member_paid", "advisory_paid", "meets", "member_unpaid"];

const COMMITTEE_NAMES = {
  AFET: "Foreign Affairs",
  DROI: "Human Rights",
  SEDE: "Security & Defence",
  DEVE: "Development",
  INTA: "International Trade",
  BUDG: "Budget",
  CONT: "Budgetary Control",
  ECON: "Economic & Monetary",
  FISC: "Tax Matters",
  EMPL: "Employment & Social",
  ENVI: "Environment & Health",
  ITRE: "Industry & Energy",
  IMCO: "Internal Market",
  TRAN: "Transport & Tourism",
  REGI: "Regional Development",
  AGRI: "Agriculture",
  PECH: "Fisheries",
  CULT: "Culture & Education",
  JURI: "Legal Affairs",
  LIBE: "Civil Liberties",
  AFCO: "Constitutional Affairs",
  FEMM: "Women's Rights",
  PETI: "Petitions",
  INGE: "Foreign Interference",
  EUDS: "EU Democracy Shield",
};

const PROFILE_PAGE = 50;
const LOBBY_PAGE = 25;
let profileShown = PROFILE_PAGE;
let lobbyShown = LOBBY_PAGE;
let activeMepId = null;
let activeFlowTab = "all";
let activeProfileTab = "overview";
let conflictFeedFilter = "all";
let activeConflictProcedure = "";
let dossierIndexPromise = null;
let cyInstance = null;
let networkResizeObserver = null;
let mepCache = {};
let savedMeps = new Set(JSON.parse(localStorage.getItem("euparl_saved") || "[]"));
let compareIds = [];
let showSavedOnly = false;
let showConflictsOnly = false;
let activeCommittee = "";
let activeProcedure = "";
let appfYear = null;
let listFocusIndex = -1;
let setProfileGroupFn = null;
let orgById = {};
let orgNameIndex = new Map();

const isMobile = () => window.matchMedia("(max-width: 900px)").matches;

function loadRecent() {
  try {
    return JSON.parse(localStorage.getItem("euparl_recent") || "[]");
  } catch {
    return [];
  }
}

function pushRecent(id) {
  const sid = String(id);
  let recent = loadRecent().filter((x) => x !== sid);
  recent.unshift(sid);
  recent = recent.slice(0, 6);
  localStorage.setItem("euparl_recent", JSON.stringify(recent));
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  requestAnimationFrame(() => el.classList.add("show"));
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    el.classList.remove("show");
    setTimeout(() => el.classList.add("hidden"), 250);
  }, 2200);
}

function persistSaved() {
  localStorage.setItem("euparl_saved", JSON.stringify([...savedMeps]));
}

function toggleSaved(id) {
  if (savedMeps.has(id)) savedMeps.delete(id);
  else savedMeps.add(id);
  persistSaved();
  toast(savedMeps.has(id) ? "MEP bookmarked" : "Bookmark removed");
}

function toggleCompare(id, name) {
  if (compareIds.some((x) => x.id === id)) {
    compareIds = compareIds.filter((x) => x.id !== id);
  } else if (compareIds.length >= 2) {
    compareIds.shift();
    compareIds.push({ id, name });
  } else {
    compareIds.push({ id, name });
  }
  renderCompareBar();
  toast(compareIds.length === 2 ? "Ready to compare" : "Added to compare");
}

function renderCompareBar() {
  const bar = document.getElementById("compare-bar");
  const slots = document.getElementById("compare-slots");
  if (!compareIds.length) {
    bar.classList.add("hidden");
    document.body.classList.remove("compare-visible");
    return;
  }
  bar.classList.remove("hidden");
  document.body.classList.add("compare-visible");
  slots.innerHTML = compareIds
    .map((x) => `<span class="compare-slot">${escapeHtml(x.name || x.id)}</span>`)
    .join("");
}

async function openComparePanel() {
  if (compareIds.length < 2) {
    toast("Pick 2 MEPs to compare");
    return;
  }
  document.getElementById("profiles").scrollIntoView({ behavior: "smooth" });
  const compareHtml = `<div class="compare-panel"><div class="compare-col" id="cmp-a">Loading…</div><div class="compare-col" id="cmp-b">Loading…</div></div><div id="compare-shared" class="compare-shared hidden"></div>`;
  if (isMobile()) {
    document.querySelector(".drawer-eyebrow").textContent = "Compare";
    document.getElementById("drawer-title").textContent = "Side by side";
    document.getElementById("drawer-body").innerHTML = compareHtml;
    openDrawer();
  } else {
    document.getElementById("explorer-preview").innerHTML = `<div class="preview-content">${compareHtml}</div>`;
  }

  const profiles = [];
  for (const slot of compareIds) {
    if (!mepCache[slot.id]) mepCache[slot.id] = await loadJson(`data/mep/${slot.id}.json`);
    profiles.push(mepCache[slot.id]);
  }

  profiles.forEach((m, i) => {
    const el = document.getElementById(i === 0 ? "cmp-a" : "cmp-b");
    const paid = (m.lobby_links || []).filter((l) => ["receives", "meets", "advisory_paid", "member_paid"].includes(l.flow)).length;
    const byFlow = {};
    (m.lobby_links || []).forEach((l) => {
      const f = l.flow || "other";
      byFlow[f] = (byFlow[f] || 0) + 1;
    });
    const maxFlow = Math.max(...Object.values(byFlow), 1);
    const flowColors = { receives: "#fbbf24", meets: "#60a5fa", advisory_paid: "#f87171", member_paid: "#a78bfa", member_unpaid: "#64748b" };
    let flowHtml = "";
    FLOW_ORDER.forEach((f) => {
      if (!byFlow[f]) return;
      flowHtml += `<div class="compare-flow-row"><span>${escapeHtml(FLOW_LABELS[f] || f)}</span><div class="compare-flow-bar"><span class="compare-flow-fill" style="width:${(100 * byFlow[f]) / maxFlow}%;background:${flowColors[f] || "#888"}"></span></div><strong>${byFlow[f]}</strong></div>`;
    });
    el.innerHTML = `
      <h4>${escapeHtml(m.name)}</h4>
      <p class="meta">${escapeHtml(m.political_group || "")} · ${escapeHtml(m.country || "")}</p>
      <p><strong>${(m.lobby_links || []).length}</strong> links · <strong>${paid}</strong> paid/meet · <strong>${m.conflict_count ?? 0}</strong> conflicts</p>
      ${flowHtml}
      <p class="meta" style="margin-top:0.5rem">${escapeHtml((m.money_at_a_glance || [])[0] || "No summary")}</p>
      ${m.profile_url ? sourceLink(m.profile_url, "EP profile") : ""}`;
  });

  const orgsA = new Set((profiles[0].lobby_links || []).map((l) => (l.organization || "").toLowerCase().trim()).filter(Boolean));
  const shared = (profiles[1].lobby_links || [])
    .map((l) => l.organization)
    .filter((name) => name && orgsA.has(name.toLowerCase().trim()));
  const sharedBox = document.getElementById("compare-shared");
  if (shared.length) {
    sharedBox.classList.remove("hidden");
    sharedBox.innerHTML = `<h5>Shared organisations (${shared.length})</h5><p class="meta">${shared.slice(0, 12).map((n) => escapeHtml(n)).join(" · ")}${shared.length > 12 ? " …" : ""}</p>`;
  }
}

function setMepHash(id) {
  const url = id ? `#mep/${id}` : "#profiles";
  history.replaceState(null, "", url);
}

function setOrgHash(registerId) {
  history.replaceState(null, "", registerId ? `#org/${encodeURIComponent(registerId)}` : "#lobby");
}

function setProcedureHash(procedure) {
  history.replaceState(null, "", procedure ? `#procedure/${encodeURIComponent(procedure)}` : "#conflicts");
}

async function applyProcedureFilter(procedure, { scroll = true } = {}) {
  await ensureDossierIndex();
  activeConflictProcedure = procedure || "";
  activeProcedure = procedure || "";
  setProcedureHash(procedure);
  if (DATA.conflictsSummary) renderConflictsDashboard(DATA.conflictsSummary);
  renderActiveFilters();
  renderProfileList();
  if (scroll) document.getElementById("conflicts")?.scrollIntoView({ behavior: "smooth" });
}

function copyProcedureLink(procedure) {
  const url = `${location.origin}${location.pathname}#procedure/${encodeURIComponent(procedure)}`;
  navigator.clipboard.writeText(url).then(() => toast("Dossier link copied"));
}

function parseHashRoute() {
  const mepMatch = location.hash.match(/^#mep\/(\d+)/);
  if (mepMatch) {
    openMepDetail(mepMatch[1]);
    return;
  }
  const procMatch = location.hash.match(/^#procedure\/(.+)$/);
  if (procMatch) {
    void applyProcedureFilter(decodeURIComponent(procMatch[1]), { scroll: false });
    return;
  }
  const orgMatch = location.hash.match(/^#org\/([^/?#]+)/);
  if (orgMatch) {
    const rid = decodeURIComponent(orgMatch[1]);
    const org = orgById[rid];
    if (org) {
      document.getElementById("lobby").scrollIntoView({ behavior: "smooth" });
      openOrgPreview(org);
    } else {
      pendingOrgId = rid;
    }
  }
}

let pendingOrgId = null;

function findOrgByName(name) {
  if (!name) return null;
  const key = name.toLowerCase().trim();
  if (orgNameIndex.has(key)) return orgNameIndex.get(key);
  for (const org of DATA.browse || []) {
    const n = (org.name || "").toLowerCase();
    if (n === key || n.includes(key) || key.includes(n)) return org;
  }
  return null;
}

function buildOrgIndex(browse) {
  orgById = {};
  orgNameIndex = new Map();
  browse.forEach((o) => {
    if (o.register_id) orgById[o.register_id] = o;
    const key = (o.name || "").toLowerCase().trim();
    if (key && !orgNameIndex.has(key)) orgNameIndex.set(key, o);
  });
  if (pendingOrgId && orgById[pendingOrgId]) {
    openOrgPreview(orgById[pendingOrgId]);
    pendingOrgId = null;
  }
}

function applyGroupFilter(code) {
  if (setProfileGroupFn) setProfileGroupFn(code || "");
  document.getElementById("profiles").scrollIntoView({ behavior: "smooth" });
}

function copyMepLink(id) {
  const url = `${location.origin}${location.pathname}#mep/${id}`;
  navigator.clipboard.writeText(url).then(() => toast("Link copied"));
}

function copyOrgLink(registerId) {
  const url = `${location.origin}${location.pathname}#org/${encodeURIComponent(registerId)}`;
  navigator.clipboard.writeText(url).then(() => toast("Org link copied"));
}

function exportMepCsv() {
  const rows = filteredProfileIndex();
  if (!rows.length) {
    toast("Nothing to export");
    return;
  }
  const header = ["id", "name", "country", "group", "party", "links_paid", "links_total", "outside_income_max", "conflicts", "conflicts_aware", "conflicts_pdf", "status"];
  const lines = [header.join(",")];
  rows.forEach((m) => {
    lines.push(
      [m.id, m.name, m.country, m.group, m.party, m.links_paid, m.links_total, m.outside_income_max, m.conflicts, m.conflicts_aware, m.conflicts_pdf, m.status]
        .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
        .join(",")
    );
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `mep-export-${rows.length}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast(`Exported ${rows.length} MEPs`);
}

function debounce(fn, ms = 180) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

async function loadJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`failed ${path}`);
  return res.json();
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeHttpUrl(url) {
  try {
    const u = new URL(String(url), location.origin);
    if (u.protocol === "http:" || u.protocol === "https:") return u.href;
  } catch {
    /* invalid */
  }
  return "";
}

let orgExtrasLoaded = false;

async function ensureOrgExtras() {
  if (orgExtrasLoaded || DATA.orgExtras) return;
  try {
    DATA.orgExtras = await loadJson("data/org_extras.json");
    orgExtrasLoaded = true;
  } catch {
    DATA.orgExtras = { by_register_id: {} };
  }
}

function lookupOrgExtras(registerId) {
  return DATA.orgExtras?.by_register_id?.[registerId] || null;
}

function lookupCuratedOrg(registerId) {
  return DATA.curatedOrgsByReg[registerId] || null;
}

function formatEur(n) {
  if (n == null || n === "") return "";
  return "€" + fmt(Math.round(n));
}

function committeeLabel(code) {
  return COMMITTEE_NAMES[code] ? `${code} · ${COMMITTEE_NAMES[code]}` : code;
}

function procedureOeilUrl(procedure) {
  if (!procedure) return null;
  const ref = procedure.replace(/\([^)]*\)/g, "").trim();
  if (!/^\d{4}\/\d+/i.test(ref)) return null;
  return `https://oeil.secure.europarl.europa.eu/oeil/en/search?fullText.reference=${encodeURIComponent(ref)}`;
}

function decodeHtml(text) {
  const el = document.createElement("textarea");
  el.innerHTML = text || "";
  return el.value;
}

function fmt(n) {
  if (n == null || n === "") return "—";
  return Number(n).toLocaleString("en-GB");
}

function fmtCompact(n) {
  const v = Number(n) || 0;
  if (v >= 10_000) return `${Math.round(v / 1000)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return fmt(v);
}

function formatPct(rate) {
  if (rate == null || Number.isNaN(Number(rate))) return "—";
  return `${(Number(rate) * 100).toFixed(1)}%`;
}

function updateDynamicCopy(stats) {
  const meps = stats?.mep_count || DATA.mepIndex.length || 0;
  const orgs = stats?.lobby_organizations || 0;
  const dossiers = stats?.conflict_declarations || DATA.conflictsSummary?.total_declarations || 0;
  const lead = document.getElementById("hero-lead");
  if (lead) {
    lead.textContent = `Search ${fmt(dossiers)} legislative dossier conflict declarations with full PDF text, ${fmt(meps)} MEPs and ${fmtCompact(orgs)} lobby register entries, each linked to its official source.`;
  }
}

async function ensureDossierIndex() {
  if (DATA.dossierIndex) return DATA.dossierIndex;
  if (!dossierIndexPromise) {
    dossierIndexPromise = loadJson("data/dossier_index.json")
      .then((payload) => {
        DATA.dossierIndex = payload;
        return payload;
      })
      .catch(() => {
        DATA.dossierIndex = { rows: [] };
        return DATA.dossierIndex;
      });
  }
  return dossierIndexPromise;
}

function searchDossierRows(query, limit = 12) {
  const rows = DATA.dossierIndex?.rows || [];
  const q = query.trim().toLowerCase();
  if (!q || q.length < 2) return [];
  const procLike = /^\d{4}[/-]\d{3,4}/.test(q);
  return rows
    .filter((row) => {
      const hay = [row.procedure, row.role, row.title, row.mep_name, row.group, row.mep_id].join(" ").toLowerCase();
      if (procLike) return (row.procedure || "").toLowerCase().startsWith(q.replace("-", "/"));
      return hay.includes(q);
    })
    .slice(0, limit);
}

function groupColor(code) {
  return DATA.groupColors[code] || "#64748b";
}

function tagLabel(tag) {
  return DATA.tagLabels[tag] || tag;
}

function evidenceBadge(level) {
  const key = level || "unknown";
  const label = EVIDENCE_LABELS[key] || key;
  return `<span class="badge-evidence ${escapeHtml(key)}">${escapeHtml(label)}</span>`;
}

function normOrgName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function lookupOrgMepEntry(org) {
  if (!DATA.orgMepIndex) return null;
  if (org.register_id && DATA.orgMepIndex.by_register_id?.[org.register_id]) {
    return DATA.orgMepIndex.by_register_id[org.register_id];
  }
  const n = normOrgName(org.name);
  return DATA.orgMepIndex.by_norm_name?.[n] || null;
}

function orgMepLinkCount(org) {
  const hit = lookupOrgMepEntry(org);
  return hit?.mep_count || 0;
}

function sourceDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
}

function sourceLink(url, label) {
  const safe = safeHttpUrl(url);
  if (!safe) return "";
  const domain = sourceDomain(safe);
  return `<a class="source-chip" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">
    <span class="source-chip-label">${escapeHtml(label || domain)}</span>
    <span class="source-chip-domain">${escapeHtml(domain)}</span>
  </a>`;
}

function sourceLinksFromList(links) {
  if (!links?.length) return "";
  return `<div class="source-chip-row">${links.map((l) => sourceLink(l.url, l.label)).join("")}</div>`;
}

function animateStats(stats) {
  document.getElementById("updated-at").textContent = (stats.generated_at || "").slice(0, 10);
  const jumpMap = {
    mep_count: "profiles",
    lobby_organizations: "lobby",
    lobby_tagged: "lobby",
    curated_meps: "profiles",
    conflict_declarations: "conflicts",
  };
  document.querySelectorAll(".stat-card").forEach((card) => {
    const key = card.dataset.stat;
    const target = Number(stats[key]) || 0;
    const el = card.querySelector(".stat-value");
    el.dataset.value = target;
    card.dataset.jump = jumpMap[key] || "";
    const duration = 900;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - (1 - p) ** 3;
      el.textContent = fmt(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  updateDynamicCopy(stats);
  document.querySelectorAll(".stat-card[data-jump]").forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.dataset.jump;
      if (id) document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
    });
  });
}

function renderPipelineStatus() {
  const box = document.getElementById("pipeline-status");
  if (!box) return;
  const cov = DATA.analytics?.coverage || {};
  const c = DATA.conflictsSummary || {};
  const intro = document.getElementById("conflicts-intro");
  if (intro && c.total_declarations) {
    intro.textContent = `${fmt(c.total_declarations)} per-dossier declarations from the official EP register — before rapporteur and shadow roles on legislative files.`;
  }
  box.innerHTML = `
    <div class="pipeline-track archive-strip">
      <div class="pipeline-item">
        <span class="pipeline-label">MEPs indexed</span>
        <strong>${fmt(cov.mep_total || DATA.stats?.mep_count || 741)}</strong>
      </div>
      <div class="pipeline-item">
        <span class="pipeline-label">With declaration data</span>
        <strong>${fmt(cov.mep_published || 0)}</strong>
      </div>
      <div class="pipeline-item">
        <span class="pipeline-label">Dossier declarations</span>
        <strong>${fmt(c.total_declarations || 0)}</strong>
      </div>
      <div class="pipeline-item highlight">
        <span class="pipeline-label">Self-declared conflicts</span>
        <strong>${fmt(c.awareness_declared || 0)}</strong>
      </div>
      <div class="pipeline-item">
        <span class="pipeline-label">Register organisations</span>
        <strong>${fmt(DATA.stats?.lobby_organizations || 0)}</strong>
      </div>
    </div>`;
}

function renderConflictsDashboard(summary) {
  const box = document.getElementById("conflicts-dashboard");
  if (!box || !summary) return;

  const months = Object.entries(summary.by_month || {});
  const maxMonth = Math.max(...months.map(([, v]) => v), 1);
  let monthHtml = "";
  months.forEach(([month, count]) => {
    monthHtml += `<div class="month-bar" title="${month}: ${count}"><span style="height:${Math.max(8, (100 * count) / maxMonth)}%"></span><label>${month.slice(5)}</label></div>`;
  });

  let roleHtml = "";
  Object.entries(summary.by_role || {})
    .slice(0, 8)
    .forEach(([role, count]) => {
      roleHtml += `<span class="role-chip">${escapeHtml(role)} <strong>${count}</strong></span>`;
    });

  let topHtml = "";
  (summary.top_meps || []).slice(0, 12).forEach((m) => {
    topHtml += `<button type="button" class="top-mep-conflict" data-mep-id="${escapeHtml(m.id)}">
      <span><strong>${escapeHtml(m.name)}</strong><span class="meta">${escapeHtml(m.group || "")} · ${m.count} dossiers${m.aware ? ` · ${m.aware} declared conflict` : ""}</span></span>
    </button>`;
  });

  let dossierHtml = "";
  (summary.top_procedures || []).slice(0, 12).forEach((row) => {
    const oeil = procedureOeilUrl(row.procedure);
    dossierHtml += `<button type="button" class="dossier-row" data-procedure="${escapeHtml(row.procedure)}">
      <span class="dossier-code">${escapeHtml(row.procedure)}${oeil ? ` · ${sourceLink(oeil, "OEIL")}` : ""}</span>
      <span class="meta">${row.mep_count} MEPs · ${row.count} rows${row.aware ? ` · ${row.aware} declared` : ""}</span>
    </button>`;
  });

  let feedRows = summary.feed || [];
  if (activeConflictProcedure && DATA.dossierIndex?.rows?.length) {
    feedRows = DATA.dossierIndex.rows.filter((r) => r.procedure === activeConflictProcedure);
  }
  if (conflictFeedFilter === "aware") feedRows = feedRows.filter((r) => r.awareness_of_conflict || r.aware);
  if (conflictFeedFilter === "excerpt") feedRows = feedRows.filter((r) => r.has_pdf_text);

  let feedHtml = "";
  feedRows.slice(0, activeConflictProcedure ? 40 : 20).forEach((row) => {
    feedHtml += `<tr class="conflict-feed-row" data-mep-id="${escapeHtml(row.mep_id)}">
      <td>${escapeHtml(row.date || "—")}</td>
      <td><strong>${escapeHtml(row.mep_name || "")}</strong><br><span class="meta">${escapeHtml(row.group || "")}</span></td>
      <td>${escapeHtml(row.role || "—")}${row.procedure ? `<br><code>${escapeHtml(row.procedure)}</code>` : ""}</td>
      <td>${row.awareness_of_conflict || row.aware ? '<span class="badge-conflict aware">Yes</span>' : '<span class="badge-conflict clear">No</span>'}</td>
    </tr>`;
  });

  const procedureNote = activeConflictProcedure
    ? `<p class="meta card-note">Showing dossier <code>${escapeHtml(activeConflictProcedure)}</code> · <button type="button" class="btn btn-ghost btn-sm" id="copy-procedure-link">Copy link</button> · <button type="button" class="btn btn-ghost btn-sm" id="clear-procedure-filter">Clear</button></p>`
    : "";

  box.innerHTML = `
    <div class="conflicts-grid">
      <article class="conflicts-card">
        <h3>At a glance</h3>
        <ul class="ingest-stats glance-stats">
          <li><strong>${fmt(summary.total_declarations || 0)}</strong> dossier declarations</li>
          <li><strong>${summary.meps_with_declarations || 0}</strong> MEPs with at least one row</li>
          <li><strong>${fmt(summary.awareness_declared || 0)}</strong> rows with declared conflict</li>
          <li><strong>${summary.meps_with_aware_conflict || 0}</strong> MEPs declaring a conflict</li>
          <li><strong>${fmt(summary.ingest_pct || 0)}%</strong> with PDF text indexed</li>
        </ul>
      </article>
      <article class="conflicts-card">
        <h3>Activity by month</h3>
        <div class="month-chart">${monthHtml || '<p class="meta">—</p>'}</div>
      </article>
      <article class="conflicts-card">
        <h3>Roles declared</h3>
        <div class="role-chips">${roleHtml}</div>
      </article>
      <article class="conflicts-card conflicts-wide">
        <h3>Legislative dossiers</h3>
        <p class="meta card-note">Grouped by procedure code — click to find MEPs working on the file</p>
        <div class="dossier-list">${dossierHtml || '<p class="meta">—</p>'}</div>
      </article>
      <article class="conflicts-card conflicts-wide">
        <div class="conflicts-card-head">
          <h3>Recent declarations</h3>
          ${procedureNote}
          <div class="feed-filters" role="toolbar" aria-label="Filter feed">
            <button type="button" class="feed-filter${conflictFeedFilter === "all" ? " active" : ""}" data-feed-filter="all">All</button>
            <button type="button" class="feed-filter${conflictFeedFilter === "aware" ? " active" : ""}" data-feed-filter="aware">Declared conflict</button>
            <button type="button" class="feed-filter${conflictFeedFilter === "excerpt" ? " active" : ""}" data-feed-filter="excerpt">With text excerpt</button>
          </div>
        </div>
        <div class="conflict-table-wrap">
          <table class="conflict-table">
            <thead><tr><th>Date</th><th>MEP</th><th>Role / file</th><th>Conflict?</th></tr></thead>
            <tbody>${feedHtml}</tbody>
          </table>
        </div>
      </article>
      <article class="conflicts-card conflicts-wide">
        <h3>MEPs to watch</h3>
        <p class="meta card-note">Sorted by self-declared conflicts, then dossier volume</p>
        <div class="top-mep-list">${topHtml}</div>
      </article>
    </div>`;

  box.querySelectorAll(".dossier-row").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      void applyProcedureFilter(btn.dataset.procedure);
    });
  });

  document.getElementById("copy-procedure-link")?.addEventListener("click", () => {
    if (activeConflictProcedure) copyProcedureLink(activeConflictProcedure);
  });

  document.getElementById("clear-procedure-filter")?.addEventListener("click", () => {
    void applyProcedureFilter("");
  });

  box.querySelectorAll("[data-feed-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      conflictFeedFilter = btn.dataset.feedFilter;
      renderConflictsDashboard(summary);
    });
  });

  box.querySelectorAll("[data-mep-id]").forEach((el) => {
    el.addEventListener("click", () => {
      openMepDetail(el.dataset.mepId, { tab: "conflicts" });
      document.getElementById("profiles").scrollIntoView({ behavior: "smooth" });
    });
  });
}

function renderConflictCards(conflicts) {
  if (!conflicts?.length) {
    return '<p class="meta">No dossier conflict declarations on record for this MEP.</p>';
  }
  return `<div class="conflict-cards">${conflicts
    .map(
      (c, i) => {
      const oeil = procedureOeilUrl(c.procedure);
      return `
    <article class="conflict-card${c.awareness_of_conflict ? " aware" : ""}" style="--i:${i}">
      <div class="conflict-card-head">
        <span class="conflict-date">${escapeHtml(c.date || "—")}</span>
        ${c.awareness_of_conflict ? '<span class="badge-conflict aware">Declared conflict</span>' : '<span class="badge-conflict clear">No conflict</span>'}
      </div>
      <h4>${escapeHtml(c.role || "Dossier role")}</h4>
      ${c.procedure ? `<p class="procedure-code">${escapeHtml(c.procedure)}${oeil ? ` · ${sourceLink(oeil, "OEIL")}` : ""}</p>` : ""}
      <p class="meta conflict-title">${escapeHtml(c.title || "")}</p>
      ${c.pdf_excerpt ? `<details class="pdf-excerpt"><summary>Declaration text</summary><pre>${escapeHtml(c.pdf_excerpt)}</pre></details>` : ""}
      ${c.source_url ? `<div class="source-chip-row">${sourceLink(c.source_url, "Official PDF")}</div>` : ""}
    </article>`;
    })
    .join("")}</div>`;
}

function coveragePct(part, total) {
  if (!total) return 0;
  return Math.round((100 * part) / total);
}

function renderAnalytics(analytics) {
  const box = document.getElementById("analytics-dashboard");
  if (!box || !analytics) return;

  const cov = analytics.coverage || {};
  const flows = analytics.flow_totals || {};
  const flowMax = Math.max(...Object.values(flows), 1);
  const tags = Object.entries(analytics.tag_counts || {}).sort((a, b) => b[1] - a[1]);
  const tagMax = tags[0]?.[1] || 1;
  const income = analytics.income_buckets || {};

  let flowHtml = "";
  Object.entries(flows).forEach(([key, val]) => {
    const label = analytics.flow_labels?.[key] || FLOW_LABELS[key] || key;
    flowHtml += `<button type="button" class="analytics-bar-row" data-jump="profiles" title="Open MEP explorer">
      <span class="analytics-bar-label">${escapeHtml(label)}</span>
      <span class="analytics-bar-track"><span class="analytics-bar-fill flow-${escapeHtml(key)}" style="width:${(100 * val) / flowMax}%"></span></span>
      <strong>${fmt(val)}</strong>
    </button>`;
  });

  let tagHtml = "";
  tags.slice(0, 10).forEach(([tag, count]) => {
    tagHtml += `<button type="button" class="analytics-bar-row" data-lobby-tag="${escapeHtml(tag)}" title="Filter register by topic">
      <span class="analytics-bar-label">${escapeHtml(tagLabel(tag))}</span>
      <span class="analytics-bar-track"><span class="analytics-bar-fill tag" style="width:${(100 * count) / tagMax}%"></span></span>
      <strong>${fmt(count)}</strong>
    </button>`;
  });

  let topOrgHtml = "";
  (analytics.top_linked_orgs || []).slice(0, 8).forEach((row) => {
    topOrgHtml += `<button type="button" class="top-org-row" data-org-name="${escapeHtml(row.name)}">
      <span>${escapeHtml(row.name)}</span><strong>${row.link_count}</strong>
    </button>`;
  });

  let cabinetHtml = "";
  const cabinets = (DATA.ecMeetings?.by_cabinet || []).slice(0, 12);
  const cabMax = Math.max(...cabinets.map((c) => c.meeting_count), 1);
  cabinets.forEach((c) => {
    const label = decodeHtml(c.cabinet || "");
    cabinetHtml += `<div class="cabinet-bar-row" title="${escapeHtml(label)}">
      <span class="cabinet-label">${escapeHtml(label.length > 52 ? `${label.slice(0, 52)}…` : label)}</span>
      <span class="analytics-bar-track"><span class="analytics-bar-fill cabinet" style="width:${(100 * c.meeting_count) / cabMax}%"></span></span>
      <strong>${fmt(c.meeting_count)}</strong>
    </div>`;
  });

  let loyaltyHtml = "";
  const voting = analytics.voting;
  if (voting?.lowest_loyalty?.length) {
    voting.lowest_loyalty.slice(0, 10).forEach((r) => {
      const mep = DATA.mepIndex.find((x) => x.id === String(r.mep_id));
      loyaltyHtml += `<button type="button" class="gifts-row" data-mep-id="${escapeHtml(r.mep_id)}">
        <span><strong>${escapeHtml(mep?.name || r.name || r.mep_id)}</strong> <span class="meta">${escapeHtml(mep?.group || r.group_code || "")} · ${fmt(r.with_group)} of ${fmt(r.with_group + r.against_group)} votes with group</span></span>
        <strong>${formatPct(r.group_loyalty)}</strong>
      </button>`;
    });
  }

  let footprintHtml = "";
  (analytics.lobby_footprint?.by_tag || []).slice(0, 8).forEach((row) => {
    footprintHtml += `<div class="footprint-row">
      <span class="analytics-bar-label">${escapeHtml(tagLabel(row.tag))}</span>
      <span class="meta">${fmt(row.register_orgs)} tagged orgs · ${fmt(row.ec_meetings)} EC meetings · ${fmt(row.mep_link_mentions)} MEP links</span>
    </div>`;
  });

  box.innerHTML = `
    <div class="analytics-grid">
      <article class="analytics-card">
        <h3>In this archive</h3>
        <ul class="coverage-stats coverage-stats-hero">
          <li><strong>${fmt(cov.mep_published)}</strong> MEPs with declaration data</li>
          <li><strong>${fmt(cov.mep_wmm)}</strong> with Where's My MEP profiles</li>
          <li><strong>${fmt(cov.with_paid_roles)}</strong> with paid outside roles</li>
          <li>${cov.mep_meetings_collected ? `<strong>${fmt(cov.with_meetings)}</strong> of ${fmt(cov.mep_meetings_collected)} collected MEPs with declared meetings` : "Declared MEP meetings: not collected yet"}</li>
          <li><strong>${fmt(cov.with_conflicts)}</strong> with dossier conflict rows</li>
          <li><strong>${fmt(analytics.network?.edge_count || 0)}</strong> declaration network ties</li>
        </ul>
      </article>
      <article class="analytics-card">
        <h3>Money flows (all MEP links)</h3>
        <div class="analytics-bars">${flowHtml || '<p class="meta">No flow data</p>'}</div>
      </article>
      <article class="analytics-card">
        <h3>Register topics</h3>
        <div class="analytics-bars">${tagHtml}</div>
      </article>
      <article class="analytics-card">
        <h3>Most-linked organisations</h3>
        <p class="meta card-note">From MEP declarations — click to inspect</p>
        <div class="top-org-list">${topOrgHtml || '<p class="meta">—</p>'}</div>
      </article>
      <article class="analytics-card analytics-card-wide">
        <h3>Commission meetings by cabinet</h3>
        <p class="meta card-note">EU transparency log (dataset 2429) — where lobbyists meet</p>
        <div class="cabinet-bars">${cabinetHtml || '<p class="meta">No EC meeting data in this build.</p>'}</div>
      </article>
      <article class="analytics-card analytics-card-wide">
        <h3>Outside income bands (declared max €/yr)</h3>
        <div class="income-grid">
          <div class="income-cell"><strong>${fmt(income.none)}</strong><span>None declared</span></div>
          <div class="income-cell"><strong>${fmt(income.under_10k)}</strong><span>Under €10k</span></div>
          <div class="income-cell"><strong>${fmt(income["10k_50k"])}</strong><span>€10k–50k</span></div>
          <div class="income-cell"><strong>${fmt(income.over_50k)}</strong><span>Over €50k</span></div>
        </div>
        ${analytics.ec_meetings_total ? `<p class="meta" style="margin-top:0.75rem">Commission transparency log: <strong>${fmt(analytics.ec_meetings_total)}</strong> lobby meetings on record.</p>` : ""}
      </article>
      ${loyaltyHtml ? `<article class="analytics-card">
        <h3>Lowest group loyalty, current term</h3>
        <p class="meta card-note">Share of roll-call votes since ${escapeHtml(voting.since || "2024-07-16")} in which the MEP voted like the majority of their political group. Non-attached MEPs have no group and are left out, as are MEPs with fewer than ${fmt(voting.ranking_min_votes || 500)} votes cast. Voting against one's group is a normal part of parliamentary work; this figure says nothing about integrity.</p>
        <div class="gifts-list">${loyaltyHtml}</div>
        <p class="meta odbl-note">Source: ${escapeHtml(voting.source || "HowTheyVote.eu")} · ${escapeHtml(voting.license || "ODbL")}${DATA.votingSummary?.fetched_at ? ` · data as of ${escapeHtml(DATA.votingSummary.fetched_at.slice(0, 10))}` : ""}</p>
      </article>` : ""}
      ${footprintHtml ? `<article class="analytics-card analytics-card-wide">
        <h3>Lobby footprint by topic</h3>
        <p class="meta card-note">Tagged register orgs cross-referenced with EC meetings and MEP declaration links</p>
        <div class="footprint-list">${footprintHtml}</div>
      </article>` : ""}
    </div>`;

  box.querySelectorAll("[data-lobby-tag]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("lobby-tag").value = btn.dataset.lobbyTag;
      lobbyShown = LOBBY_PAGE;
      document.getElementById("lobby").scrollIntoView({ behavior: "smooth" });
      renderLobbyTagChips();
      renderLobbyList();
      toast(`Register: ${tagLabel(btn.dataset.lobbyTag)}`);
    });
  });

  box.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.jump)?.scrollIntoView({ behavior: "smooth" });
    });
  });

  box.querySelectorAll("[data-org-name]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const org = findOrgByName(btn.dataset.orgName);
      if (org) {
        document.getElementById("lobby").scrollIntoView({ behavior: "smooth" });
        openOrgPreview(org);
      } else {
        document.getElementById("lobby-search").value = btn.dataset.orgName;
        document.getElementById("lobby").scrollIntoView({ behavior: "smooth" });
        lobbyShown = LOBBY_PAGE;
        renderLobbyList();
      }
    });
  });

  box.querySelectorAll(".gifts-row").forEach((btn) => {
    btn.addEventListener("click", () => {
      openMepDetail(btn.dataset.mepId, { tab: "income" });
      document.getElementById("profiles").scrollIntoView({ behavior: "smooth" });
    });
  });

}

function setupScrollSpy() {
  const links = [...document.querySelectorAll(".main-nav a[data-nav], .mobile-nav a[data-nav]")];
  const sections = links
    .map((a) => document.getElementById(a.dataset.nav))
    .filter(Boolean);

  const obs = new IntersectionObserver(
    (entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;
      links.forEach((a) => a.classList.toggle("active", a.dataset.nav === visible.target.id));
    },
    { rootMargin: "-30% 0px -55% 0px", threshold: [0, 0.2, 0.5] }
  );
  sections.forEach((s) => obs.observe(s));
}

function renderChipRow(containerId, groups, { onSelect, activeValue, allLabel = "All", labelFn, colorFn }) {
  const box = document.getElementById(containerId);
  if (!box) return;
  box.innerHTML = "";

  const mk = (code, label) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip" + (activeValue === code ? " active" : "");
    btn.textContent = label;
    if (code) {
      const c = colorFn ? colorFn(code) : groupColor(code);
      if (c && activeValue === code) btn.style.background = `${c}33`;
      if (c) btn.style.borderColor = activeValue === code ? c : "";
    }
    btn.addEventListener("click", () => onSelect(code));
    return btn;
  };

  box.appendChild(mk("", allLabel));
  groups.forEach((g) => box.appendChild(mk(g, labelFn ? labelFn(g) : g)));
}

function renderCommitteeChips() {
  const counts = {};
  DATA.mepIndex.forEach((m) => {
    (m.committee_codes || []).forEach((c) => {
      counts[c] = (counts[c] || 0) + 1;
    });
  });
  const codes = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([c]) => c);
  renderChipRow("profile-committee-chips", codes, {
    activeValue: activeCommittee,
    allLabel: "All committees",
    labelFn: (c) => c,
    onSelect: (code) => {
      activeCommittee = code;
      profileShown = PROFILE_PAGE;
      renderCommitteeChips();
      renderProfileList();
    },
  });
}

function opensanctionsUrl(os) {
  const id = os?.id || os?.opensanctions_id;
  if (!id) return null;
  return `https://www.opensanctions.org/entities/${encodeURIComponent(id)}/`;
}

function fillHiddenSelect(selectId, groups) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  groups.forEach((g) => {
    const opt = document.createElement("option");
    opt.value = g;
    opt.textContent = g;
    sel.appendChild(opt);
  });
}

function filteredProfileIndex() {
  const q = document.getElementById("profile-search").value.trim().toLowerCase();
  const grp = document.getElementById("profile-group").value;
  const paidOnly = document.getElementById("profile-paid-only").checked;
  const conflictsOnly = document.getElementById("profile-conflicts-only")?.checked;
  const sort = document.getElementById("profile-sort").value;

  let rows = DATA.mepIndex.filter((m) => {
    if (showSavedOnly && !savedMeps.has(m.id)) return false;
    if (grp && m.group !== grp) return false;
    if (paidOnly && !(m.links_paid > 0 || (m.outside_income_max || 0) > 0)) return false;
    if (conflictsOnly && !(m.conflicts > 0)) return false;
    if (activeCommittee && !(m.committee_codes || []).includes(activeCommittee)) return false;
    if (activeProcedure && !(m.procedures || []).includes(activeProcedure)) return false;
    if (!q) return true;
    return [m.name, m.country, m.group, m.party, ...(m.committee_codes || []), ...(m.procedures || [])].join(" ").toLowerCase().includes(q);
  });

  rows.sort((a, b) => {
    if (sort === "name") return (a.name || "").localeCompare(b.name || "");
    if (sort === "outside_income") return (b.outside_income_max || 0) - (a.outside_income_max || 0);
    if (sort === "links_total") return (b.links_total || 0) - (a.links_total || 0);
    if (sort === "conflicts") return (b.conflicts || 0) - (a.conflicts || 0);
    if (sort === "conflicts_aware") return (b.conflicts_aware || 0) - (a.conflicts_aware || 0) || (b.conflicts || 0) - (a.conflicts || 0);
    return (b.links_paid || 0) - (a.links_paid || 0);
  });
  return rows;
}

function renderActiveFilters() {
  const box = document.getElementById("active-filters");
  if (!box) return;
  const pills = [];
  const q = document.getElementById("profile-search").value.trim();
  const grp = document.getElementById("profile-group").value;
  const paidOnly = document.getElementById("profile-paid-only").checked;

  if (q) pills.push({ label: `"${q}"`, clear: () => { document.getElementById("profile-search").value = ""; } });
  if (grp) pills.push({ label: grp, clear: () => setProfileGroupFn?.("") });
  if (paidOnly) pills.push({ label: "Paid only", clear: () => { document.getElementById("profile-paid-only").checked = false; } });
  if (showSavedOnly) pills.push({ label: "★ Saved", clear: () => { showSavedOnly = false; document.getElementById("profile-saved-chip").classList.remove("active"); } });
  if (document.getElementById("profile-conflicts-only")?.checked) {
    pills.push({ label: "Conflicts", clear: () => { showConflictsOnly = false; document.getElementById("profile-conflicts-only").checked = false; } });
  }
  if (activeCommittee) {
    pills.push({ label: activeCommittee, clear: () => { activeCommittee = ""; renderCommitteeChips(); } });
  }
  if (activeProcedure) {
    pills.push({
      label: activeProcedure,
      clear: () => {
        void applyProcedureFilter("");
      },
    });
  }

  if (!pills.length) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }

  box.classList.remove("hidden");
  box.innerHTML = pills
    .map(
      (p, i) =>
        `<span class="filter-pill">${escapeHtml(p.label)}<button type="button" data-i="${i}" aria-label="Remove filter">×</button></span>`
    )
    .join("");

  box.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      pills[Number(btn.dataset.i)].clear();
      profileShown = PROFILE_PAGE;
      renderProfileList();
    });
  });
}

function renderProfileList() {
  const rows = filteredProfileIndex();
  const list = document.getElementById("profile-list");
  list.innerHTML = "";

  if (!rows.length) {
    list.innerHTML = `<p class="meta" style="padding:1rem">No MEPs match your filters.</p>`;
  }

  rows.slice(0, profileShown).forEach((m, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mep-item" + (activeMepId === m.id ? " active" : "") + (listFocusIndex === i ? " focused" : "");
    btn.style.setProperty("--i", i);
    btn.dataset.index = i;
    btn.setAttribute("role", "option");
    const color = groupColor(m.group);
    const paidPct = m.links_total ? Math.round(((m.links_paid || 0) / m.links_total) * 100) : 0;
    const committeeMini = (m.committee_codes || [])
      .slice(0, 2)
      .map((c) => `<span class="committee-mini" title="${escapeHtml(committeeLabel(c))}">${escapeHtml(c)}</span>`)
      .join("");
    btn.innerHTML = `
      <span class="mep-avatar" style="border-color:${color};color:${color}">${escapeHtml((m.name || "?").slice(0, 2))}${savedMeps.has(m.id) ? '<span class="saved-dot">★</span>' : ""}</span>
      <span>
        <div class="mep-item-name">${escapeHtml(m.name)}${m.opensanctions ? '<span class="list-tag os">PEP</span>' : ""}</div>
        <div class="mep-item-meta">${escapeHtml(m.country || "")} · ${escapeHtml(m.group || "")}${committeeMini ? `<span class="mep-committees">${committeeMini}</span>` : ""}</div>
      </span>
      <span class="mep-item-stats">
        <strong>${m.links_paid || 0}</strong>
        ${m.links_total || 0} links
        ${m.conflicts ? `<span class="mini-conflict">${m.conflicts}⚠</span>` : ""}
        <span class="link-bar"><span class="link-bar-fill" style="width:${paidPct}%"></span></span>
      </span>`;
    btn.addEventListener("click", () => openMepDetail(m.id));
    btn.addEventListener("mouseenter", () => {
      if (!mepCache[m.id]) loadJson(`data/mep/${m.id}.json`).then((data) => { mepCache[m.id] = data; }).catch(() => {});
    });
    list.appendChild(btn);
  });

  renderActiveFilters();

  const documented = DATA.mepIndex.filter((x) => x.status === "published" || x.status === "clean").length;
  const totalMeps = DATA.stats?.mep_count || DATA.mepIndex.length;
  document.getElementById("profile-progress").textContent =
    `${fmt(rows.length)} shown · ${documented} with declaration data · ${fmt(totalMeps)} indexed`;

  document.getElementById("profile-more").classList.toggle("hidden", profileShown >= rows.length);

  const hint = document.getElementById("mobile-explorer-hint");
  if (hint) hint.classList.toggle("hidden", !!activeMepId);
}

function renderMepDetailContent(m) {
  const color = groupColor(m.political_group);
  const byFlow = {};
  (m.lobby_links || []).forEach((l) => {
    const f = l.flow || l.link_type || "other";
    (byFlow[f] ||= []).push(l);
  });

  const tabs = [{ id: "all", label: "All", count: (m.lobby_links || []).length }, ...FLOW_ORDER.filter((f) => byFlow[f]?.length).map((f) => ({
    id: f,
    label: FLOW_LABELS[f] || f,
    count: byFlow[f].length,
  }))];

  activeFlowTab = tabs.some((t) => t.id === activeFlowTab) ? activeFlowTab : "all";

  let tabsHtml = `<div class="flow-tabs">`;
  tabs.forEach((t) => {
    tabsHtml += `<button type="button" class="flow-tab${activeFlowTab === t.id ? " active" : ""}" data-flow-tab="${t.id}">${escapeHtml(t.label)}<span class="count">${t.count}</span></button>`;
  });
  tabsHtml += "</div>";

  const showFlows = activeFlowTab === "all" ? FLOW_ORDER : [activeFlowTab];
  let cards = "";
  showFlows.forEach((f) => {
    (byFlow[f] || []).forEach((l, i) => {
      cards += `<article class="flow-card clickable" data-flow="${escapeHtml(f)}" data-org="${escapeHtml(l.organization || "")}" style="--i:${i}">
        <div class="flow-card-head">
          <strong>${escapeHtml(l.organization)}</strong>
          ${evidenceBadge(l.evidence_level)}
        </div>
        ${l.plain_label ? `<span class="meta">${escapeHtml(l.plain_label)}</span>` : ""}
        ${l.amount ? `<span class="flow-amount">${formatEur(l.amount)}</span>` : ""}
        ${l.date ? `<span class="meta flow-date">${escapeHtml(l.date)}</span>` : ""}
        ${l.source_url ? `<div class="source-chip-row">${sourceLink(l.source_url, l.source_title || "Source")}</div>` : ""}
      </article>`;
    });
  });

  const glance = (m.money_at_a_glance || []).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  const paid = (m.lobby_links || []).filter((l) => ["receives", "meets", "advisory_paid", "member_paid"].includes(l.flow)).length;
  const isSaved = savedMeps.has(String(m.id || m.mep_identifier));
  const inCompare = compareIds.some((x) => x.id === String(m.id || m.mep_identifier));

  const layers = m.data_layers || {};
  const layerPills = [
    layers.wmm ? "WMM" : null,
    layers.ep_declarations ? "EP declarations" : null,
    layers.curated_manual ? "Curated" : null,
  ].filter(Boolean);
  const layersHtml = layerPills.length
    ? `<div class="data-layers">${layerPills.map((x) => `<span class="layer-pill">${escapeHtml(x)}</span>`).join("")}</div>`
    : "";

  const conflicts = m.conflicts || [];
  const conflictCount = m.conflict_count ?? conflicts.length;

  const profileTabs = [
    { id: "overview", label: "Overview" },
    { id: "links", label: "Organisations", count: (m.lobby_links || []).length },
    { id: "income", label: "Income", count: (m.outside_activities || []).length + (m.gifts_hospitality || []).length },
    { id: "meetings", label: "Meetings", count: m.ep_meetings?.collected ? m.ep_meetings.count : null },
    { id: "interests", label: "Declared interests", count: m.interests ? m.interests.outside_roles + m.interests.holdings + m.interests.third_party_support + m.interests.paid_events : null },
    { id: "filevotes", label: "Declared files", count: (m.declared_file_votes || []).length },
    { id: "assistants", label: "Assistants", count: m.assistants ? m.assistants.groups.reduce((a, g) => a + g.names.length, 0) : null },
    { id: "conflicts", label: "Conflicts", count: conflictCount },
  ];

  let profileTabsHtml = `<div class="profile-view-tabs">`;
  profileTabs.forEach((t) => {
    profileTabsHtml += `<button type="button" class="profile-view-tab${activeProfileTab === t.id ? " active" : ""}" data-profile-tab="${t.id}">${escapeHtml(t.label)}${t.count != null ? `<span class="count">${t.count}</span>` : ""}</button>`;
  });
  profileTabsHtml += "</div>";

  const badgesHtml = (m.badges || []).length
    ? `<div class="badge-row">${m.badges.map((b) => `<span class="mep-badge">${escapeHtml(b)}</span>`).join("")}</div>`
    : "";
  const mandateHtml =
    m.mandate_active === false
      ? `<p class="mandate-alert">Mandate ended${m.mandate_ended ? ` · ${escapeHtml(m.mandate_ended)}` : ""}</p>`
      : "";
  const committeesHtml = (m.committees || []).length
    ? `<div class="committee-row"><span class="meta">Committees:</span> ${m.committees.map((c) => `<span class="committee-chip">${escapeHtml(c)}</span>`).join("")}</div>`
    : "";
  const epf = m.europarty_funding;
  const partyFundHtml = epf
    ? `<div class="party-fund-box"><span class="meta">Europarty (APPF ${epf.financial_year || "2024"})</span><strong>${escapeHtml(epf.party || epf.abbreviation || "")}</strong><span class="meta">Legal contributions €${fmt(Math.round(epf.contributions_legal_persons_eur || 0))}</span></div>`
    : "";
  const osUrl = opensanctionsUrl(m.opensanctions);
  const osHtml = osUrl
    ? `<p class="opensanctions-link">${sourceLink(osUrl, "OpenSanctions PEP profile")}${(m.opensanctions?.topics || []).length ? `<span class="meta"> · ${escapeHtml((m.opensanctions.topics || []).join(", "))}</span>` : ""}</p>`
    : "";
  const voting = m.voting;
  const listed = voting ? (voting.votes_cast || 0) + (voting.did_not_vote || 0) : 0;
  const loyaltyText =
    voting?.group_loyalty != null
      ? `group loyalty <strong>${formatPct(voting.group_loyalty)}</strong> (${fmt(voting.with_group)} of ${fmt(voting.with_group + voting.against_group)} votes with the group majority)`
      : "group loyalty not applicable (non-attached member)";
  const votingHtml = listed
    ? `<div class="voting-box"><span class="meta">Roll-call votes this term, since ${escapeHtml(DATA.votingSummary?.since || "2024-07-16")} (HowTheyVote, ODbL)</span><p>Turnout <strong>${formatPct(voting.turnout)}</strong> (voted in ${fmt(voting.votes_cast)} of ${fmt(listed)}) · ${loyaltyText}</p><p class="meta">Turnout counts for, against and abstain as voting. "Did not vote" can mean absent or present without voting.</p></div>`
    : "";
  const ext = m.external_links || {};
  const extHtml =
    ext.howtheyvote || ext.parltrack
      ? `<div class="source-chip-row">${ext.howtheyvote ? sourceLink(ext.howtheyvote, "HowTheyVote") : ""}${ext.parltrack ? sourceLink(ext.parltrack, "Parltrack") : ""}</div>`
      : "";

  let overviewPane = `
    ${mandateHtml}
    ${badgesHtml}
    ${committeesHtml}
    ${osHtml}
    ${votingHtml}
    ${extHtml}
    ${glance ? `<ul class="glance-list">${glance}</ul>` : ""}
    ${m.summary ? `<p class="meta profile-summary">${escapeHtml(m.summary)}</p>` : ""}
    ${partyFundHtml}
    <div class="metric-strip metric-strip-compact">
      <div class="metric-box"><strong>${conflictCount}</strong><span>Dossier rows</span></div>
      <div class="metric-box"><strong>${m.declarations_meta?.financial_pdf_count ?? 0}</strong><span>Financial PDFs</span></div>
      <div class="metric-box"><strong>${m.ep_meetings?.collected ? m.ep_meetings.count : "n/c"}</strong><span>${m.ep_meetings?.collected ? "Declared meetings" : "Meetings not collected"}</span></div>
    </div>`;

  let incomePane = "";
  const activities = m.outside_activities || [];
  const gifts = m.gifts_hospitality || [];
  if (activities.length) {
    incomePane += `<h4 class="pane-subtitle">Outside activities</h4><div class="income-list">${activities
      .map(
        (a) => `<div class="income-row"><strong>${escapeHtml(a.role || "Role")}</strong><span class="meta">${escapeHtml(FLOW_LABELS[a.flow] || a.flow || "")}${a.income_eur ? ` · ${formatEur(a.income_eur)}` : ""}</span></div>`
      )
      .join("")}</div>`;
  }
  if (gifts.length) {
    incomePane += `<h4 class="pane-subtitle">Gifts & hospitality</h4><div class="income-list">${gifts
      .map((g) => `<div class="income-row"><span>${escapeHtml(g.line || g.role || "Gift")}</span>${g.amount_eur ? `<strong>${formatEur(g.amount_eur)}</strong>` : `<span class="meta">${escapeHtml(g.income_label || "")}</span>`}</div>`)
      .join("")}</div>`;
  }
  if (!incomePane) incomePane = '<p class="meta">No outside income rows exported for this MEP.</p>';
  const meetingsPane = renderMepMeetings(m);
  const interestsPane = renderMepInterests(m);
  const fileVotesPane = renderDeclaredFileVotes(m);
  const assistantsPane = renderAssistants(m);

  let linksPane = `${tabsHtml}<div class="flow-cards">${cards || '<p class="meta">No organisation links in declarations.</p>'}</div>`;
  let conflictsPane = renderConflictCards(conflicts);

  return `
    <div class="preview-header">
      <span class="mep-avatar" style="border-color:${color};color:${color}">${escapeHtml(m.initials || (m.name || "?").slice(0, 2))}</span>
      <div style="flex:1">
        <h3>${escapeHtml(m.name)}</h3>
        <p class="meta">${escapeHtml(m.political_group || "")} · ${escapeHtml(m.country || "")} · ${escapeHtml(m.national_party || "")}</p>
        ${layersHtml}
      </div>
      <div class="preview-actions">
        <button type="button" class="btn btn-icon btn-ghost${isSaved ? " active" : ""}" data-action="save" title="Bookmark">★</button>
        <button type="button" class="btn btn-icon btn-ghost${inCompare ? " active" : ""}" data-action="compare" title="Compare">⇄</button>
        <button type="button" class="btn btn-icon btn-ghost" data-action="copy" title="Copy link">⧉</button>
      </div>
    </div>
    <div class="metric-strip">
      <div class="metric-box"><strong>${paid}</strong><span>Paid / meet</span></div>
      <div class="metric-box"><strong>${(m.lobby_links || []).length}</strong><span>Total links</span></div>
      <div class="metric-box"><strong>${conflictCount}</strong><span>Dossier rows</span></div>
    </div>
    ${m.profile_url ? `<div class="source-chip-row">${sourceLink(m.profile_url, "EP profile")}${m.declarations_url ? sourceLink(m.declarations_url, "Declarations") : ""}</div>` : ""}
    ${profileTabsHtml}
    <div class="profile-pane${activeProfileTab === "overview" ? " active" : ""}" data-pane="overview">${overviewPane}</div>
    <div class="profile-pane${activeProfileTab === "links" ? " active" : ""}" data-pane="links">${linksPane}</div>
    <div class="profile-pane${activeProfileTab === "income" ? " active" : ""}" data-pane="income">${incomePane}</div>
    <div class="profile-pane${activeProfileTab === "meetings" ? " active" : ""}" data-pane="meetings">${meetingsPane}</div>
    <div class="profile-pane${activeProfileTab === "interests" ? " active" : ""}" data-pane="interests">${interestsPane}</div>
    <div class="profile-pane${activeProfileTab === "filevotes" ? " active" : ""}" data-pane="filevotes">${fileVotesPane}</div>
    <div class="profile-pane${activeProfileTab === "assistants" ? " active" : ""}" data-pane="assistants">${assistantsPane}</div>
    <div class="profile-pane${activeProfileTab === "conflicts" ? " active" : ""}" data-pane="conflicts">${conflictsPane}</div>
  `;
}

const DPI_SECTIONS = [
  ["paid_outside_activities", "Paid activities alongside the mandate"],
  ["memberships_and_other_activities", "Board memberships and other outside activities"],
  ["holdings", "Holdings in companies or partnerships"],
  ["third_party_support", "Support from third parties (staff, money, material)"],
  ["other_interests", "Other interests"],
  ["previous_occupations", "Occupations in the three years before taking office"],
  ["additional_information", "Additional information"],
];
const PERIOD_LABEL = { monthly: "per month", yearly: "per year", one_off: "one-off", per_session: "per session" };

function renderMepInterests(m) {
  const s = m.interests;
  if (!s) return '<p class="meta">No readable declaration of private interests for this MEP.</p>';
  const item = (it) => {
    const money =
      it.amount != null
        ? `<strong>${escapeHtml(fmt(it.amount))} ${escapeHtml(it.currency || "")}</strong> ${escapeHtml(PERIOD_LABEL[it.period] || "")}`
        : it.unpaid
          ? '<span class="meta">no income declared</span>'
          : "";
    return `<div class="income-row"><div>${escapeHtml(it.text || "")} ${money}</div><div class="meta source-line-inline">Source line: ${escapeHtml(it.source_line || "")}</div></div>`;
  };
  const sections = DPI_SECTIONS.filter(([k]) => (s.sections?.[k] || []).length)
    .map(([k, label]) => `<h4 class="pane-subtitle">${escapeHtml(label)}</h4><div class="income-list">${s.sections[k].map(item).join("")}</div>`)
    .join("");
  const events = (s.attendance || [])
    .map((a) => {
      const who = (a.third_parties || [])
        .map((t) => `<button type="button" class="linked-org-btn" data-register-id="${escapeHtml(t.register_id)}">${escapeHtml(t.name || t.register_id)}</button>`)
        .join(", ");
      const when = a.attended_from ? `${a.attended_from}${a.attended_to && a.attended_to !== a.attended_from ? ` to ${a.attended_to}` : ""}` : "dates given in the PDF";
      return `<div class="income-row"><div><span class="badge-evidence documented">Declared event</span> ${escapeHtml(when)}${who ? ` · paid by ${who}` : " · third party named in the PDF only"}</div><div class="meta">${sourceLink(a.pdf_url, "Attendance declaration PDF")}</div></div>`;
    })
    .join("");
  return `<p class="meta">The member’s own declaration of private interests${s.declared_on ? `, dated ${escapeHtml(s.declared_on)}` : ""}${s.is_latest_filed === false ? " (the newest filed version has no readable text, so the previous one is shown)" : ""}. Each item shows the exact line it was read from.</p>
    <div class="metric-strip metric-strip-compact">
      <div class="metric-box"><strong>${s.annual_outside_income_eur ? formatEur(s.annual_outside_income_eur) : "—"}</strong><span>Declared outside income per year (EUR, monthly/yearly amounts only)</span></div>
      <div class="metric-box"><strong>${s.outside_roles}</strong><span>Outside roles</span></div>
      <div class="metric-box"><strong>${s.paid_events}</strong><span>Events paid by third parties</span></div>
    </div>
    ${sections || '<p class="meta">The declaration lists no outside activities.</p>'}
    ${events ? `<h4 class="pane-subtitle">Events attended with travel or stay paid by a third party</h4><p class="meta">Organisation names appear only when the declaration gives a Transparency Register number.</p><div class="income-list">${events}</div>` : ""}
    <div class="source-chip-row">${sourceLink(s.dpi_url, "Source: declaration of private interests (PDF)")}<a class="source-chip" href="interests.html"><span class="source-chip-label">Compare all MEPs</span><span class="source-chip-domain">this site</span></a></div>`;
}

function renderAssistants(m) {
  const a = m.assistants;
  const epPage = m.declarations_url ? m.declarations_url.replace(/\/declarations$/, "/assistants") : "";
  if (!a) return `<p class="meta">No assistants listed in the collected data.</p>${epPage ? `<div class="source-chip-row">${sourceLink(epPage, "EP page: assistants")}</div>` : ""}`;
  const groups = a.groups
    .map((g) => `<h4 class="pane-subtitle">${escapeHtml(g.type)}</h4><div class="income-list">${g.names.map((n) => `<div class="income-row">${escapeHtml(n)}</div>`).join("")}</div>`)
    .join("");
  return `<p class="meta">Staff the Parliament lists on the MEP’s page, as copied by Parltrack${a.updated ? ` on ${escapeHtml(a.updated.slice(0, 10))}` : ""}. Names only; no other data is linked to them.</p>${groups}<div class="source-chip-row">${sourceLink(a.source_url, "Parltrack (ODbL)")}${epPage ? sourceLink(epPage, "EP page: assistants") : ""}</div>`;
}

const POSITION_LABEL = { FOR: "voted for", AGAINST: "voted against", ABSTENTION: "abstained", DID_NOT_VOTE: "did not vote" };

function renderDeclaredFileVotes(m) {
  const rows = m.declared_file_votes || [];
  if (!rows.length) return '<p class="meta">No conflict-of-interest declaration of this MEP is tied to a legislative file.</p>';
  const items = rows
    .map((r) => {
      const votes = (r.votes || []).length
        ? r.votes
            .map((v) => `<div class="meta">${escapeHtml(v.date)} · ${escapeHtml(v.title)}: <strong>${escapeHtml(POSITION_LABEL[v.position] || "no record")}</strong> <a href="${escapeHtml(v.url)}" target="_blank" rel="noopener noreferrer">vote record</a></div>`)
            .join("")
        : `<div class="meta">No main roll-call vote on this file after the declaration in the vote data${r.earlier_votes ? ` (${r.earlier_votes} earlier vote${r.earlier_votes > 1 ? "s" : ""} not paired)` : ""}.</div>`;
      return `<div class="income-row"><div><a href="files.html?f=${encodeURIComponent(r.procedure)}">${escapeHtml(r.reference || r.procedure)}</a> ${escapeHtml(r.title || "(title not in the vote data)")}</div><div class="meta">Declared ${escapeHtml(r.declared_on || "")} as ${escapeHtml(r.role || "")}: ${r.aware ? "declared a conflict" : "no conflict declared"} · ${sourceLink(r.source_url, "Declaration PDF")}</div>${votes}</div>`;
    })
    .join("");
  return `<p class="meta">What the member declared for each file and how the member voted in its main roll-call votes. These are two documented facts side by side, not a cause and effect.</p><div class="income-list">${items}</div>`;
}

function renderMepMeetings(m) {
  const em = m.ep_meetings || {};
  const epPage = m.declarations_url
    ? m.declarations_url.replace(/\/declarations$/, "/meetings/past")
    : `https://www.europarl.europa.eu/meps/en/${m.id}/meetings/past`;
  if (!em.collected) {
    return `<p class="meta">Meetings with interest representatives: not collected yet for this MEP. The Parliament publishes them on the MEP's own page.</p>
      <div class="source-chip-row">${sourceLink(epPage, "EP page: past meetings")}</div>`;
  }
  if (!em.count) {
    return `<p class="meta">The Parliament's page listed no declared meetings for this term when it was read${em.fetched_at ? ` (${escapeHtml(em.fetched_at.slice(0, 10))})` : ""}.</p>
      <div class="source-chip-row">${sourceLink(em.source_url || epPage, "EP page: past meetings")}</div>`;
  }
  const rows = em.meetings
    .map((mt) => {
      const who = (mt.attendees || [])
        .map((a) =>
          a.register_id
            ? `<button type="button" class="linked-org-btn" data-register-id="${escapeHtml(a.register_id)}" title="${a.link_basis === "ep_page_link" ? "Register entry linked on the EP page" : "Exact name match with one register entry"}">${escapeHtml(a.name)}</button>`
            : `<span>${escapeHtml(a.name)}</span>`
        )
        .join(", ");
      const extra = [mt.capacity, ...(mt.procedures || []), ...(mt.committees || []), mt.location].filter(Boolean).map(escapeHtml).join(" · ");
      return `<div class="income-row"><div><span class="badge-evidence documented">Declared meeting</span> ${who || "—"}</div><div class="meta">${escapeHtml(mt.date || "")}${mt.title ? ` · ${escapeHtml(mt.title)}` : ""}${extra ? ` · ${extra}` : ""}</div></div>`;
    })
    .join("");
  return `<p class="meta">Meetings the MEP declared on the Parliament's website (Rule 11). A declared meeting is a documented contact, not evidence of influence. Organisation names link to the register only when the EP page links the entry or the name matches exactly one register entry.</p>
    <div class="income-list">${rows}</div>
    <div class="source-chip-row">${sourceLink(em.source_url || epPage, "Source: EP page, past meetings")}</div>`;
}

function bindProfileTabs(root) {
  root.querySelectorAll("[data-profile-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeProfileTab = btn.dataset.profileTab;
      const m = mepCache[activeMepId];
      if (m) paintMepDetail(m);
    });
  });
}

function bindFlowTabs(root) {
  root.querySelectorAll("[data-flow-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFlowTab = btn.dataset.flowTab;
      const m = mepCache[activeMepId];
      if (m) paintMepDetail(m);
    });
  });
  root.querySelectorAll(".flow-card.clickable").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const org = findOrgByName(card.dataset.org);
      if (org) {
        openOrgPreview(org);
        toast(org.name);
      }
    });
  });
}

function bindPreviewActions(root, m) {
  root.querySelectorAll(".linked-org-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      location.hash = `#org/${encodeURIComponent(btn.dataset.registerId)}`;
    });
  });
  root.querySelector('[data-action="save"]')?.addEventListener("click", () => {
    toggleSaved(String(m.id));
    paintMepDetail(m);
    renderProfileList();
  });
  root.querySelector('[data-action="compare"]')?.addEventListener("click", () => {
    toggleCompare(String(m.id), m.name);
    paintMepDetail(m);
  });
  root.querySelector('[data-action="copy"]')?.addEventListener("click", () => copyMepLink(String(m.id)));
}

function paintMepDetail(m) {
  const html = renderMepDetailContent(m);
  const preview = document.getElementById("explorer-preview");
  preview.innerHTML = `<div class="preview-content">${html}</div>`;
  bindProfileTabs(preview);
  bindFlowTabs(preview);
  bindPreviewActions(preview, m);

  const drawerBody = document.getElementById("drawer-body");
  drawerBody.innerHTML = html;
  bindProfileTabs(drawerBody);
  bindFlowTabs(drawerBody);
  bindPreviewActions(drawerBody, m);
  document.getElementById("drawer-title").textContent = m.name || "MEP";
}

async function openMepDetail(id, options = {}) {
  activeMepId = id;
  activeFlowTab = "all";
  if (options.tab) activeProfileTab = options.tab;
  else if (!location.hash.includes("#conflicts")) activeProfileTab = "overview";
  setMepHash(id);
  pushRecent(id);
  document.querySelector(".drawer-eyebrow").textContent = "MEP profile";
  renderProfileList();

  if (isMobile()) {
    openDrawer();
    document.getElementById("drawer-body").innerHTML = `
      <div class="skeleton-block"></div><div class="skeleton-block short"></div><div class="skeleton-block"></div>`;
  } else {
    document.getElementById("explorer-preview").innerHTML = `
      <div class="preview-content"><div class="skeleton-block"></div><div class="skeleton-block"></div><div class="skeleton-block short"></div></div>`;
  }

  try {
    if (!mepCache[id]) mepCache[id] = await loadJson(`data/mep/${id}.json`);
    paintMepDetail(mepCache[id]);
  } catch (err) {
    const msg = `<p class="meta">Could not load: ${escapeHtml(err.message)}</p>`;
    document.getElementById("explorer-preview").innerHTML = `<div class="preview-content">${msg}</div>`;
    document.getElementById("drawer-body").innerHTML = msg;
  }
}

function openDrawer() {
  document.getElementById("mobile-nav")?.classList.add("hidden");
  document.body.classList.remove("mobile-nav-open");
  document.getElementById("nav-toggle")?.setAttribute("aria-expanded", "false");
  document.body.classList.add("drawer-open");
  document.getElementById("overlay").classList.remove("hidden");
  requestAnimationFrame(() => document.getElementById("overlay").classList.add("visible"));
  document.getElementById("mep-drawer").classList.add("open");
  document.getElementById("mep-drawer").setAttribute("aria-hidden", "false");
}

function closeDrawer() {
  document.body.classList.remove("drawer-open");
  document.getElementById("overlay").classList.remove("visible");
  document.getElementById("mep-drawer").classList.remove("open");
  document.getElementById("mep-drawer").setAttribute("aria-hidden", "true");
  setTimeout(() => document.getElementById("overlay").classList.add("hidden"), 300);
}

function renderConceptCards(items, box) {
  box.innerHTML = "";
  (items || []).forEach((g) => {
    const d = document.createElement("details");
    d.className = "accordion-item";
    if (g._generated) d.open = true;
    let body = "";
    if (g.summary) body += `<p>${escapeHtml(g.summary)}</p>`;
    if (g.body) body += `<p>${escapeHtml(g.body).replace(/\n/g, "<br>")}</p>`;
    if (g.bullets?.length) {
      body += "<ul>";
      g.bullets.forEach((b) => { body += `<li>${escapeHtml(b)}</li>`; });
      body += "</ul>";
    }
    if (g.sources?.length) {
      body += sourceLinksFromList(g.sources.map((s) => ({ url: s.url, label: s.label || s.title })));
    }
    d.innerHTML = `<summary>${escapeHtml(g.term)}</summary><div class="accordion-body">${body}</div>`;
    box.appendChild(d);
  });
}

function renderGlossary(curated) {
  renderConceptCards(curated.concepts || curated.glossary || [], document.getElementById("glossary-list"));
  const briefings = curated.topic_briefings || [];
  const wrap = document.getElementById("topic-briefings-wrap");
  if (briefings.length && wrap) {
    wrap.classList.remove("hidden");
    renderConceptCards(briefings, document.getElementById("topic-briefings"));
  } else if (wrap) {
    wrap.classList.add("hidden");
  }
}

function renderFundingCard(f, target) {
  const card = document.createElement("article");
  card.className = "funding-card";
  let links = f.links?.length
    ? sourceLinksFromList(f.links)
    : f.source_url
      ? sourceLinksFromList([{ url: f.source_url, label: f.source_label }])
      : "";
  card.innerHTML = `
    <span class="funding-badge">${f.kind === "register" ? "Register" : "Official"}</span>
    <span class="funding-amount">${escapeHtml(f.amount)}</span>
    <h4>${escapeHtml(f.label)}</h4>
    <p>${escapeHtml(f.detail || "")}</p>${links}`;
  target.appendChild(card);
}

function renderFunding(curated) {
  const official = document.getElementById("funding-official");
  const reference = document.getElementById("funding-reference");
  official.innerHTML = "";
  reference.innerHTML = "";
  (curated.funding_official || []).forEach((f) => renderFundingCard(f, official));
  (curated.funding_press || []).forEach((f) => renderFundingCard(f, reference));
  if (!(curated.funding_press || []).length) {
    reference.closest("details")?.classList.add("hidden");
  }
  renderAppfDonors();
}

function renderAppfChart(summary) {
  const chart = document.getElementById("appf-funding-chart");
  if (!chart) return;
  const rows = (summary || [])
    .map((r) => ({
      ...r,
      legal: (r.contributions_legal_persons_eur || 0) + (r.donations_legal_persons_eur || 0),
      natural: (r.contributions_natural_persons_eur || 0) + (r.donations_natural_persons_eur || 0),
    }))
    .filter((r) => r.legal + r.natural > 0)
    .sort((a, b) => b.legal + b.natural - (a.legal + a.natural))
    .slice(0, 10);
  const max = Math.max(...rows.map((r) => r.legal + r.natural), 1);
  chart.innerHTML =
    rows
      .map((r) => {
        const total = r.legal + r.natural;
        const pct = (100 * total) / max;
        const legalPct = total ? (100 * r.legal) / total : 0;
        return `<div class="appf-bar-row" title="${escapeHtml(r.party || "")}">
      <span class="appf-bar-label">${escapeHtml(r.abbreviation || r.party || "")}</span>
      <span class="appf-bar-track" style="width:${pct}%">
        <span class="appf-seg legal" style="width:${legalPct}%"></span>
        <span class="appf-seg natural" style="width:${100 - legalPct}%"></span>
      </span>
      <strong>${formatEur(total)}</strong>
    </div>`;
      })
      .join("") ||
    '<p class="meta">No APPF totals for this year.</p>';
}

function renderAppfDonors() {
  const panel = document.getElementById("appf-donors-panel");
  const list = document.getElementById("appf-donors-list");
  const yearSelect = document.getElementById("appf-year");
  if (!panel || !list || !DATA.appfFunding) return;
  const years = DATA.appfFunding.years || [];
  if (!years.length) {
    panel.classList.add("hidden");
    return;
  }
  if (yearSelect && !yearSelect.dataset.ready) {
    yearSelect.innerHTML = years.map((y) => `<option value="${y}">${y}</option>`).join("");
    yearSelect.dataset.ready = "1";
    appfYear = years[years.length - 1];
    yearSelect.value = appfYear;
    yearSelect.addEventListener("change", () => {
      appfYear = Number(yearSelect.value);
      renderAppfDonors();
    });
  }
  const year = appfYear || years[years.length - 1];
  const bucket = DATA.appfFunding.by_year?.[String(year)] || {};
  const donors = bucket.top_donors || [];
  if (!donors.length && !(bucket.summary || []).length) {
    panel.classList.add("hidden");
    return;
  }
  panel.classList.remove("hidden");
  if (yearSelect) yearSelect.value = year;
  renderAppfChart(bucket.summary || []);
  list.innerHTML = donors
    .slice(0, 24)
    .map(
      (d) => `<article class="donor-card"><span class="donor-party">${escapeHtml(d.party || "")}</span><strong>${escapeHtml(d.name || "")}</strong><span class="meta">${escapeHtml(d.country || "")}${d.amount_eur ? ` · ${formatEur(d.amount_eur)}` : ""} · ${escapeHtml(d.kind || "")}</span></article>`
    )
    .join("");
}

function renderGroupNarratives(curated) {
  const box = document.getElementById("groups-narratives");
  if (!box) return;
  const blocks = curated.groups || [];
  if (!blocks.length) {
    box.innerHTML = "";
    return;
  }
  let html = "";
  blocks.forEach((block) => {
    if (block.intro) html += `<p class="meta group-block-intro">${escapeHtml(block.intro.trim())}</p>`;
    (block.groups || []).forEach((g) => {
      if (!g.summary?.trim()) return;
      html += `<article class="group-narrative-card" data-group="${escapeHtml(g.code)}" style="--group-color:${groupColor(g.code)}">
        <header><span class="group-code">${escapeHtml(g.code)}</span><span class="meta">${escapeHtml(g.name || "")}</span></header>
        <p>${escapeHtml(g.summary.trim())}</p>
        <span class="meta narrative-cta">Explore group →</span>
      </article>`;
    });
  });
  box.innerHTML = html;
  box.querySelectorAll("[data-group]").forEach((card) => {
    card.addEventListener("click", () => applyGroupFilter(card.dataset.group));
  });
}

function renderEcosystem(curated) {
  const panel = document.getElementById("ecosystem-panel");
  const section = document.getElementById("ecosystem");
  if (!panel) return;
  const orgs = (curated.organizations || []).filter((o) => o.ecosystem || o.featured);
  if (!orgs.length) {
    section?.classList.add("hidden");
    panel.innerHTML = "";
    return;
  }
  section?.classList.remove("hidden");
  panel.innerHTML = orgs
    .map((o) => {
      const tags = (o.tags || []).map((t) => `<span class="tag">${tagLabel(t)}</span>`).join("");
      const reg = o.register_id ? DATA.browse.find((b) => b.register_id === o.register_id) : null;
      return `<article class="ecosystem-card" data-register-id="${escapeHtml(o.register_id || "")}">
        <span class="ecosystem-badge">${o.featured ? "Featured" : "Ecosystem"}</span>
        <h4>${escapeHtml(o.name || o.id)}</h4>
        <p class="meta">${escapeHtml(o.category || "")}</p>
        <p>${escapeHtml((o.summary || "").slice(0, 220))}</p>
        <div class="tags">${tags}</div>
        ${reg ? `<button type="button" class="btn btn-ghost btn-sm eco-open-reg">Open register entry</button>` : ""}
      </article>`;
    })
    .join("");
  panel.querySelectorAll(".eco-open-reg").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const card = e.target.closest(".ecosystem-card");
      const reg = DATA.browse.find((b) => b.register_id === card.dataset.registerId);
      if (reg) {
        document.getElementById("lobby").scrollIntoView({ behavior: "smooth" });
        openOrgPreview(reg);
      }
    });
  });
  panel.querySelectorAll(".ecosystem-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      const reg = DATA.browse.find((b) => b.register_id === card.dataset.registerId);
      if (reg) openOrgPreview(reg);
    });
  });
}

function renderGroupSummaries(curated) {
  const summaries = curated.group_summaries || [];
  const panel = document.getElementById("groups-panel");
  panel.innerHTML = `<div class="group-grid">${summaries
    .map(
      (g) => `
    <article class="group-card" data-group="${escapeHtml(g.code)}" style="border-top-color:${g.color}" title="Filter MEP explorer by ${escapeHtml(g.code)}">
      <span class="group-code">${escapeHtml(g.code)}</span>
      <p class="meta">${g.documented}/${g.mep_count} documented</p>
      <p><strong>${g.with_outside_income}</strong> outside income · <strong>${g.link_total}</strong> links</p>
      <p class="meta" style="margin-top:0.5rem;font-size:0.75rem">Click to explore →</p>
    </article>`
    )
    .join("")}</div>`;
  panel.querySelectorAll("[data-group]").forEach((card) => {
    card.addEventListener("click", () => applyGroupFilter(card.dataset.group));
  });
  renderFlowChart(summaries);
  renderTagHeatmap(curated.register_tag_matrix);
  renderGroupNarratives(curated);
}

function renderFlowChart(summaries) {
  const panel = document.getElementById("group-flow-chart");
  panel.innerHTML = "";
  const flowKeys = ["receives", "meets", "advisory_paid", "member_unpaid"];
  const flowColors = { receives: "#fbbf24", meets: "#60a5fa", advisory_paid: "#f87171", member_unpaid: "#64748b" };

  summaries.slice(0, 10).forEach((g) => {
    const total = flowKeys.reduce((s, k) => s + (g.flows?.[k] || 0), 0) || 1;
    const row = document.createElement("div");
    row.className = "bar-row";
    let segs = "";
    flowKeys.forEach((k) => {
      const v = g.flows?.[k] || 0;
      if (!v) return;
      segs += `<span class="bar-seg" style="width:${(100 * v) / total}%;background:${flowColors[k]}" title="${FLOW_LABELS[k]}: ${v}"></span>`;
    });
    row.innerHTML = `<span style="color:${g.color};font-weight:700">${escapeHtml(g.code)}</span><div class="bar-track">${segs}</div><span>${total}</span>`;
    row.dataset.group = g.code;
    row.addEventListener("click", () => applyGroupFilter(g.code));
    panel.appendChild(row);
  });
}

function renderTagHeatmap(matrix) {
  const note = document.getElementById("matrix-note");
  const wrap = document.getElementById("tag-heatmap");
  if (!matrix?.groups?.length) {
    if (note) note.textContent = "";
    wrap.innerHTML = "";
    return;
  }
  if (note) note.textContent = matrix.note || "";
  const tags = matrix.tags.slice(0, 8);
  const maxVal = Math.max(...matrix.groups.flatMap((g) => tags.map((t) => matrix.cells[g]?.[t] || 0)), 1);
  let html = '<table class="heatmap"><thead><tr><th>Group</th>';
  tags.forEach((t) => { html += `<th>${escapeHtml(tagLabel(t))}</th>`; });
  html += "</tr></thead><tbody>";
  matrix.groups.forEach((g) => {
    html += `<tr><th style="color:${groupColor(g)}">${escapeHtml(g)}</th>`;
    tags.forEach((t) => {
      const v = matrix.cells[g]?.[t] || 0;
      html += `<td class="${v >= maxVal * 0.5 && v ? "cell-hot" : ""}${v ? " clickable" : ""}" data-group="${escapeHtml(g)}" data-tag="${escapeHtml(t)}" title="${v ? "Filter " + g : ""}">${v || "·"}</td>`;
    });
    html += "</tr>";
  });
  html += "</tbody></table>";
  wrap.innerHTML = html;
  wrap.querySelectorAll("td.clickable").forEach((td) => {
    td.addEventListener("click", () => {
      applyGroupFilter(td.dataset.group);
      toast(`Filtered: ${td.dataset.group} · ${tagLabel(td.dataset.tag)}`);
    });
  });
}

function lobbyFilters() {
  const q = document.getElementById("lobby-search").value.trim().toLowerCase();
  const tag = document.getElementById("lobby-tag").value;
  const country = document.getElementById("lobby-country").value;
  const sort = document.getElementById("lobby-sort").value;

  let rows = DATA.browse.filter((o) => {
    if (tag && !(o.tags || []).includes(tag)) return false;
    if (country && o.country !== country) return false;
    if (!q) return true;
    return [o.name, o.acronym, o.country, o.category].join(" ").toLowerCase().includes(q);
  });

  if (sort === "budget") rows.sort((a, b) => (b.budget_max_eur || 0) - (a.budget_max_eur || 0));
  else if (sort === "accredited") rows.sort((a, b) => (b.accredited_persons || 0) - (a.accredited_persons || 0));
  else if (sort === "mep_links") rows.sort((a, b) => orgMepLinkCount(b) - orgMepLinkCount(a));
  else if (sort === "ec_meetings") rows.sort((a, b) => (b.ec_meeting_count || 0) - (a.ec_meeting_count || 0));
  else rows.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  return rows;
}

function renderLobbyTagChips() {
  const box = document.getElementById("lobby-tag-chips");
  if (!box || !DATA.stats?.tag_counts) return;
  const active = document.getElementById("lobby-tag").value;
  box.innerHTML = "";
  const all = document.createElement("button");
  all.type = "button";
  all.className = "chip" + (!active ? " active" : "");
  all.textContent = "All topics";
  all.addEventListener("click", () => {
    document.getElementById("lobby-tag").value = "";
    lobbyShown = LOBBY_PAGE;
    renderLobbyTagChips();
    renderLobbyList();
  });
  box.appendChild(all);

  Object.entries(DATA.stats.tag_counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .forEach(([tag, count]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip" + (active === tag ? " active" : "");
      btn.textContent = `${tagLabel(tag)} (${count})`;
      btn.addEventListener("click", () => {
        document.getElementById("lobby-tag").value = tag;
        lobbyShown = LOBBY_PAGE;
        renderLobbyTagChips();
        renderLobbyList();
      });
      box.appendChild(btn);
    });
}

function renderLobbyList() {
  const filtered = lobbyFilters();
  const list = document.getElementById("lobby-list");
  list.innerHTML = "";
  filtered.slice(0, lobbyShown).forEach((o, i) => {
    const row = document.createElement("article");
    row.className = "lobby-item";
    row.style.setProperty("--i", i);
    const tags = (o.tags || []).slice(0, 4).map((t) => `<span class="tag">${tagLabel(t)}</span>`).join("");
    const linkCount = orgMepLinkCount(o);
    row.innerHTML = `
      <div>
        <h4>${escapeHtml(o.name)}</h4>
        <p class="meta">${escapeHtml(o.country || "")}${linkCount ? ` · ${linkCount} MEP link${linkCount === 1 ? "" : "s"}` : ""}${o.ec_meeting_count ? ` · ${o.ec_meeting_count} EC meetings` : ""}</p>
        <div class="tags">${tags}</div>
      </div>
      <div class="lobby-side">
        <div class="lobby-budget">${o.budget_max_eur ? "€" + fmt(o.budget_max_eur) + "+" : "—"}</div>
        ${o.register_url ? sourceLink(o.register_url, "Register") : ""}
      </div>`;
    row.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      openOrgPreview(o);
    });
    list.appendChild(row);
  });
  document.getElementById("lobby-count").textContent =
    `${filtered.length.toLocaleString()} organisations · showing ${Math.min(lobbyShown, filtered.length)}`;
  document.getElementById("lobby-more").classList.toggle("hidden", lobbyShown >= filtered.length);
}

function renderSources(curated) {
  const grid = document.getElementById("sources-list");
  grid.innerHTML = "";
  const fixed = [
    { title: "EU Transparency Register", url: "https://transparency-register.europa.eu/" },
    { title: "EP Open Data", url: "https://data.europarl.europa.eu/" },
    { title: "Where's My MEP", url: "https://www.wheresmymep.eu/" },
    { title: "APPF funding", url: "https://www.appf.europa.eu/en/donations-and-contributions" },
    { title: "EC lobby meetings", url: "https://ec.europa.eu/transparencyinitiative/meetings/" },
  ];
  const ext = DATA.externalSources || {};
  if (ext.howtheyvote?.url) {
    fixed.push({ title: "HowTheyVote.eu (ODbL)", url: ext.howtheyvote.url });
  }
  if (ext.parltrack?.url) {
    fixed.push({ title: "Parltrack (ODbL)", url: ext.parltrack.url });
  }
  if (ext.epdb?.url) {
    fixed.push({ title: "EPDB (Council/EP votes)", url: ext.epdb.url });
  }
  const seen = new Set();
  [...fixed, ...(curated.sources_institutional || []), ...(curated.sources_press || [])].forEach((s) => {
    if (!s.url || seen.has(s.url)) return;
    seen.add(s.url);
    grid.insertAdjacentHTML("beforeend", sourceLink(s.url, s.title));
  });
}

const orgFinanceShards = {};

async function loadOrgFinance(registerId) {
  const key = String(registerId).slice(-2);
  if (!(key in orgFinanceShards)) {
    orgFinanceShards[key] = await loadJson(`data/org_finance/${key}.json`)
      .then((p) => p.by_register_id || {})
      .catch(() => ({}));
  }
  return orgFinanceShards[key][registerId] || null;
}

function eurRange(r) {
  if (!r) return "";
  const [lo, hi] = r;
  if (lo != null && hi != null) return lo === hi ? formatEur(lo) : `${formatEur(lo)}–${formatEur(hi)}`;
  if (hi != null) return `up to ${formatEur(hi)}`;
  return lo != null ? `${formatEur(lo)} or more` : "";
}

function renderOrgFinance(f, registerUrl) {
  if (!f) return "";
  const row = (label, value) => (value ? `<div class="income-row"><span>${escapeHtml(label)}</span><strong>${value}</strong></div>` : "");
  const named = (title, rows, limit = 12) =>
    rows?.length
      ? `<h4 class="pane-subtitle">${escapeHtml(title)}</h4><div class="income-list">${rows
          .slice(0, limit)
          .map(([name, lo, hi]) => `<div class="income-row"><span>${escapeHtml(name)}</span><strong>${escapeHtml(eurRange([lo, hi]) || "—")}</strong></div>`)
          .join("")}${rows.length > limit ? `<p class="meta">and ${fmt(rows.length - limit)} more on the register page</p>` : ""}</div>`
      : "";
  const text = (title, value) => (value ? `<h4 class="pane-subtitle">${escapeHtml(title)}</h4><p class="meta org-free-text">${escapeHtml(value)}</p>` : "");
  const period = f.period ? `Financial year ${escapeHtml(f.period[0] || "")} to ${escapeHtml(f.period[1] || "")}` : "Latest closed financial year";
  const staff = f.staff_persons != null ? `${fmt(f.staff_persons)} people${f.staff_fte != null ? ` (${f.staff_fte} full-time equivalent)` : ""}` : "";
  return `<div class="org-detail-block org-finance">
    <h4>Declared finances</h4>
    <p class="meta"><span class="badge-evidence register">Self-declared</span> ${period}. Figures as the organisation entered them in the EU Transparency Register; neither the register nor this site verifies them.</p>
    <div class="income-list">
      ${row("Lobbying costs", escapeHtml(eurRange(f.lobby_costs)))}
      ${row("Total budget", escapeHtml(eurRange(f.total_budget)))}
      ${row("Revenue from lobbying clients", escapeHtml(eurRange(f.revenue)))}
      ${row("EU grants (total declared)", f.eu_grants_total ? formatEur(f.eu_grants_total) : "")}
      ${row("Staff working on EU representation", escapeHtml(staff))}
      ${row("EP access passes", f.ep_accredited ? fmt(f.ep_accredited) : "")}
      ${row("Registered / last updated", escapeHtml([f.registered, f.updated].filter(Boolean).join(" / ")))}
    </div>
    ${named("EU grants", f.eu_grants)}
    ${f.funding_sources?.length ? `<h4 class="pane-subtitle">Funding sources</h4><div class="interest-chips">${f.funding_sources.map((s) => `<span class="interest-chip">${escapeHtml(s)}</span>`).join("")}</div>` : ""}
    ${named("Main contributions", f.contributions)}
    ${named("Clients (revenue band per client)", f.clients)}
    ${named("Consultancies hired (cost band)", f.intermediaries)}
    ${text("Declared memberships and affiliations", [f.member_of, f.has_members].filter(Boolean).join("\n\n"))}
    ${text("Intergroups and forums", f.intergroups)}
    ${registerUrl ? `<div class="source-chip-row">${sourceLink(registerUrl, "Source: EU Transparency Register entry")}</div>` : ""}
  </div>`;
}

async function openOrgPreview(org) {
  await ensureOrgExtras();
  const finance = await loadOrgFinance(org.register_id);
  setOrgHash(org.register_id);
  document.getElementById("drawer-title").textContent = org.name || "Organisation";
  document.querySelector(".drawer-eyebrow").textContent = "Register entry";
  const tags = (org.tags || []).map((t) => `<span class="tag">${tagLabel(t)}</span>`).join("");
  const entry = lookupOrgMepEntry(org);
  const extras = lookupOrgExtras(org.register_id);
  const curatedOrg = lookupCuratedOrg(org.register_id);

  let mepsHtml = "";
  if (entry?.meps?.length) {
    mepsHtml = `<div class="linked-meps"><h4>Linked MEPs (${entry.mep_count})</h4><div class="linked-mep-list">${entry.meps
      .slice(0, 12)
      .map(
        (m) =>
          `<button type="button" class="linked-mep-btn" data-mep-id="${escapeHtml(m.id)}"><strong>${escapeHtml(m.name)}</strong><span class="meta">${escapeHtml(m.group || "")} · ${escapeHtml(FLOW_LABELS[m.flow] || m.flow || "")}</span></button>`
      )
      .join("")}</div></div>`;
  }

  let curatedHtml = "";
  if (curatedOrg?.summary) {
    curatedHtml = `<div class="curated-org-box"><span class="badge-evidence documented">Curated profile</span><p>${escapeHtml(curatedOrg.summary.slice(0, 400))}</p></div>`;
  }

  let interestsHtml = "";
  const interests = extras?.interests || org.interests || [];
  if (interests.length) {
    interestsHtml = `<div class="org-detail-block"><h4>Policy interests</h4><div class="interest-chips">${interests.map((i) => `<span class="interest-chip">${escapeHtml(i)}</span>`).join("")}</div></div>`;
  }

  let accreditedHtml = "";
  if (extras?.accredited?.length) {
    accreditedHtml = `<div class="org-detail-block"><h4>Accredited staff (sample)</h4><ul class="accredited-list">${extras.accredited.map((p) => `<li><strong>${escapeHtml(p.name)}</strong>${p.until ? `<span class="meta"> until ${escapeHtml(p.until)}</span>` : ""}</li>`).join("")}</ul></div>`;
  }

  let ecHtml = "";
  if (extras?.ec_meetings?.length) {
    ecHtml = `<div class="org-detail-block"><h4>Commission meetings (${extras.ec_meeting_count || extras.ec_meetings.length})</h4><div class="ec-meeting-list">${extras.ec_meetings
      .map(
        (m) => `<article class="ec-meeting-card"><span class="meta">${escapeHtml(m.date || "")}</span><strong>${escapeHtml(m.subject || "Meeting")}</strong><span class="meta">${escapeHtml(m.cabinet || "")}${m.location ? ` · ${escapeHtml(m.location)}` : ""}</span></article>`
      )
      .join("")}</div></div>`;
  }

  document.getElementById("drawer-body").innerHTML = `
    <p class="meta">${escapeHtml(org.country || "")} · ${escapeHtml(org.category || "")}</p>
    <div class="tags" style="margin:0.75rem 0">${tags}</div>
    ${curatedHtml}
    <p>${escapeHtml(org.goals_excerpt || "")}</p>
    <div class="metric-strip">
      <div class="metric-box"><strong>${org.budget_max_eur ? "€" + fmt(org.budget_max_eur) : "—"}</strong><span>Lobby costs (max)</span></div>
      <div class="metric-box"><strong>${fmt(org.accredited_persons)}</strong><span>EP passes</span></div>
      <div class="metric-box"><strong>${entry?.mep_count || 0}</strong><span>MEP links</span></div>
      <div class="metric-box"><strong>${extras?.ec_meeting_count || 0}</strong><span>EC meetings</span></div>
    </div>
    ${renderOrgFinance(finance, org.register_url)}
    ${interestsHtml}
    ${accreditedHtml}
    ${ecHtml}
    ${mepsHtml}
    <div class="preview-actions" style="margin-top:0.75rem">
      <button type="button" class="btn btn-ghost btn-sm" id="org-copy-link">Copy link</button>
    </div>
    ${org.register_url ? sourceLink(org.register_url, "Official register page") : ""}`;
  document.getElementById("org-copy-link")?.addEventListener("click", () => copyOrgLink(org.register_id));
  document.getElementById("drawer-body").querySelectorAll(".linked-mep-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeDrawer();
      openMepDetail(btn.dataset.mepId);
      document.getElementById("profiles").scrollIntoView({ behavior: "smooth" });
    });
  });
  openDrawer();
}

function setupCommandPalette() {
  const dlg = document.getElementById("command-palette");
  const input = document.getElementById("cmdk-input");
  const results = document.getElementById("cmdk-results");
  let focusIdx = 0;

  const open = () => {
    dlg.showModal();
    input.value = "";
    renderCmdk("");
    input.focus();
  };

  const close = () => dlg.close();

  document.getElementById("cmdk-trigger").addEventListener("click", open);
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "k") {
      e.preventDefault();
      dlg.open ? close() : open();
    }
  });

  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) close();
  });

  const renderCmdk = (q) => {
    const query = q.trim().toLowerCase();
    results.innerHTML = "";

    if (!query) {
      const mepTotal = DATA.stats?.mep_count || DATA.mepIndex.length || 0;
      const orgTotal = DATA.stats?.lobby_organizations || 0;
      const jumps = [
        { label: "Analytics dashboard", sub: "Coverage and flows", id: "analytics" },
        { label: "Dossier conflicts", sub: "Per-file declarations from EP register", id: "conflicts" },
        { label: "Explore MEPs", sub: `${fmt(mepTotal)} profiles`, id: "profiles" },
        { label: "Transparency register", sub: `${fmtCompact(orgTotal)} organisations`, id: "lobby" },
      ];
      results.insertAdjacentHTML("beforeend", `<p class="cmdk-section-label">Jump to</p>`);
      jumps.forEach((j, i) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cmdk-item" + (i === focusIdx ? " focused" : "");
        btn.innerHTML = `<span><strong>${escapeHtml(j.label)}</strong><br><span class="meta">${escapeHtml(j.sub)}</span></span><span class="cmdk-item-kind">Section</span>`;
        btn.addEventListener("click", () => {
          close();
          document.getElementById(j.id)?.scrollIntoView({ behavior: "smooth" });
        });
        results.appendChild(btn);
      });

      const recent = loadRecent()
        .map((id) => DATA.mepIndex.find((m) => String(m.id) === id))
        .filter(Boolean)
        .slice(0, 5);
      if (recent.length) {
        results.insertAdjacentHTML("beforeend", `<p class="cmdk-section-label">Recent</p>`);
        recent.forEach((m, i) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "cmdk-item" + (i === focusIdx ? " focused" : "");
          btn.innerHTML = `<span><strong>${escapeHtml(m.name)}</strong><br><span class="meta">${escapeHtml(m.group || "")} · ${escapeHtml(m.country || "")}</span></span><span class="cmdk-item-kind">Recent</span>`;
          btn.addEventListener("click", () => {
            close();
            openMepDetail(m.id);
            document.getElementById("profiles").scrollIntoView({ behavior: "smooth" });
          });
          results.appendChild(btn);
        });
      }
    }

    const dossierHits = query.length >= 2 ? searchDossierRows(query, 10) : [];

    const mepHits = DATA.mepIndex
      .filter((m) => !query || [m.name, m.country, m.group, m.party].join(" ").toLowerCase().includes(query))
      .slice(0, 8);
    const orgHits = (DATA.browse || [])
      .filter((o) => !query || [o.name, o.acronym, o.country].join(" ").toLowerCase().includes(query))
      .slice(0, 6);

    const items = [
      ...dossierHits.map((row) => ({
        kind: "Dossier",
        label: row.procedure ? `${row.procedure} · ${row.role || "role"}` : (row.role || "Dossier"),
        sub: `${row.mep_name || ""} · ${row.group || ""}${row.aware ? " · conflict declared" : ""}`,
        action: async () => {
          close();
          await applyProcedureFilter(row.procedure || "");
        },
      })),
      ...mepHits.map((m) => ({
        kind: "MEP",
        label: m.name,
        sub: `${m.group} · ${m.country}${m.conflicts ? ` · ${m.conflicts} dossiers` : ""}`,
        action: () => { close(); openMepDetail(m.id); document.getElementById("profiles").scrollIntoView({ behavior: "smooth" }); },
      })),
      ...orgHits.map((o) => ({ kind: "Org", label: o.name, sub: o.country || "", action: () => { close(); document.getElementById("lobby").scrollIntoView({ behavior: "smooth" }); openOrgPreview(o); } })),
    ];

    if (!items.length && !results.children.length) {
      results.innerHTML = `<p class="meta" style="padding:1rem">No results</p>`;
      return;
    }

    if (items.length) {
      if (query) results.insertAdjacentHTML("beforeend", `<p class="cmdk-section-label">Results</p>`);
      const offset = results.querySelectorAll(".cmdk-item").length;
      items.forEach((item, i) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cmdk-item" + (offset + i === focusIdx ? " focused" : "");
        btn.innerHTML = `<span><strong>${escapeHtml(item.label)}</strong><br><span class="meta">${escapeHtml(item.sub)}</span></span><span class="cmdk-item-kind">${item.kind}</span>`;
        btn.addEventListener("click", item.action);
        results.appendChild(btn);
      });
    }
  };

  input.addEventListener("input", debounce(async () => {
    focusIdx = 0;
    if (input.value.trim().length >= 2) await ensureDossierIndex();
    renderCmdk(input.value);
  }, 120));

  input.addEventListener("keydown", (e) => {
    const items = results.querySelectorAll(".cmdk-item");
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusIdx = Math.min(focusIdx + 1, items.length - 1);
      items.forEach((el, i) => el.classList.toggle("focused", i === focusIdx));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusIdx = Math.max(focusIdx - 1, 0);
      items.forEach((el, i) => el.classList.toggle("focused", i === focusIdx));
    } else if (e.key === "Enter" && items[focusIdx]) {
      items[focusIdx].click();
    }
  });
}

function setupListKeyboard() {
  const list = document.getElementById("profile-list");
  const search = document.getElementById("profile-search");

  search.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      listFocusIndex = Math.min(listFocusIndex + 1, list.querySelectorAll(".mep-item").length - 1);
      renderProfileList();
      list.querySelector(".mep-item.focused")?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      listFocusIndex = Math.max(listFocusIndex - 1, 0);
      renderProfileList();
    } else if (e.key === "Enter" && listFocusIndex >= 0) {
      const rows = filteredProfileIndex();
      if (rows[listFocusIndex]) openMepDetail(rows[listFocusIndex].id);
    }
  });
}

function registerNetworkLayouts() {
  if (registerNetworkLayouts.done || !window.cytoscape) return;
  if (window.cytoscapeDagre) cytoscape.use(cytoscapeDagre);
  if (window.cytoscapeFcose) cytoscape.use(cytoscapeFcose);
  registerNetworkLayouts.done = true;
}

function computeNetworkMetrics(nodes, edges) {
  const mepDegree = {};
  const orgTieCount = {};
  const orgMepCount = {};
  edges.forEach((e) => {
    mepDegree[e.source] = (mepDegree[e.source] || 0) + 1;
    orgTieCount[e.target] = (orgTieCount[e.target] || 0) + 1;
    if (!orgMepCount[e.target]) orgMepCount[e.target] = new Set();
    orgMepCount[e.target].add(e.source);
  });
  return { mepDegree, orgTieCount, orgMepCount };
}

function applyNetworkScope(nodes, edges, scope) {
  if (scope === "full") return { nodes, edges, capped: false };

  const topN = scope === "hubs" ? 14 : 48;
  const metrics = computeNetworkMetrics(nodes, edges);
  const rankedOrgs = nodes
    .filter((n) => n.type === "org")
    .map((n) => ({ id: n.id, meps: metrics.orgMepCount[n.id]?.size || 0 }))
    .sort((a, b) => b.meps - a.meps || a.id.localeCompare(b.id));

  const keepOrgs = new Set(rankedOrgs.slice(0, topN).map((o) => o.id));
  const scopedEdges = edges.filter((e) => keepOrgs.has(e.target));
  const keepIds = new Set(scopedEdges.flatMap((e) => [e.source, e.target]));
  const scopedNodes = nodes.filter((n) => keepIds.has(n.id));
  return { nodes: scopedNodes, edges: scopedEdges, capped: true };
}

function nodeSize(n, metrics) {
  if (n.type === "mep") {
    const d = metrics.mepDegree[n.id] || 1;
    return Math.min(26, 12 + d * 1.4);
  }
  const d = metrics.orgMepCount[n.id]?.size || metrics.orgTieCount[n.id] || 1;
  return Math.min(30, 14 + d * 1.8);
}

function buildNetworkLayout(layoutMode, nodeCount) {
  if (layoutMode === "constellation") {
    return {
      name: "fcose",
      quality: "default",
      randomize: true,
      animate: true,
      animationDuration: 1000,
      animationEasing: "ease-out",
      fit: true,
      padding: 55,
      nodeRepulsion: nodeCount > 200 ? 5200 : 6800,
      idealEdgeLength: nodeCount > 200 ? 70 : 95,
      edgeElasticity: 0.42,
      gravity: 0.28,
      numIter: nodeCount > 200 ? 1800 : 2400,
      tile: true,
      nodeSeparation: 55,
    };
  }

  return {
    name: "dagre",
    rankDir: "LR",
    animate: true,
    animationDuration: 700,
    animationEasing: "ease-out",
    fit: true,
    padding: 50,
    nodeSep: 16,
    rankSep: nodeCount > 150 ? 110 : 130,
    edgeSep: 10,
    ranker: "network-simplex",
    nodeDimensionsIncludeLabels: true,
  };
}

function networkScopeLabel(scope) {
  if (scope === "hubs") return "key hubs";
  if (scope === "extended") return "extended";
  return "full set";
}

function highlightNetworkNode(cy, node) {
  const tip = document.getElementById("graph-tooltip");
  const hud = document.getElementById("cy-hud-label");
  const d = node.data();
  const label = d.type === "mep"
    ? `${d.fullLabel || d.label || "MEP"} (${d.group || "?"}) · ${d.degree || 0} links`
    : `${d.fullLabel || d.label || "Organisation"} · ${d.degree || 0} MEPs`;
  tip?.classList.remove("hidden");
  if (tip) tip.textContent = label;
  if (hud) hud.textContent = label;
  cy.elements().removeClass("dim highlight");
  node.addClass("highlight");
  node.neighborhood().addClass("highlight");
  cy.elements().difference(node.neighborhood().add(node)).addClass("dim");
}

function clearNetworkHighlight(cy) {
  document.getElementById("graph-tooltip")?.classList.add("hidden");
  const hud = document.getElementById("cy-hud-label");
  if (hud) hud.textContent = "Hover or tap a node";
  cy.elements().removeClass("dim highlight");
}

function setupNetworkInteraction(cy) {
  const tip = document.getElementById("graph-tooltip");
  document.getElementById("cy-hud")?.classList.remove("hidden");
  document.getElementById("cy-hint")?.classList.remove("hidden");

  cy.on("mouseover", "node", (evt) => {
    highlightNetworkNode(cy, evt.target);
  });

  cy.on("mouseout", "node", () => {
    tip?.classList.add("hidden");
    clearNetworkHighlight(cy);
  });

  cy.on("mousemove", (evt) => {
    if (!tip || evt.target === cy) return;
    tip.style.left = `${evt.originalEvent.clientX + 12}px`;
    tip.style.top = `${evt.originalEvent.clientY + 12}px`;
  });

  cy.on("tap", "node", (evt) => {
    const n = evt.target;
    highlightNetworkNode(cy, n);
    n.connectedEdges().addClass("highlight");
    const d = n.data();
    if (d.type === "mep") {
      const id = n.id().replace("mep-", "");
      openMepDetail(id);
      if (isMobile()) return;
      document.getElementById("profiles").scrollIntoView({ behavior: "smooth" });
    }
  });

  cy.on("tap", (evt) => {
    if (evt.target === cy) clearNetworkHighlight(cy);
  });
}

function setupNetworkResize(cy) {
  const wrap = document.getElementById("cy-wrap");
  if (!wrap) return;
  if (networkResizeObserver) networkResizeObserver.disconnect();
  if (!window.ResizeObserver) return;
  networkResizeObserver = new ResizeObserver(() => {
    if (!cyInstance) return;
    cyInstance.resize();
  });
  networkResizeObserver.observe(wrap);
}

function finishNetworkLayout(cy) {
  const wrap = document.getElementById("cy-wrap");
  wrap?.classList.remove("loading");
  cy.resize();
  cy.fit(undefined, 52);
}

function networkFlowFilter(mode) {
  if (mode === "all") return () => true;
  if (mode === "paid") return (e) => ["receives", "meets", "advisory_paid", "member_paid"].includes(e.flow);
  return (e) => e.flow === mode;
}

function renderNetwork() {
  if (!window.cytoscape || !DATA.network) return;
  registerNetworkLayouts();

  const cyEl = document.getElementById("cy");
  const wrap = document.getElementById("cy-wrap");
  if (!cyEl || !wrap) return;

  const layoutMode = document.getElementById("network-layout")?.value || "constellation";
  const scope = document.getElementById("network-scope")?.value || "hubs";
  const loadingText = document.getElementById("cy-loading-text");
  if (loadingText) {
    loadingText.textContent = layoutMode === "constellation" ? "Clustering ties…" : "Building flow map…";
  }

  wrap.classList.add("loaded", "loading");
  wrap.dataset.layout = layoutMode;
  document.getElementById("cy-loading")?.classList.remove("hidden");
  document.getElementById("cy-legend")?.classList.remove("hidden");

  if (cyInstance) {
    cyInstance.destroy();
    cyInstance = null;
  }

  const grpFilter = document.getElementById("network-group").value;
  const flowMode = document.getElementById("network-flow").value;
  const showLabels = document.getElementById("network-labels").checked;
  const flowFn = networkFlowFilter(flowMode);

  let edges = (DATA.network.edges || []).filter(flowFn);
  let nodes = DATA.network.nodes || [];

  if (grpFilter) {
    const mepIds = new Set(nodes.filter((n) => n.type === "mep" && n.group === grpFilter).map((n) => n.id));
    edges = edges.filter((e) => mepIds.has(e.source));
  }
  const used = new Set(edges.flatMap((e) => [e.source, e.target]));
  nodes = nodes.filter((n) => used.has(n.id));

  const scoped = applyNetworkScope(nodes, edges, scope);
  nodes = scoped.nodes;
  edges = scoped.edges;
  const metrics = computeNetworkMetrics(nodes, edges);

  const mepCount = nodes.filter((n) => n.type === "mep").length;
  const orgCount = nodes.filter((n) => n.type === "org").length;
  const layoutName = layoutMode === "constellation" ? "constellation" : "flow map";
  const scopeNote = scoped.capped ? ` · ${networkScopeLabel(scope)} view` : "";
  let note = `${mepCount} MEPs · ${orgCount} organisations · ${edges.length} ties · ${layoutName}${scopeNote}`;
  if (nodes.length > 700) note += " · dense graph, try Key hubs";
  document.getElementById("network-note").textContent = note;

  if (!nodes.length) {
    wrap.classList.remove("loading");
    document.getElementById("cy-loading")?.classList.add("hidden");
    cyEl.innerHTML = `<p class="meta" style="padding:1.5rem;text-align:center">No ties match this filter.</p>`;
    return;
  }

  cyEl.innerHTML = "";

  const isLight = document.documentElement.dataset.theme === "light";
  const edgeBase = isLight ? "#a8a8b8" : "#454558";
  const labelColor = isLight ? "#333" : "#d8d8e4";
  const orgFill = isLight ? "#6e6e88" : "#5c5c78";

  cyInstance = cytoscape({
    container: cyEl,
    minZoom: 0.05,
    maxZoom: 6,
    wheelSensitivity: 0.2,
    boxSelectionEnabled: false,
    motionBlur: true,
    motionBlurOpacity: 0.12,
    elements: [
      ...nodes.map((n) => {
        const size = nodeSize(n, metrics);
        const shortLabel = n.type === "mep"
          ? (n.label || "").split(" ").pop()?.slice(0, 14)
          : (n.label || "").slice(0, 22);
        return {
          data: {
            id: n.id,
            label: showLabels ? shortLabel : "",
            type: n.type,
            group: n.group,
            fullLabel: n.label || "",
            degree: n.type === "mep" ? metrics.mepDegree[n.id] || 0 : metrics.orgMepCount[n.id]?.size || 0,
          },
        };
      }),
      ...edges.map((e) => ({ data: { id: e.id, source: e.source, target: e.target, flow: e.flow } })),
    ],
    style: [
      {
        selector: "node",
        style: {
          label: "data(label)",
          "font-size": 7,
          "font-weight": 600,
          color: labelColor,
          "text-valign": "bottom",
          "text-margin-y": 4,
          "text-outline-width": 2,
          "text-outline-color": isLight ? "#fff" : "#0a0a10",
          "transition-property": "opacity, border-width, background-color",
          "transition-duration": 0.2,
        },
      },
      {
        selector: "node[type = 'mep']",
        style: {
          shape: "ellipse",
          "background-color": (ele) => groupColor(ele.data("group")),
          "border-width": 2,
          "border-color": (ele) => groupColor(ele.data("group")),
          "background-opacity": 0.92,
          width: (ele) => Math.max(10, nodeSize({ type: "mep", id: ele.id() }, metrics) * 0.85),
          height: (ele) => Math.max(10, nodeSize({ type: "mep", id: ele.id() }, metrics) * 0.85),
          "border-width": 2.5,
        },
      },
      {
        selector: "node[type = 'org']",
        style: {
          shape: "round-rectangle",
          "background-color": orgFill,
          "border-width": 2,
          "border-color": isLight ? "#fff" : "#8888aa",
          width: (ele) => Math.max(12, nodeSize({ type: "org", id: ele.id() }, metrics)),
          height: (ele) => Math.max(12, nodeSize({ type: "org", id: ele.id() }, metrics) * 0.55),
        },
      },
      { selector: "node.dim", style: { opacity: 0.08 } },
      {
        selector: "node.highlight",
        style: {
          "border-width": 4,
          "border-color": "#fff",
          "z-index": 20,
          "background-opacity": 1,
        },
      },
      {
        selector: "edge",
        style: {
          width: 1.2,
          "line-color": edgeBase,
          opacity: 0.35,
          "curve-style": layoutMode === "flow" ? "bezier" : "unbundled-bezier",
          "target-arrow-shape": "triangle",
          "target-arrow-color": edgeBase,
          "arrow-scale": 0.65,
          "line-cap": "round",
        },
      },
      { selector: "edge.dim", style: { opacity: 0.06 } },
      { selector: "edge.highlight", style: { opacity: 0.95, width: 2.4 } },
      { selector: 'edge[flow = "receives"]', style: { "line-color": "#fbbf24", "target-arrow-color": "#fbbf24", width: 2.2 } },
      { selector: 'edge[flow = "meets"]', style: { "line-color": "#60a5fa", "target-arrow-color": "#60a5fa", width: 1.8 } },
      { selector: 'edge[flow = "advisory_paid"]', style: { "line-color": "#f87171", "target-arrow-color": "#f87171" } },
      { selector: 'edge[flow = "member_paid"]', style: { "line-color": "#a78bfa", "target-arrow-color": "#a78bfa" } },
      { selector: 'edge[flow = "member_unpaid"]', style: { "line-color": "#64748b", "target-arrow-color": "#64748b", opacity: 0.25 } },
    ],
    layout: buildNetworkLayout(layoutMode, nodes.length),
  });

  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    document.getElementById("cy-loading")?.classList.add("hidden");
    finishNetworkLayout(cyInstance);
  };

  cyInstance.one("layoutstop", done);
  setTimeout(done, layoutMode === "constellation" ? 2800 : 2200);

  setupNetworkInteraction(cyInstance);
  setupNetworkResize(cyInstance);
}

async function loadNetwork() {
  const btn = document.getElementById("network-load");
  btn.textContent = "Loading…";
  btn.disabled = true;
  try {
    DATA.network = await loadJson("data/mep_network.json");
    btn.textContent = "Refresh";
    renderNetwork();
  } catch (err) {
    btn.textContent = "Retry";
    document.getElementById("network-note").textContent = err.message;
    document.getElementById("cy-wrap")?.classList.remove("loading");
    document.getElementById("cy-loading")?.classList.add("hidden");
  }
  btn.disabled = false;
}

function setupTheme() {
  const saved = localStorage.getItem("euparl_theme") || "dark";
  document.documentElement.dataset.theme = saved === "light" ? "light" : "";
  const btn = document.getElementById("theme-toggle");
  btn?.addEventListener("click", () => {
    const light = document.documentElement.dataset.theme === "light";
    document.documentElement.dataset.theme = light ? "" : "light";
    localStorage.setItem("euparl_theme", light ? "dark" : "light");
    toast(light ? "Dark mode" : "Light mode");
  });
}

function setupMobileNav() {
  const toggle = document.getElementById("nav-toggle");
  const nav = document.getElementById("mobile-nav");
  if (!toggle || !nav) return;

  const close = () => {
    nav.classList.add("hidden");
    document.body.classList.remove("mobile-nav-open");
    toggle.setAttribute("aria-expanded", "false");
  };

  const open = () => {
    nav.classList.remove("hidden");
    document.body.classList.add("mobile-nav-open");
    toggle.setAttribute("aria-expanded", "true");
  };

  toggle.addEventListener("click", () => {
    if (nav.classList.contains("hidden")) open();
    else close();
  });

  nav.querySelectorAll("a").forEach((a) => {
    a.addEventListener("click", close);
  });

  document.addEventListener("click", (e) => {
    if (nav.classList.contains("hidden")) return;
    if (nav.contains(e.target) || toggle.contains(e.target)) return;
    close();
  });

  window.addEventListener("resize", () => {
    if (!isMobile()) close();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
}

function setupShortcuts() {
  const dlg = document.getElementById("shortcuts-dialog");
  document.getElementById("shortcuts-close")?.addEventListener("click", () => dlg.close());
  dlg?.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close();
  });

  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "?") {
      e.preventDefault();
      dlg.showModal();
    } else if (e.key === "/") {
      e.preventDefault();
      document.getElementById("profile-search")?.focus();
      document.getElementById("profiles")?.scrollIntoView({ behavior: "smooth" });
    }
  });
}

function setupBackTop() {
  const btn = document.getElementById("back-top");
  if (!btn) return;
  window.addEventListener("scroll", () => {
    btn.classList.toggle("visible", window.scrollY > 600);
  }, { passive: true });
  btn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
}

function bindEvents() {
  const groups = [...new Set(DATA.mepIndex.map((m) => m.group).filter(Boolean))].sort();
  fillHiddenSelect("profile-group", groups);
  fillHiddenSelect("network-group", groups);

  const setProfileGroup = (code) => {
    document.getElementById("profile-group").value = code;
    profileShown = PROFILE_PAGE;
    renderChipRow("profile-group-chips", groups, {
      activeValue: code,
      onSelect: setProfileGroup,
    });
    renderProfileList();
  };
  setProfileGroupFn = setProfileGroup;
  renderChipRow("profile-group-chips", groups, { activeValue: "", onSelect: setProfileGroup });
  renderCommitteeChips();

  document.getElementById("profile-saved-chip").addEventListener("click", () => {
    showSavedOnly = !showSavedOnly;
    document.getElementById("profile-saved-chip").classList.toggle("active", showSavedOnly);
    profileShown = PROFILE_PAGE;
    renderProfileList();
    toast(showSavedOnly ? "Showing bookmarks only" : "Showing all MEPs");
  });

  document.getElementById("compare-go").addEventListener("click", openComparePanel);
  document.getElementById("compare-clear").addEventListener("click", () => {
    compareIds = [];
    renderCompareBar();
  });

  setupCommandPalette();
  setupListKeyboard();
  setupTheme();
  setupMobileNav();
  setupShortcuts();
  setupBackTop();

  document.getElementById("profile-export")?.addEventListener("click", exportMepCsv);

  const setNetworkGroup = (code) => {
    document.getElementById("network-group").value = code;
    renderChipRow("network-group-chips", groups, {
      activeValue: code,
      onSelect: setNetworkGroup,
      allLabel: "All",
    });
    if (DATA.network) renderNetwork();
  };
  renderChipRow("network-group-chips", groups, { activeValue: "", onSelect: setNetworkGroup });

  document.getElementById("profile-search").addEventListener(
    "input",
    debounce(() => {
      profileShown = PROFILE_PAGE;
      renderProfileList();
    })
  );
  ["profile-sort", "profile-paid-only", "profile-conflicts-only"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", () => {
      if (id === "profile-conflicts-only") showConflictsOnly = document.getElementById(id).checked;
      profileShown = PROFILE_PAGE;
      renderProfileList();
    });
  });
  document.getElementById("profile-more").addEventListener("click", () => {
    profileShown += PROFILE_PAGE;
    renderProfileList();
  });

  document.getElementById("lobby-search").addEventListener(
    "input",
    debounce(() => {
      lobbyShown = LOBBY_PAGE;
      renderLobbyList();
    })
  );
  ["lobby-country", "lobby-sort"].forEach((id) => {
    document.getElementById(id).addEventListener("change", () => {
      lobbyShown = LOBBY_PAGE;
      renderLobbyList();
    });
  });
  document.getElementById("lobby-more").addEventListener("click", () => {
    lobbyShown += LOBBY_PAGE;
    renderLobbyList();
  });

  document.getElementById("network-load").addEventListener("click", loadNetwork);
  document.getElementById("network-labels").addEventListener("change", () => {
    if (DATA.network) renderNetwork();
  });

  document.querySelectorAll("#network-flow-pills .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#network-flow-pills .pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      document.getElementById("network-flow").value = pill.dataset.flow;
      if (DATA.network) renderNetwork();
    });
  });

  document.querySelectorAll("#network-scope-pills .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#network-scope-pills .pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      document.getElementById("network-scope").value = pill.dataset.scope;
      if (DATA.network) renderNetwork();
    });
  });

  document.querySelectorAll("#network-layout-pills .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#network-layout-pills .pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      document.getElementById("network-layout").value = pill.dataset.layout;
      if (DATA.network) renderNetwork();
    });
  });

  document.getElementById("network-fit")?.addEventListener("click", () => cyInstance?.fit(undefined, 40));
  document.getElementById("network-reset")?.addEventListener("click", () => {
    if (DATA.network) renderNetwork();
  });

  document.getElementById("drawer-close").addEventListener("click", () => {
    closeDrawer();
    document.querySelector(".drawer-eyebrow").textContent = "MEP profile";
  });
  document.getElementById("overlay").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeDrawer();
      document.getElementById("command-palette").close?.();
      document.getElementById("shortcuts-dialog")?.close?.();
    }
  });

  window.addEventListener("hashchange", parseHashRoute);
}

async function init() {
  try {
    const [stats, curated, mepIndexPayload, analytics, orgMepIndex, conflictsSummary, appfFunding, ecMeetings, externalSources, votingSummary] = await Promise.all([
      loadJson("data/stats.json"),
      loadJson("data/curated.json"),
      loadJson("data/mep_index.json"),
      loadJson("data/analytics.json").catch(() => null),
      loadJson("data/org_mep_index.json").catch(() => null),
      loadJson("data/conflicts_summary.json").catch(() => null),
      loadJson("data/appf_funding.json").catch(() => null),
      loadJson("data/ec_meetings_summary.json").catch(() => null),
      loadJson("data/external_sources.json").catch(() => null),
      loadJson("data/voting_summary.json").catch(() => null),
    ]);

    DATA.stats = stats;
    DATA.curated = curated;
    DATA.analytics = analytics;
    DATA.orgMepIndex = orgMepIndex;
    DATA.conflictsSummary = conflictsSummary;
    DATA.appfFunding = appfFunding;
    DATA.ecMeetings = ecMeetings;
    DATA.externalSources = externalSources;
    DATA.votingSummary = votingSummary;
    DATA.curatedOrgsByReg = {};
    (curated.organizations || []).forEach((o) => {
      if (o.register_id) DATA.curatedOrgsByReg[o.register_id] = o;
    });
    DATA.mepIndex = mepIndexPayload.meps || [];
    DATA.groupColors = stats.group_colors || {};
    DATA.tagLabels = stats.tag_labels || {};

    animateStats(stats);
    renderPipelineStatus();
    renderAnalytics(analytics);
    renderConflictsDashboard(conflictsSummary);
    renderGlossary(curated);
    renderFunding(curated);
    renderEcosystem(curated);
    renderGroupSummaries(curated);
    renderSources(curated);
    bindEvents();
    setupScrollSpy();
    renderProfileList();
    renderLobbyTagChips();
    parseHashRoute();

    ensureDossierIndex().catch(() => {});

    loadNetwork().catch(() => {});

    loadJson("data/mep_network_meta.json")
      .then((meta) => {
        const el = document.getElementById("network-edge-count");
        if (el && meta.edge_count != null) el.textContent = fmt(meta.edge_count);
      })
      .catch(() => {});

    loadJson("data/organizations_browse.json")
      .then((browse) => {
        DATA.browse = browse;
        buildOrgIndex(browse);
        parseHashRoute();
        const sel = document.getElementById("lobby-country");
        [...new Set(browse.map((o) => o.country).filter(Boolean))].sort().slice(0, 100).forEach((c) => {
          const opt = document.createElement("option");
          opt.value = c;
          opt.textContent = c;
          sel.appendChild(opt);
        });
        renderLobbyList();
      })
      .catch(() => {
        document.getElementById("lobby-count").textContent = "Register failed to load";
      });
  } catch (err) {
    console.error(err);
    document.getElementById("profile-progress").textContent = "Run: python -m euparl.cli build";
  }
}

init();
