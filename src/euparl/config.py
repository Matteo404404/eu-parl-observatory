from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_RAW = ROOT / "data" / "raw"
DATA_PARSED = ROOT / "data" / "parsed"
DATA_PROCESSED = ROOT / "data" / "processed"
CONTENT = ROOT / "content"
SITE = ROOT / "site"
SITE_DATA = SITE / "data"
SITE_URL = "https://matteo404404.github.io/eu-parl-observatory"

EP_API = "https://data.europarl.europa.eu/api/v2"
EP_TERM = 10

LOBBY_ORG_XML = "https://transparency-register.europa.eu/odplastorganisationxml_en"
LOBBY_ACCRED_XML = "https://transparency-register.europa.eu/odplastaccreditedxml_en"

NS = {"tr": "http://intragate.ec.europa.eu/transparencyregister/odp"}
