import json
from pathlib import Path

from euparl.assistants import load_assistants


def test_reads_one_record_per_line(tmp_path: Path):
    recs = [
        {"UserID": 1, "assistants": {"accredited": ["B Name", "A Name"], "local": []}, "meta": {"updated": "2026-05-30"}},
        {"UserID": 2, "assistants": {"accredited": ["X"]}},
        {"UserID": 3},
    ]
    dump = tmp_path / "ep_meps.json"
    dump.write_text("[" + "\n,".join(json.dumps(r) for r in recs) + "]\n", encoding="utf-8")
    out = load_assistants(dump, {"1", "3"})
    assert list(out) == ["1"]
    assert out["1"]["groups"] == [{"type": "Accredited assistants", "names": ["A Name", "B Name"]}]
    assert out["1"]["updated"] == "2026-05-30"
