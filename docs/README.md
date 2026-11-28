# Documentation index

English documentation for **EU Parliament Transparency Observatory**.

## Start here

| Document | Audience | Summary |
|----------|----------|---------|
| [../README.md](../README.md) | Everyone | Install, build, what to commit |
| [DATA_SOURCES.md](DATA_SOURCES.md) | Researchers, journalists | Official URLs and how we use them |
| [METHODOLOGY.md](METHODOLOGY.md) | Researchers | Tags, evidence, limits |
| [LEGAL.md](LEGAL.md) | Everyone | Disclaimer, attribution, responsible use |
| [SECURITY.md](SECURITY.md) | Developers, security reviewers | XSS, supply chain, CI, privacy |

## Building the archive

| Document | Audience | Summary |
|----------|----------|---------|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Developers | Pipeline, repos, deploy |
| [CONTENT_GUIDE.md](CONTENT_GUIDE.md) | Contributors | Curated YAML schemas |
| [MEP_PROFILE_SCHEMA.md](MEP_PROFILE_SCHEMA.md) | Contributors | Field reference for `mep.yaml` |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | Contributors | PR workflow, standards |

## Transparency commitments

1. **Source-first** — institutional data is linked or attributed in the UI and in curated `sources[]`.
2. **Separation** — bulk register tags are automated keyword matches, not editorial accusations.
3. **Reproducibility** — `euparl fetch` + `euparl build` document the path from raw exports to `site/data/`.
4. **Corrections** — factual fixes welcome with a primary source (see [LEGAL.md](LEGAL.md)).
