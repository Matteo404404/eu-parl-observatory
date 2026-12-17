# EU Parliament Transparency Observatory

A source-linked archive of European Parliament transparency data: the EU Transparency Register, MEP financial and conflict-of-interest declarations, Commission lobby meetings and europarty funding (APPF), published as a static site.

![Pipeline: transparent-scrape fetches and parses EU sources into data/, euparl build merges them with curated YAML into site/data JSON, and GitHub Pages serves the static site](docs/diagram.png)
*How it works, as of 17 Dec 2026. Source: [docs/diagram.html](docs/diagram.html).*

Live site: [matteo404404.github.io/eu-parl-observatory](https://matteo404404.github.io/eu-parl-observatory/)

This is an independent civic project, not affiliated with the European Parliament or the European Commission. Registered lobbying is legal. The archive maps declared ties and public records and makes no criminal accusations.

## What is in it

The committed build (`site/data/stats.json`, `site/data/conflicts_summary.json`) covers:

- 18,144 Transparency Register organisations, 11,525 of them auto-tagged by topic keywords
- 747 MEPs of the 10th term, with lazy-loaded profiles in `site/data/mep/`
- 10,803 per-dossier conflict-of-interest declaration rows from 689 MEPs, all with PDF text
- Current-term roll-call turnout and group loyalty per MEP from HowTheyVote (ODbL): 5,036 votes since 2024-07-16, non-attached MEPs excluded from loyalty
- Self-declared register finances per organisation (lobbying costs, budget, revenue, EU grants, funding sources, clients, consultancies hired, staff, memberships) in `site/data/org_finance/`
- Commission meeting logs (dataset 2429), searchable on `site/meetings.html`, and APPF europarty funding
- Structured declarations of private interests for 738 MEPs and event-attendance declarations for 158 (`site/interests.html`, profile tab)
- 651 legislative files named in conflict declarations, with main votes by group and the member's own vote after each declaration (`site/files.html`)
- Ten topic trackers with curated lists in `content/trackers/` (`site/trackers.html`)
- Assistants per MEP from Parltrack, CSV downloads and a catalogue (`site/data.html`), and a build-to-build change log (`site/changes.html`)

The site has one page per topic with a shared navigation: home, MEPs (`meps.html`, one page per member at `mep.html?id=`), organisations (`orgs.html`, `org.html?id=`), legislative files, conflict declarations, declared interests, trackers, Commission meetings, money, votes, political groups, network map, data and sources, methodology and what changed. Old links such as `index.html#mep/<id>` redirect.

The register, MEP roster and Commission meetings were fetched on 2026-11-28. The conflict declarations, Where's My MEP profiles, HowTheyVote and APPF data date from the last full local scrape in July 2026.

Each aggregate traces to an EU register, EP open data or a cited URL in `content/`. The UI separates register data, declaration extracts and curated notes. See [docs/METHODOLOGY.md](docs/METHODOLOGY.md).

## Install

Requires Python 3.11 or newer. The fetch and parse layer lives in [transparent-scrape](https://github.com/Matteo404404/transparent-scrape), which is installed from GitHub as a dependency.

```bash
git clone https://github.com/Matteo404404/eu-parl-observatory.git
cd eu-parl-observatory
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
pytest
```

Tests that need the local `data/parsed/` tree skip when it is absent.

To work on both repositories at once, clone transparent-scrape next to this one and install it after the step above, so the editable copy replaces the one from GitHub:

```bash
pip install -e ../transparent-scrape
```

## Fetch data and build the site

```bash
euparl fetch    # register XML, EP MEP roster, APPF, Commission meetings into data/
euparl build    # triangulate into site/data/*.json (run `tscrape ep-declarations structure --out data` first for declared interests)
euparl audit    # conflict PDF ingest stats (local only)
```

`python -m euparl.cli <command>` works the same way. `euparl fetch` stops at the APPF step while the APPF URLs are broken (see Limits); `tscrape run --out data --sources ep,lobby,ec_meetings --no-pdf` fetches the rest.

`fetch` does not download conflict-of-interest PDFs, Where's My MEP profiles or HowTheyVote data. Those come from transparent-scrape; they need thousands of requests and about 2.7 GB of disk:

```bash
tscrape run --out data --sources declarations,wmm,howtheyvote,parltrack,opensanctions
tscrape postprocess --out data --conflict-pdfs
euparl build
```

Without them the build still runs, but the conflict, income and voting sections stay empty.

Preview locally:

```bash
python -m http.server 8765 --bind 127.0.0.1 --directory site
```

Then open http://127.0.0.1:8765 and hard-refresh after each build.

Check every link (needs the dev extras and `playwright install chromium` once):

```bash
python tools/check_links.py
```

It checks internal links and data files directly, opens a sample of each external link pattern in Chromium, prints a table and writes `site/data/link_status.json`; pages read that file to say when a source site was down. It exits non-zero when a link is broken.

## Layout

```text
content/           Curated YAML (glossary, groups, funding notes, source lists, tracker include/exclude/press lists)
data/raw/          Downloaded XML/PDF/XLSX (gitignored)
data/parsed/       Normalised JSON from transparent-scrape (gitignored)
data/processed/    Build intermediates (gitignored)
docs/              Methodology, sources, legal, architecture
site/              Static frontend (HTML/CSS/JS) and the built site/data/*.json
src/euparl/        Triangulation and site export
tests/             pytest suite
tools/             check_links.py (link checker)
```

`site/data/` is committed because GitHub Pages has no backend. It is about 80 MB of compact JSON in the working tree.

## Deploy

| Workflow | Trigger | What it does |
|----------|---------|--------------|
| `deploy-pages.yml` | Push to `main` | Publishes the committed `site/` folder as is. It does not run `fetch` or `build`. |
| `update-data.yml` | Weekly (Mon 06:00 UTC) and manual | Runs `fetch` and `build` on the runner and commits `site/data/` if it changed. It refuses to commit when the build has fewer conflict rows, profiles or votes than the committed data. |
| `tests.yml` | Push and pull request | Runs `pytest`. |

The runner has no conflict PDFs or Where's My MEP data, so a full refresh has to be built locally and pushed. Commits made by the weekly workflow use `GITHUB_TOKEN` and do not trigger a Pages deploy; the next push does.

## Limits

- The register is self-declared and incomplete by design; topic tags are keyword matches, not judgments.
- APPF files moved to new paths, which transparent-scrape now uses (2025 and 2026 added), but the APPF CDN answered HTTP 403 to non-browser clients on 2026-11-28, so the site still shows 2020–2024.
- EPDB and Integrity Watch are status probes only.
- MEP meetings with interest representatives are not collected yet. `tscrape ep-meetings fetch` exists, but on 2026-11-28 the EP CDN answered HTTP 403 to non-browser clients, so profiles say "not collected yet".
- Gifts are not shown: the earlier list was keyword hits in declaration PDFs, not parsed gifts.

## Documentation

| Document | Contents |
|----------|----------|
| [docs/README.md](docs/README.md) | Documentation index |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | Official APIs, registers, attribution |
| [docs/METHODOLOGY.md](docs/METHODOLOGY.md) | Tags, evidence levels, limits |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Pipeline, stack, deploy |
| [docs/CONTENT_GUIDE.md](docs/CONTENT_GUIDE.md) | Writing curated YAML |
| [docs/LEGAL.md](docs/LEGAL.md) | Disclaimer, responsible use, licensing |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute |

## License

- Code: [MIT](LICENSE)
- Curated YAML and site copy: cite the project; original sources remain with their publishers (see [docs/LEGAL.md](docs/LEGAL.md))
- EU institutional data: subject to source terms; always attribute the original register or API

## Corrections

Open a GitHub issue with a primary source link. Corrections to curated content should include `sources[]` in the same format as `content/`.