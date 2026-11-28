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

**Turnout and group loyalty (live):** HowTheyVote ODbL export, roll-call votes since the start of the 10th term (2024-07-16) only. Turnout is the share of listed roll-call votes in which the MEP voted for, against or abstained; "did not vote" can mean absent or present without voting. Group loyalty is the share of votes in which the MEP voted like the majority of their political group; a tie inside the group gives no majority and the vote is not compared. Non-attached (NI) MEPs have no group and get no loyalty figure. The analytics list of lowest loyalty needs at least 500 votes cast. Voting against one's group is normal parliamentary work and says nothing about integrity.

**Declared meetings:** shown only for MEPs whose EP meetings page was collected. Otherwise the profile says the data is not collected yet. An organisation name links to a register entry only when the EP page itself links that entry, or when the name equals exactly one register name (ignoring case and spacing).

**Gifts:** not shown. The earlier list was keyword hits in declaration PDFs, not parsed gifts.

**Register finances:** lobbying costs, total budget, revenue, EU grants, funding sources, contributions, clients, consultancies hired, staff and memberships come from the latest closed financial year in the Transparency Register XML. They are self-declared by each organisation and not verified.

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
