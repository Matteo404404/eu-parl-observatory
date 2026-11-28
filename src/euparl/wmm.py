"""Thin wrapper — WMM logic lives in transparent_scrape."""

from __future__ import annotations

from euparl.config import CONTENT
from euparl.exporters.mep_yaml import build_mep_yaml_dict, write_mep_yaml as _write_mep_yaml
from transparent_scrape.sources.wmm import (
    WMM_BASE,
    WmmActivity,
    WmmMeeting,
    WmmProfile,
    fetch_wmm_html,
    load_wmm_profile,
    parse_wmm_profile,
    profile_to_dict,
)

__all__ = [
    "WMM_BASE",
    "WmmActivity",
    "WmmMeeting",
    "WmmProfile",
    "build_mep_yaml_dict",
    "fetch_wmm_html",
    "load_wmm_profile",
    "parse_wmm_profile",
    "profile_to_dict",
    "write_mep_yaml",
]


def write_mep_yaml(mep_id: str, ep_meta: dict | None = None, *, force: bool = False):
    return _write_mep_yaml(mep_id, CONTENT / "meps", ep_meta, force=force)
