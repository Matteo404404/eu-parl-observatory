# Security and trust

How this static observatory handles risk: supply chain, browser safety, data ethics, and operations.

---

## Threat model

| Surface | Exposure |
|---------|----------|
| **Public site** | Static HTML/CSS/JS + JSON on GitHub Pages. No login, no backend, no user uploads. |
| **Build pipeline** | Local CLI or GitHub Actions fetch EU public APIs and write `site/data/`. |
| **Visitors** | Read-only browsing; bookmarks and theme in `localStorage` only. |

We do **not** store passwords, payment data, or private messages.

---

## Frontend security

### XSS (cross-site scripting)

- User-facing strings from JSON are rendered with `escapeHtml()` before `innerHTML`.
- External links go through `safeHttpUrl()` (`http:` / `https:` only). `javascript:` and `data:` URLs are dropped.
- Source chips use `rel="noopener noreferrer"` on `target="_blank"` links.

### Supply chain

- **Cytoscape** is vendored in `site/js/vendor/cytoscape.min.js` (pinned 3.30.2). The live site does not load scripts from unpkg/CDN at runtime.
- Google Fonts are the remaining third-party request. Self-hosting fonts would remove that dependency.

### Content Security Policy

GitHub Pages does not expose custom HTTP headers on the free tier. If you move to a CDN with headers, a sensible baseline:

```
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
font-src 'self' https://fonts.gstatic.com;
img-src 'self' data:;
connect-src 'self';
frame-ancestors 'none';
base-uri 'self';
form-action 'none';
```

`unsafe-inline` is needed today because the UI sets some inline styles from JS. Tightening that is a future hardening step.

### Privacy

- No analytics trackers, ad scripts, or fingerprinting in the repository.
- `localStorage` keys: `euparl_theme`, `euparl_saved`, `euparl_recent` (device-local only).

---

## Data and legal risk

This project publishes **public-interest information** about officials and organisations from official registers. That is not a CVE, but it is the main non-technical risk:

| Topic | Mitigation in this repo |
|-------|-------------------------|
| Defamation / over-claiming | [LEGAL.md](LEGAL.md), evidence badges, methodology limits |
| PEP labels (OpenSanctions) | Shown as third-party enrichment with link to source, not an accusation |
| GDPR | Public-register data on MEPs in official capacity; no private contact harvesting |
| Right of reply | GitHub issues + PR workflow for corrections |

See [METHODOLOGY.md](METHODOLOGY.md) for what aggregates do **not** mean.

---

## CI / GitHub Actions

| Workflow | Risk | Notes |
|----------|------|-------|
| `deploy-pages.yml` | Low | Read repo, upload `site/` artifact. `id-token` for Pages OIDC only. |
| `update-data.yml` | Medium | `contents: write` + auto-commit. Pin actions (`@v4`, `@v5`). `continue-on-error` on sibling scrape checkout. |

Recommendations:

- Enable **Dependabot** for GitHub Actions and pip.
- Protect `main` with required status checks before merge.
- Rotate tokens if a maintainer machine is compromised.

---

## Reproducibility and integrity

- Every public figure should trace to a URL in `sources[]` or an EU open-data endpoint ([DATA_SOURCES.md](DATA_SOURCES.md)).
- Run `python -m euparl.cli audit` locally before large data commits.
- Do not commit secrets (`.env`, API keys). The fetch layer uses public endpoints only.

---

## Reporting vulnerabilities

Open a **private** GitHub security advisory or email the maintainer with:

1. Component (site JS, workflow, scraper)
2. Steps to reproduce
3. Impact (XSS, data leak, workflow takeover, etc.)

We aim to acknowledge within a few days and patch verified issues promptly.
