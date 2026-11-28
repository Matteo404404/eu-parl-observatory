from euparl.tags import tag_text


def test_tobacco_tag():
    tags = tag_text("Philip Morris International", "tobacco harm reduction policy")
    assert "tobacco" in tags


def test_israel_tag():
    tags = tag_text("European Friends of Israel", "Knesset delegation")
    assert "israel_palestine" in tags


def test_no_false_empty():
    assert tag_text("") == []
