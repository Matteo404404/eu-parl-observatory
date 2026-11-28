# Methodology

How we turn public EU data into the observatory archive, and what the results do **not** mean.

---

## Automated topic tags on lobby organisations

Tags are **not** editorial judgments. They are keyword rules applied to text organisations declare in the Transparency Register (name, goals, interests, legislative proposals).

**Implementation:** `transparent-scrape` → `transparent_scrape/core/tags.py`  
`src/euparl/tags.py` in this repo re-exports the same rules for tests.

To change tags: edit `transparent-scrape`, reinstall the dependency, run `build` again.

| Tag | Example signals in declared text |
|-----|----------------------------------|
| `israel_palestine` | israel, palestin, gaza, knesset, … |
| `russia_energy` | russia, gazprom, rosneft, … |
| `tobacco` | tobacco, philip morris, vaping, … |
| `defense` | military, nato, arms, … |
| `big_tech` | google, meta, digital services act, … |
| `finance` | bank, insurance, basel, … |
| `agriculture` | cap, pesticide, farmer, … |
| `fossil_fuels` | oil, gas, shell, pipeline, … |

An organisation may carry multiple tags. False positives are possible; featured curated cards should be manually reviewed.

---

## MEP ↔ organisation links

Three evidence levels (shown as badges in the UI):

| Level | Meaning |
|-------|---------|
| **register** | Organisation's own register declaration (e.g. contacts with Parliament) |
| **aggregated** | Derived from EP / WMM financial or meeting declarations |
| **documented** | Curated `content/` profile with `sources[]` (journalism or official docs) |

Triangulation merges these into `lobby_links` without deduplicating away conflicting evidence; the UI shows flow type (receives money, meets, advisory role, etc.).

---

## Conflict-of-interest dossier rows

Each row comes from the EP **meps-declarations** API. Fields include procedure code, parliamentary role, date, and self-reported `awarenessOfConflict`.

Optional **PDF excerpts** come from downloaded declaration PDFs. A row can have metadata without an excerpt if the PDF is missing or text extraction failed.

We do **not** infer conflicts that MEPs did not declare.

---

## Analytics and rankings

Dashboard counts (flows, top linked orgs, income bands, cabinet meeting volumes) are **descriptive statistics** over the current dataset snapshot. They are not rankings of "most corrupt" actors.

---

## Structural metrics

**Rebellion rate (live):** HowTheyVote ODbL export — % of roll-call votes against political group majority, shown per MEP and in analytics.

**Co-voting graph (planned):** group assortativity, modularity, full network from roll-call data. Same framework as separate polarization research code; not built in the site yet.

---

## Limitations

- The Transparency Register relies on lobby self-reporting; under-reporting is possible.
- Automated tags can misclassify; they are a **search aid**, not findings of fact.
- Unregistered or sub-threshold lobbying is out of scope.
- The archive supports journalism; it does not replace it.
- Conflict PDF coverage grows over time; the public site does not show ingest percentages.

---

## Reproducibility

```bash
python -m euparl.cli fetch
python -m euparl.cli build
```

Output is deterministic given the same institutional exports and `content/` files. Local PDF caches (`data/raw/`) affect excerpt availability but not dossier metadata counts.

---

## CLI audit (developers only)

```bash
python -m euparl.cli audit
```

Reports rows with PDF text, files on disk, and rough download estimates. Not shown on the public website.
