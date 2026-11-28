# MEP profile schema (720 targets)

One file per MEP: `content/meps/{ep_identifier}.yaml`

## Evidence levels

| Level | Meaning |
|-------|---------|
| `official` | EP declaration PDF, EU institution document |
| `register` | EU Transparency Register entry |
| `journalism` | Investigative article with named MEP |
| `aggregated` | Integrity Watch / LobbyFacts computed data |

## Status

| Status | Meaning |
|--------|---------|
| `scaffold` | Auto-generated shell, no research yet |
| `draft` | Partial sources, not public-ready |
| `published` | ≥1 primary source, reviewed |
| `clean` | Official declarations checked, no documented lobby ties found |

## Money clarity (required for published profiles)

Every profile should answer at a glance: **who pays whom, how much (if known), or "meeting only / unpaid".**

| Field | Meaning |
|-------|---------|
| `money_at_a_glance` | 2–6 plain-English bullets at profile top |
| `lobby_links[].flow` | `receives` \| `pays` \| `meets` \| `member_unpaid` \| `member_paid` \| `advisory_paid` \| `gifted` \| `funded_trip` |
| `lobby_links[].plain_label` | One line a non-expert can read |
| `lobby_links[].income_band_eur` | EP declaration band (e.g. `5001-12000`) or `unpaid` or `declared_band` if band not copied yet |
| `lobby_links[].amount` + `currency` | Only when a specific figure is in the source |

**Meeting ≠ payment.** Use `flow: meets` when only access is documented.

## Full schema

See `docs/CONTENT_GUIDE.md` for the YAML template and required fields.

## UI badges

- `documented` — journalism or network membership sourced
- `official` — from EP declaration
- `register` — org in transparency register
- `clean` — explicitly reviewed, no ties found
