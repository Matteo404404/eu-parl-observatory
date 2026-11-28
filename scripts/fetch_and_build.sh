#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python -m euparl.cli fetch
python -m euparl.cli build
echo "done. preview: python -m http.server 8080 --directory site"
