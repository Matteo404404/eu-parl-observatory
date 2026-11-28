import { fmt, loadJson, setupPage } from "./page.js";

setupPage();
const [stats, ec, vs] = await Promise.all([
  loadJson("data/stats.json"),
  loadJson("data/ec_meetings_summary.json").catch(() => ({})),
  loadJson("data/voting_summary.json").catch(() => ({})),
]);
const fact = (href, value, label) => '<div class="fact"><a href="' + href + '"><strong>' + fmt(value) + "</strong><span>" + label + "</span></a></div>";
document.getElementById("facts").innerHTML =
  fact("meps.html", stats.mep_count, "MEPs of the 10th term") +
  fact("declarations.html", stats.conflict_declarations, "conflict-of-interest declarations") +
  fact("files.html", stats.files, "legislative files named in them") +
  fact("orgs.html", stats.lobby_organizations, "registered organisations") +
  fact("meetings.html", ec.total_meetings, "Commission meetings with them") +
  fact("votes.html", stats.vote_count, "roll-call votes since " + (vs.since || "2024-07-16"));
document.getElementById("updated").textContent = (stats.generated_at || "").slice(0, 10);
