# Contributing

Thank you for helping document EU institutional transparency. This project combines **reproducible official data** with **curated, source-linked profiles**.

## Ways to contribute

1. **Curated profiles** — YAML in `content/meps/`, `content/organizations/`, `content/glossary/`
2. **Factual corrections** — GitHub issues with a primary source URL
3. **Code** — pipeline (`src/euparl/`), static site (`site/`), tests (`tests/`)
4. **Documentation** — `docs/` and `README.md`

## Curated content standards

Every published claim in `content/` must have at least one entry in `sources[]`:

```yaml
sources:
  - title: "Article or register page title"
    url: https://...
    date: "2026-01-15"
    publisher: "Outlet or institution name"
```

Rules:

- Document **organisational ties** and **declared interests**, not criminal allegations.
- Use neutral wording; let readers draw conclusions from linked evidence.
- Set `status: draft` until reviewed; use `published` when ready for the site build.
- See [docs/CONTENT_GUIDE.md](docs/CONTENT_GUIDE.md) for schemas.

## Code changes

```bash
pip install -e ".[dev]"
pytest
ruff check src tests
python -m euparl.cli build
```

Keep diffs focused. Match existing style in `src/euparl/` and `site/js/` (shared helpers in `page.js` and `charts.js`). Run `python tools/check_links.py` after changing links.

## What not to commit

See [.gitignore](.gitignore). In particular:

- `data/raw/` (PDFs, XML downloads, ~2 GB)
- `data/parsed/`, `data/processed/` (regenerate with scrape + build)
- Secrets, `.env`, local notes

**Do commit** `site/data/` after a successful `build` if you want GitHub Pages to serve the latest aggregates.

## Pull request checklist

- [ ] Curated YAML includes `sources[]` for factual claims
- [ ] No large binaries or `data/raw/` paths in the diff
- [ ] `pytest` passes
- [ ] `python -m euparl.cli build` succeeds (if you changed pipeline or content)
- [ ] Wording in [docs/LEGAL.md](docs/LEGAL.md) spirit (no unsupported accusations)

## Code of conduct

Be precise, cite sources, and assume good faith. Disagreement is welcome; harassment is not.
