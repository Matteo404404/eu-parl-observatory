// Small HTML charts: one accent colour, values written out, axes with units and years.
import { esc, fmt } from "./page.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthName = (key) => MONTHS[Number(key.slice(5, 7)) - 1] + " " + key.slice(0, 4);

function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

function head(title, sub) {
  return (title ? '<p class="chart-title">' + esc(title) + "</p>" : "") + (sub ? '<p class="chart-sub">' + sub + "</p>" : "");
}

export function legend(series) {
  return '<ul class="legend">' + series.map((s) => '<li><i style="background:' + s.color + '"></i>' + esc(s.label) + "</li>").join("") + "</ul>";
}

/** A table copy of a chart for screen readers and exact values. */
export function chartTable(headers, rows) {
  return (
    '<details class="chart-table"><summary>Show as table</summary><div class="table-scroll"><table class="data-table"><thead><tr>' +
    headers.map((h, i) => '<th scope="col"' + (i ? ' class="num"' : "") + ">" + esc(h) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows.map((r) => "<tr>" + r.map((c, i) => "<td" + (i ? ' class="num"' : "") + ">" + c + "</td>").join("") + "</tr>").join("") +
    "</tbody></table></div></details>"
  );
}

/** Ranked horizontal bars. items: {label, value, href?, note?}; value written at the bar tip. */
export function bars(items, { title, sub, format = fmt, unit = "" } = {}) {
  if (!items.length) return head(title, sub) + '<p class="meta">No data.</p>';
  const max = Math.max(...items.map((d) => d.value), 1);
  const rows = items
    .map((d) => {
      const label = d.href ? '<a class="bar-label" href="' + esc(d.href) + '" title="' + esc(d.label) + '">' + esc(d.label) + "</a>" : '<span class="bar-label" title="' + esc(d.label) + '">' + esc(d.label) + "</span>";
      return "<li>" + label + '<span class="bar-track"><span class="bar-fill" style="width:' + ((92 * d.value) / max).toFixed(2) + '%"><span style="width:100%"></span></span><span class="bar-value">' + format(d.value) + (unit ? " " + esc(unit) : "") + (d.note ? ' <span class="meta">' + esc(d.note) + "</span>" : "") + "</span></span></li>";
    })
    .join("");
  return '<figure class="chart">' + head(title, sub) + '<ol class="bars">' + rows + "</ol></figure>";
}

/** Horizontal stacked bars with a legend. rows: {label, href?, values: {key: n}}; series: {key, label, color}. */
export function stackedBars(rows, series, { title, sub, format = fmt } = {}) {
  if (!rows.length) return head(title, sub) + '<p class="meta">No data.</p>';
  const total = (r) => series.reduce((s, k) => s + (r.values[k.key] || 0), 0);
  const max = Math.max(...rows.map(total), 1);
  const html = rows
    .map((r) => {
      const t = total(r);
      const segs = series
        .filter((s) => r.values[s.key])
        .map((s) => '<span style="flex:' + r.values[s.key] + ";background:" + s.color + '" title="' + esc(s.label + ": " + format(r.values[s.key])) + '"></span>')
        .join("");
      const label = r.href ? '<a class="bar-label" href="' + esc(r.href) + '">' + esc(r.label) + "</a>" : '<span class="bar-label">' + esc(r.label) + "</span>";
      return "<li>" + label + '<span class="bar-track"><span class="bar-fill" style="width:' + ((88 * t) / max).toFixed(2) + '%">' + segs + '</span><span class="bar-value">' + format(t) + "</span></span></li>";
    })
    .join("");
  return (
    '<figure class="chart">' + head(title, sub) + legend(series) + '<ol class="bars">' + html + "</ol>" +
    chartTable(["", ...series.map((s) => s.label), "Total"], rows.map((r) => [esc(r.label), ...series.map((s) => format(r.values[s.key] || 0)), format(total(r))])) +
    "</figure>"
  );
}

/** Columns per month. byMonth: {"YYYY-MM": n}. Missing months between the first and last count as 0. */
export function monthColumns(byMonth, { title, sub, what = "items" } = {}) {
  const keys = Object.keys(byMonth || {}).filter((k) => /^\d{4}-\d{2}$/.test(k)).sort();
  if (!keys.length) return head(title, sub) + '<p class="meta">No dated records.</p>';
  const months = [];
  let [y, m] = keys[0].split("-").map(Number);
  const [ly, lm] = keys[keys.length - 1].split("-").map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    months.push(y + "-" + String(m).padStart(2, "0"));
    m += 1;
    if (m > 12) (m = 1), (y += 1);
  }
  const vals = months.map((k) => byMonth[k] || 0);
  const peak = Math.max(...vals);
  const top = niceMax(peak);
  const peakAt = vals.indexOf(peak);
  const n = months.length;
  const step = n <= 15 ? 1 : n <= 30 ? 3 : n <= 60 ? 6 : 12;
  const cols = months
    .map((k, i) => '<div class="col" title="' + esc(monthName(k) + ": " + fmt(vals[i]) + " " + what) + '">' + (i === peakAt ? '<em style="bottom:' + ((100 * vals[i]) / top).toFixed(2) + '%">' + fmt(vals[i]) + "</em>" : "") + '<span style="height:' + ((100 * vals[i]) / top).toFixed(2) + '%"></span></div>')
    .join("");
  const xs = months
    .map((k, i) => {
      const jan = k.endsWith("-01");
      if (!(i === 0 || jan || (Number(k.slice(5)) - 1) % step === 0)) return "";
      const left = ((i + 0.5) / n) * 100;
      return '<span style="left:' + left.toFixed(2) + '%;transform:translateX(-50%)">' + (i === 0 || jan ? "<b>" + k.slice(0, 4) + "</b>" : "<b>&nbsp;</b>") + MONTHS[Number(k.slice(5)) - 1] + "</span>";
    })
    .join("");
  return (
    '<figure class="chart">' + head(title, sub) +
    '<div class="cols" role="img" aria-label="' + esc((title || "Per month") + ", " + monthName(months[0]) + " to " + monthName(months[n - 1]) + ", peak " + fmt(peak) + " in " + monthName(months[peakAt])) + '">' +
    '<div class="cols-y"><span>' + fmt(top) + "</span><span>" + fmt(top / 2) + "</span><span>0</span></div>" +
    '<div class="cols-plot"><div class="cols-grid"><i></i><i></i><i></i></div>' + cols + "</div>" +
    '<div class="cols-x">' + xs + "</div></div>" +
    chartTable(["Month", what[0].toUpperCase() + what.slice(1)], months.map((k, i) => [monthName(k), fmt(vals[i])])) +
    "</figure>"
  );
}
