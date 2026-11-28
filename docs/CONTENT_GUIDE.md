# Curated content guide

Files in `content/` are the editorial core. The automated pipeline does not replace them.

## File types

| Folder | Schema | Example |
|--------|--------|---------|
| `content/organizations/` | `organization.yaml` | Lobby with context and sources |
| `content/meps/` | `mep.yaml` | MEP + documented ties |
| `content/glossary/` | `term.yaml` | Concepts (Chatham House Rules, …) |
| `content/sources/` | `source.yaml` | Numbered bibliography |

## `mep.yaml` schema

```yaml
id: mep-example
mep_identifier: "257457"
name: Jane Example
country: DE
political_group: S&D
party_national: SPD
badges:
  - type: documented
    label: Parliamentary network member
    organization_id: org-example
link_level: documented
summary: |
  Neutral, fact-based short text.
links:
  - organization_id: "1234567890-12"
    relationship: parliamentary_network
    evidence_level: documented
sources:
  - title: "Example article"
    url: https://...
    date: "2025-03-01"
    publisher: Example News
status: published   # draft | published
```

## `organization.yaml` schema

```yaml
id: org-example
register_id: "484729417069-69"
name: Example Lobby Association
also_known_as: [ELA]
tags: [defense]
featured: true
summary: |
  Registered in Brussels. Description from public sources only.
sources:
  - title: LobbyFacts entry
    url: https://lobbyfacts.eu/...
    date: "2026-01-01"
```

## Tone

- Fact-based, sourced claims for anything sensitive
- No criminal accusations without a court or authority ruling
- Separate organisational ties from political positions
- Set `last_reviewed` when updating a profile

## Legal

Every `published` profile needs at least one verifiable primary source. See [LEGAL.md](LEGAL.md).
