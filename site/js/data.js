import { esc, fmt, loadJson, setupPage, sortableTable } from "./page.js";

setupPage();
const cat = await loadJson("data/catalog.json");
const size = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
const cols = [
  { key: "path", label: "File", render: (e) => (e.path.endsWith("/") ? `<code>${esc(e.path)}</code> (${fmt(e.files)} files)` : `<a href="${esc(e.path)}" download>${esc(e.path.replace(/^data\//, ""))}</a>`) },
  { key: "title", label: "Contents", render: (e) => esc(e.title || "Site support file") },
  { key: "source", label: "Source and terms", render: (e) => esc(e.source || "") },
  { key: "bytes", label: "Size", num: true, render: (e) => size(e.bytes) },
];
sortableTable(document.getElementById("csv"), cols, cat.entries.filter((e) => e.path.startsWith("data/csv/")), { sortKey: "path", desc: false });
sortableTable(document.getElementById("json"), cols, cat.entries.filter((e) => !e.path.startsWith("data/csv/")), { sortKey: "path", desc: false });
