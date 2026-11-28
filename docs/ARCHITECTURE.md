# Architecture

## Vision

European transparency observatory for the EP: a public archive (not just a graph) linking **MEPs**, **registered lobbies**, and **verifiable sources**. Editorial model inspired by civic transparency sites like ElnetInItalia, but EU-wide with a reproducible data pipeline.

## Layers

```text
┌─────────────────────────────────────────────────────────┐
│  site/  (GitHub Pages — static HTML/CSS/JS)             │
│  hero, nav, profiles, graph, glossary, sources, legal   │
└───────────────────────────┬─────────────────────────────┘
                            │ reads site/data/*.json
┌───────────────────────────▼─────────────────────────────┐
│  euparl build  (eu-parl-observatory)                      │
│  triangulate + merge curated YAML → site/data/*.json      │
│  NO scraping here — only consume parsed data + content/    │
└───────────────────────────┬─────────────────────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        ▼                   ▼                   ▼
  data/parsed/*.json   content/*.yaml     journalism / QA
  (from scraper)       (curated ties)     (manual PRs)
        ▲
        │
┌───────┴─────────────────────────────────────────────────┐
│  transparent-scrape  (separate package / repo)            │
│  fetch + parse every machine-readable EU source           │
│  outputs neutral JSON under data/raw + data/parsed        │
└───────────────────────────────────────────────────────────┘
```

## Stack

| Part | Choice | Why |
|------|--------|-----|
| Pipeline | Python 3.11+, httpx, lxml | 100MB+ XML with recover parser |
| Site | Vanilla HTML/CSS/JS | zero build step, Pages-friendly |
| Graph | Cytoscape.js (vendored in `site/js/vendor/`) | 700+ node graphs, no runtime CDN |
| CI | GitHub Actions | deploy Pages + weekly data refresh |
| Production DB | None | all static JSON |

## Data flow

1. **transparent-scrape** (`tscrape run` or library): download and parse official sources → `data/raw/` + `data/parsed/`
2. **euparl fetch** (thin wrapper): calls scraper for lobby XML etc. into observatory `data/raw/`
3. **euparl build**: triangulate parsed JSON + `content/*.yaml` → `data/processed/` + `site/data/`
4. Commit `site/data/` locally (or weekly `update-data.yml`), then push → GHA publishes `site/` to GitHub Pages

Triangulation (observatory only): match org names to REG ids, link MEP → europarty → APPF, merge WMM + declarations + journalism with `evidence_level`, dedupe `lobby_links`.

## transparent-scrape boundary

| transparent-scrape (fetch + parse) | eu-parl-observatory (triangulate + show) |
|-----------------------------------|------------------------------------------|
| WMM profiles | merge into `content/meps/*.yaml` |
| EP API MEP list / metadata | profile cards, filters |
| Lobby register XML → org JSON | tags, browse, graph nodes |
| Accredited persons XML | EP access counts per org |
| APPF party funding XLSX | link europarty ↔ EP group |
| EP conflict declarations PDF + API | `declarations.*`, conflict rows (~10.4k dossiers) |
| EC meetings dataset 2429 | org ↔ Commission edges |
| HowTheyVote + Parltrack (ODbL) | current-term turnout and group loyalty, external MEP links |
| Integrity Watch / EPDB (probe only) | optional enrichment when APIs stable |

Scraper outputs **facts from sources**. Observatory outputs **the public archive** (merged, sourced, static site).

## Roadmap

### Phase 1 (current — shipped)

- Full transparency register with auto topic tags
- 747 MEP term-10 profiles (lazy-loaded JSON per MEP in `site/data/mep/`)
- Interactive explorer: search, filters, compare, bookmarks, one shareable page per MEP (`mep.html?id=`) and per organisation (`org.html?id=`)
- Accredited persons → lobby EP access counts
- Site: separate pages with one navigation (home, MEPs, organisations, legislative files, conflict declarations, declared interests, trackers, Commission meetings, money, votes, political groups, network map, data and sources, methodology, what changed). Old `index.html#mep/…`, `#org/…`, `#procedure/…` and section anchors redirect to the new pages. Shared code in `site/js/page.js` (header, search, tables, CSV) and `site/js/charts.js`; one stylesheet `site/css/site.css`.
- Organisation pages load one shard of `site/data/org/` (register row, Commission meetings, accredited staff, linked MEPs); the register list loads the slim `organizations_browse.json`
- `tools/check_links.py`: checks internal links and data files directly and opens a sample of every external link pattern in Chromium (Playwright); writes `site/data/link_status.json`, which pages read to mark hosts that were down
- Curated YAML profiles for documented ties (journalism + official sources)
- Static GitHub Pages deploy (vanilla JS, no per-MEP HTML templates)
- HowTheyVote current-term turnout and group loyalty + Parltrack external links (ODbL)
- Conflict PDF text ingest complete locally (~10,414 rows with text)

### Phase 2 (next)

- Co-voting graph + structural metrics from roll-call data (HTV export in use; full graph not built yet)
- Commission meetings enrichment on org/MEP cards (2429 live; historical datasets optional)
- Timeline views, Integrity Watch bulk ingest, EPDB vote integration when APIs stable
- Optional static JSON API docs for third parties

### Phase 3

- External contributions (PRs on `content/`)
- Multilingual UI (EN/IT/FR)

## Deploy

`main` branch → `deploy-pages.yml` uploads committed `/site` (no build step on push).

Weekly `update-data.yml` runs fetch+build on the runner and commits `site/data/` only when the build keeps the conflict, profile and voting counts of the committed data. The runner has no conflict PDFs or WMM data, so full refreshes are built locally and pushed.

### What stays out of git

See root `.gitignore`: `data/raw/` (~2 GB PDFs/XML), `data/parsed/`, `data/processed/`. The public site is served from committed `site/data/` (~80 MB, compact JSON) plus static assets.

### CI dependency

`pyproject.toml` installs transparent-scrape from GitHub. `update-data.yml` checks it out next to the repo and installs it in editable mode. For local work on both repos, run `pip install -e ../transparent-scrape` after installing this package.
