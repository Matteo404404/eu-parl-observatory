#!/usr/bin/env bash
# One-time / after clone: create venv and install observatory + sibling scraper.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
python3 -m venv .venv
.venv/bin/pip install -U pip
.venv/bin/pip install -e ".[dev]" --no-deps
.venv/bin/pip install -e "../transparent-scrape"
.venv/bin/pip install httpx lxml openpyxl pyyaml python-dateutil pdfplumber
echo "ok — run: source .venv/bin/activate"
