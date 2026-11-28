# Official data sources

All machine-readable datasets used by the pipeline. Last reviewed: June 2026.

Every aggregate on the public site should be traceable to one of these sources or to a `sources[]` URL in curated YAML.

---

## EU Transparency Register

| Dataset | URL | Refresh |
|---------|-----|---------|
| Organisations (XML) | https://transparency-register.europa.eu/odplastorganisationxml_en | Daily |
| Accredited persons (XML) | https://transparency-register.europa.eu/odplastaccreditedxml_en | Daily |

**Fields used:** name, REG id, category, country, goals, interests, budget range, EP accredited headcount, legislative proposal text, and from the latest closed financial year: lobbying costs, total budget, revenue, EU grants, funding sources, contributions, clients, consultancies hired, staff (persons and FTE), memberships, intergroups, registration and update dates. Site files: `org_finance/NN.json`, sharded by the last two digits of the register id.

**Attribution:** European Union Transparency Register. Organisation self-declarations; not verified by this project.

---

## European Parliament Open Data API v2

| Item | Value |
|------|-------|
| Base URL | `https://data.europarl.europa.eu/api/v2` |
| Accept header | `application/ld+json` |
| Developer docs | https://data.europarl.europa.eu/en/developer-corner/opendata-api |

| Endpoint | Use in this project |
|----------|---------------------|
| `/meps?parliamentary-term=10` | Current-term MEP roster |
| `/meps/{id}` | Group, country, committees, mandate |
| `/corporate-bodies` | Organisation id → label |
| `/meps-declarations?person-id={id}&parliamentary-term=10` | Conflict-of-interest dossier rows |

---

## Where's My MEP (WMM)

| Item | Value |
|------|-------|
| Site | https://www.whatsmymep.com |
| Use | Outside activities, meetings, income bands (parsed by transparent-scrape) |

WMM is a third-party civic tool aggregating EP declaration data. We link to it where a MEP profile exists.

---

## Conflict-of-interest declarations (dossier)

**Pipeline** (`transparent-scrape` → `eu-parl-observatory`):

1. **API metadata** — one EP API call per MEP → rows with `doc_id`, date, title, role, `awarenessOfConflict`, PDF URL. Stored in `data/parsed/declarations/conflicts/{mep_id}.json`. **Complete for all 741 MEPs (~10,800 rows).**
2. **PDF download** — each row has a unique `DCI-…` id. PDF saved to `data/raw/declarations/DCI-….pdf` (~83 KB average). Canonical host: `data.europarl.europa.eu/distribution/doc/…`
3. **Text extraction** — `pdfplumber`; rows with >100 characters of text count as ingested. Full text stays in parsed JSON; the site shows a short excerpt only.
4. **Site export** — `python -m euparl.cli build` → MEP profiles + `conflicts_summary.json`.

**Status (local CLI):** `python -m euparl.cli audit` — as of 2026-06-19, **10,803/10,803 rows with PDF text (100%)** locally; site export shows 10,414 dossier rows with **0 pending**.

**Retry a missing PDF:**

```bash
cd transparent-scrape
tscrape declarations refresh-pdfs --out ../eu-parl-observatory/data
cd ../eu-parl-observatory && python -m euparl.cli build
```

**Estimated disk:** ~875 MB conflict PDFs; financial PDFs ~1.4 GB.

---

## European Commission lobby meetings (dataset 2429)

| Item | Value |
|------|-------|
| Source | EC transparency initiative |
| URL | https://ec.europa.eu/transparencyinitiative/meetings/ |
| Ingest | `tscrape ec-meetings fetch` (transparent-scrape) |
| Site use | Per-organisation meeting list in register drawer; cabinet aggregates in analytics |

---

## Authority for European Political Parties and Foundations (APPF)

| Item | Value |
|------|-------|
| Source | APPF public reports (XLSX / structured exports), https://www.appf.europa.eu/en/donations-and-contributions |
| Site use | Europarty funding totals, top donors by year (`appf_funding.json`) |

Files moved to `/telastatic/cmsdata/` in 2026; transparent-scrape now uses the new paths and lists 2025 and 2026 donation tables. On 2026-11-28 the APPF CDN answered HTTP 403 to non-browser clients, so the site still shows 2020–2024.

---

## HowTheyVote.eu

| Item | Value |
|------|-------|
| Site | https://howtheyvote.eu |
| License | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| Ingest | `tscrape howtheyvote fetch` or `tscrape postprocess` (transparent-scrape) |
| Site use | Per-MEP turnout and group loyalty for the current term, votes page listing every MEP (NI have no group figure) |

Current-term roll-call turnout and votes with or against the political group majority. Descriptive statistics only; not a measure of integrity or wrongdoing. See METHODOLOGY.md.

---

## MEP meetings with interest representatives (EP pages)

| Item | Value |
|------|-------|
| Source | Each MEP's "past meetings" page on europarl.europa.eu |
| Ingest | `tscrape ep-meetings fetch --out data` (resumable, ~1 request/s) |
| Site use | Meetings tab on MEP profiles; register links on exact match only |

Status 2026-11-28: not collected. The EP CDN answers HTTP 403 to non-browser clients on these pages, and the batch stops instead of disguising its client. Profiles say "not collected yet".

Official alternative checked 2026-11-28: the EP Open Data API (data.europarl.europa.eu/api/v2) has an /events endpoint for parliamentary activities but no endpoint or vocabulary for meetings with interest representatives was found, and the EU open data portal lists no such EP dataset. Until access is granted, pages saved by hand in a browser can be imported:

    tscrape ep-meetings import path/to/saved-pages --out data

Each saved file must contain the MEP id (any EP page does) or start with it in the file name. A saved full page holds only the meetings shown on screen, so press "load more" until all are listed before saving. The same route exists for APPF spreadsheets: `tscrape appf import FILE --year YYYY --out data`. Draft access requests: docs/access-requests.txt.

---

## Parltrack

| Item | Value |
|------|-------|
| Site | https://parltrack.eu |
| License | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| Ingest | `tscrape parltrack status` + `tscrape parltrack meps` |
| Site use | Assistants per MEP (copied from the EP pages), dump freshness metadata. The site was down (HTTP 502) on the 2026-11-28 link check, so profiles name Parltrack as the source without linking it while `site/data/link_status.json` lists it as down; the EP assistants page is linked first. |

---

## EPDB (European Parliament Data Base)

| Item | Value |
|------|-------|
| Site | https://www.epdb.eu |
| API | `https://api.epdb.eu` (probed via `tscrape epdb status`) |
| Site use | Not linked: www.epdb.eu failed with a TLS error on 2026-11-28. The data page states that no EPDB data is used. |

Council and EP vote aggregates. **Probe only** (2026-06-19): `reachable: false`, SSL cert verify failed on all probed endpoints. Full integration when stable documented endpoints are available.

---

## OpenSanctions

| Item | Value |
|------|-------|
| Source | https://www.opensanctions.org |
| Use | PEP identifier and citizenship fallback on MEP profiles where matched |

OpenSanctions is enrichment only; it does not imply wrongdoing.

---

## Curated content (`content/`)

Journalism, register pages, and public statements. **Every factual sentence in a curated profile must have `sources[]` with URL and date.**

Acceptable source types:

- Transparency Register organisation page (REG id)
- EP or Commission official documents
- Investigative journalism with a stable URL
- Public statements (with archive link where possible)

---

## Exposed on the public site (from parsed data)

| Dataset | Site feature |
|---------|--------------|
| EC meetings 2429 | Register org drawer, analytics cabinet chart |
| APPF party_details | Funding section, europarty bars |
| MEP committees / mandate | Profile overview |
| WMM income | Profile income tab |
| Register interests + accredited staff | Organisation page (`org.html?id=`) |
| Conflict dossier rows + excerpts | Conflict declarations page and MEP profile tab |
| OpenSanctions | PEP link on profile when present |
| HowTheyVote turnout and group loyalty | MEP profile, votes page (ODbL); member links use `howtheyvote.eu/members/{id}` |
| Parltrack MEP index | Assistants source (ODbL) |
| EPDB probe | Data page status note |

---

## Planned sources (not yet in production)

| Dataset | Command / source | Value |
|---------|------------------|-------|
| EC meetings 1419 / 1924 | `tscrape ec-meetings fetch --dataset …` | Historical Commission access |
| APPF 2025, 2026 | `tscrape appf fetch --years 2025,2026` (blocked by APPF CDN; table layout not yet parsed) | Updated europarty funding |
| Mandate backfill | `tscrape postprocess --enrich-mandates` | `mandate_active` for all MEPs |
| Roll-call co-voting graph | HTV CSV (in use for turnout and loyalty) | Full network metrics, not built yet |
| Integrity Watch bulk | when datahub reopens | Additional PEP/sanctions context |
| EPDB vote history | when API SSL/endpoints stable | Council alignment aggregates |

---

## Attribution requirement

Always cite the **original institution** when reusing data. Raw exports remain under the terms of the EU institutions and third-party publishers. This project's MIT license applies to **code**; institutional data is not "owned" by this repository.
