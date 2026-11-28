import { esc, fmt, loadJson, setupPage, mepHref, orgHref } from "./page.js";
import { legend } from "./charts.js";

setupPage();
const $ = (id) => document.getElementById(id);
const FLOWS = {
  receives: { label: "Receives money", color: "--series-2" },
  member_paid: { label: "Paid role", color: "--series-3" },
  advisory_paid: { label: "Paid advisory role", color: "--series-3" },
  meets: { label: "Declared meeting", color: "--accent" },
  member_unpaid: { label: "Unpaid role", color: "--series-4" },
};
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
let net, cy, orgIndex;

if (window.cytoscapeFcose) cytoscape.use(cytoscapeFcose);
if (window.cytoscapeDagre) cytoscape.use(cytoscapeDagre);

try {
  [net, orgIndex] = await Promise.all([loadJson("data/mep_network.json"), loadJson("data/org_mep_index.json").catch(() => null)]);
} catch (err) {
  $("status").textContent = err.message;
  throw err;
}
[...new Set(net.nodes.filter((n) => n.type === "mep").map((n) => n.group).filter(Boolean))].sort().forEach((g) => $("group").insertAdjacentHTML("beforeend", '<option value="' + esc(g) + '">' + esc(g) + "</option>"));
const present = [...new Set(net.edges.map((e) => e.flow))].filter((f) => FLOWS[f]);
$("legend").innerHTML = legend(present.map((f) => ({ label: FLOWS[f].label, color: "var(" + FLOWS[f].color + ")" }))) + '<p class="meta">Circles are MEPs, squares are organisations. Larger means more ties.</p>';

const value = (name) => document.querySelector('input[name="' + name + '"]:checked')?.value;

function draw() {
  const scope = value("scope");
  const flow = value("flow");
  const layout = value("layout");
  const group = $("group").value;
  let edges = net.edges.filter((e) => (flow === "all" ? true : flow === "paid" ? ["receives", "meets", "advisory_paid", "member_paid"].includes(e.flow) : e.flow === flow));
  const nodesById = Object.fromEntries(net.nodes.map((n) => [n.id, n]));
  if (group) edges = edges.filter((e) => nodesById[e.source]?.group === group);
  if (scope !== "full") {
    const meps = {};
    edges.forEach((e) => (meps[e.target] ||= new Set()).add(e.source));
    const keep = new Set(Object.entries(meps).sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0])).slice(0, scope === "hubs" ? 14 : 48).map(([id]) => id));
    edges = edges.filter((e) => keep.has(e.target));
  }
  const used = new Set(edges.flatMap((e) => [e.source, e.target]));
  const nodes = net.nodes.filter((n) => used.has(n.id));
  const degree = {};
  edges.forEach((e) => ((degree[e.source] = (degree[e.source] || 0) + 1), (degree[e.target] = (degree[e.target] || 0) + 1)));
  $("status").textContent = fmt(nodes.filter((n) => n.type === "mep").length) + " MEPs · " + fmt(nodes.filter((n) => n.type === "org").length) + " organisations · " + fmt(edges.length) + " ties";
  cy?.destroy();
  if (!nodes.length) return;
  const showLabels = $("labels").checked;
  cy = cytoscape({
    container: $("cy"),
    minZoom: 0.05,
    maxZoom: 5,
    elements: [
      ...nodes.map((n) => ({ data: { id: n.id, type: n.type, name: n.label || "", label: showLabels ? (n.type === "mep" ? (n.label || "").split(" ").pop() : (n.label || "").slice(0, 24)) : "", size: Math.min(34, 10 + (degree[n.id] || 1) * 1.6) } })),
      ...edges.map((e) => ({ data: { id: e.id, source: e.source, target: e.target, flow: e.flow } })),
    ],
    style: [
      { selector: "node", style: { label: "data(label)", "font-size": 9, color: css("--text"), "text-valign": "bottom", "text-margin-y": 3, "text-outline-width": 2, "text-outline-color": css("--surface"), width: "data(size)", height: "data(size)" } },
      { selector: "node[type = 'mep']", style: { shape: "ellipse", "background-color": css("--accent") } },
      { selector: "node[type = 'org']", style: { shape: "round-rectangle", "background-color": css("--muted") } },
      { selector: "edge", style: { width: 1.5, opacity: 0.55, "curve-style": "bezier", "line-color": css("--series-4") } },
      ...present.map((f) => ({ selector: 'edge[flow = "' + f + '"]', style: { "line-color": css(FLOWS[f].color) } })),
      { selector: ".dim", style: { opacity: 0.1 } },
      { selector: "node.hl", style: { "border-width": 2, "border-color": css("--text") } },
    ],
    layout: layout === "flow" ? { name: "dagre", rankDir: "LR", nodeSep: 14, rankSep: 120, fit: true, padding: 30 } : { name: "fcose", randomize: true, animate: false, fit: true, padding: 30, nodeRepulsion: 6000, idealEdgeLength: 80 },
  });
  cy.on("tap", "node", (evt) => {
    const n = evt.target;
    cy.elements().addClass("dim");
    n.closedNeighborhood().removeClass("dim");
    n.addClass("hl");
    const d = n.data();
    const id = n.id().replace(/^(mep|org)-/, "");
    const reg = d.type === "org" ? orgIndex?.by_norm_name?.[d.name.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim()] : null;
    const link = d.type === "mep" ? '<a href="' + mepHref(id) + '">' + esc(d.name) + "</a>" : reg?.register_id ? '<a href="' + orgHref(reg.register_id) + '">' + esc(d.name) + "</a>" : esc(d.name);
    $("selected").innerHTML = "Selected: " + link + " · " + fmt(n.degree()) + " ties shown";
  });
  cy.on("tap", (evt) => {
    if (evt.target === cy) {
      cy.elements().removeClass("dim hl");
      $("selected").textContent = "Tap a circle or square to see its name and open its page.";
    }
  });
}

document.querySelectorAll(".network-controls input, .network-controls select").forEach((el) => el.addEventListener("change", draw));
$("fit").addEventListener("click", () => cy?.fit(undefined, 30));
document.addEventListener("themechange", draw);
draw();
