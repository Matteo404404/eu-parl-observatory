from euparl.procedures import ProcedureIndex, declared_title, proc_key

IDX = ProcedureIndex(
    {
        "2024/0061": {"reference": "2024/0061(COD)", "title": "European Defence Industry Programme and framework of measures"},
        "2021/2251": {"reference": "2021/2251(INI)", "title": "Implementation report on the Recovery and Resilience Facility"},
        "2025/2008": {"reference": "2025/2008(INI)", "title": "Future of the EU biotechnology and biomanufacturing sector"},
        "2024/0100": {"reference": "2024/0100(COD)", "title": "Twin title"},
        "2024/0101": {"reference": "2024/0101(COD)", "title": "Twin title"},
    }
)

TEXT = """Capacity::
Shadow rapporteur
relevant committee or delegation: ITRE - Committee on Industry, Research and Energy
parliamentary procedure: Future of the EU biotechnology and biomanufacturing sector
Conflicts of interest
"""


def test_proc_key_formats():
    assert proc_key("2024/0234(COD)") == "2024/0234"
    assert proc_key("proc/2024-0234") == "2024/0234"
    assert proc_key(None) is None


def test_rules_in_order():
    assert IDX.resolve({"refers_to": ["eli/dl/proc/2024-0178"]}) == ("2024/0178", "reference")
    assert IDX.resolve({"title": "x 2023/0413 (COD) y"}) == ("2023/0413", "title_code")
    assert IDX.resolve({"pdf_text": "procedure 2025/0571R(APP) interim"}) == ("2025/0571", "text_code")
    assert IDX.resolve({"pdf_text": TEXT, "document_date": "2025-03-01"}) == ("2025/2008", "title_exact")


def test_declared_title_reads_line_after_committee():
    assert declared_title(TEXT) == "Future of the EU biotechnology and biomanufacturing sector"
    assert declared_title("no committee line here") is None


def test_title_matching_guards():
    assert IDX.match_title("European Defence Industry Programme and a framework of measures", 2025)[0] == "2024/0061"
    # an own-initiative report from 2021 is not the same file as one declared in 2025
    assert IDX.match_title("Implementation of the Recovery and Resilience Facility", 2025) == (None, None)
    # two procedures share the title: no match
    assert IDX.match_title("Twin title", 2025) == (None, None)
