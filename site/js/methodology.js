import { esc, loadJson, setupPage, sources, sourceLink } from "./page.js";

setupPage();
const curated = await loadJson("data/curated.json").catch(() => ({}));
const items = curated.concepts || [];
document.getElementById("concepts").innerHTML = items.length
  ? items
      .map(
        (g) =>
          "<h3>" + esc(g.term) + "</h3>" +
          (g.summary ? "<p>" + esc(g.summary) + "</p>" : "") +
          (g.body ? '<p class="meta">' + esc(g.body) + "</p>" : "") +
          ((g.bullets || []).length ? '<ul class="plain-list">' + g.bullets.map((b) => "<li>" + esc(b) + "</li>").join("") + "</ul>" : "") +
          sources((g.sources || []).map((s) => sourceLink(s.url, s.label || s.title)))
      )
      .join("")
  : '<p class="meta">No glossary in this build.</p>';
