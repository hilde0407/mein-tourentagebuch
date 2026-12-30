"""Testauswahl (tools/testauswahl.py): Szenarien der Zuordnung Änderung -> Tests und der sichere Rückfall auf den vollen Lauf.
Lauf: python tests/test_testauswahl.py (ohne pytest; die CI ruft es bei den Node-Prüfungen auf)."""
import datetime
import os
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import testauswahl as ta  # noqa: E402

KARTE = json.loads((ROOT / "tests" / "testkarte.json").read_text(encoding="utf-8"))
TESTS = sorted({str(p.relative_to(ROOT)).replace("\\", "/") for g in KARTE["test_glob"] for p in ROOT.glob(g)})
HEUTE = datetime.date(2026, 12, 15)
FRISCH = datetime.date(2026, 12, 1)
WWW = "android/app/src/main/assets/www/"


def wahl(dateien, **kw):
    kw.setdefault("letzter_voll", FRISCH)
    return ta.auswahl(dateien, KARTE, TESTS, lambda p: (ROOT / p).read_text(encoding="utf-8", errors="replace"), heute=HEUTE, **kw)


def grundsatz():
    return {t for p in KARTE["grundsatz"] for t in ta._expand(p, TESTS)}


def test_nur_ski_js_nur_ski_tests_und_grundsatz():
    r = wahl([WWW + "js/calc-ski.js"])
    assert r["modus"] == "gezielt", r["gruende"]
    assert "tests/test_web.py::ski_2560" in r["tests"] and "tests/test_ski.js" in r["tests"] and grundsatz() <= set(r["tests"])
    assert "tests/test_web.py" not in r["tests"]


def test_nur_doku_nur_grundsatz():
    r = wahl(["docs/versionen/2.56.1.md", "README.md"])
    assert r["modus"] == "gezielt" and set(r["tests"]) == grundsatz()


def test_andere_oberflaeche_ganze_browserpruefung():
    r = wahl([WWW + "js/calc-namen.js"])
    assert r["modus"] == "gezielt" and "tests/test_web.py" in r["tests"]


def test_unbekannte_datei_voll():
    r = wahl(["zz" + "-unbekannt.xyz"])
    assert r["modus"] == "voll" and any("keine Zuordnung" in g for g in r["gruende"])


def test_workflow_manifest_css_gradle_voll():
    for f in (".github/workflows/android.yml", WWW + "app.css", WWW + "index.html", WWW + "js/db.js", "android/app/src/main/AndroidManifest.xml", "android/app/build.gradle", "tools/testauswahl.py"):
        assert wahl([f])["modus"] == "voll", f


def test_nur_versionszeilen_in_build_gradle():
    r = wahl(["android/app/build.gradle"], diff_zeilen=lambda p: ["        versionCode 2561", "        versionName '2.56.1'"])
    assert r["modus"] == "gezielt", r["gruende"]
    assert wahl(["android/app/build.gradle"], diff_zeilen=lambda p: ["        versionName '2.56.1'", "        minSdk 26"])["modus"] == "voll"


def test_zu_viele_dateien_alter_unbekannt_erzwungen():
    assert wahl([f"docs/s{i}.md" for i in range(KARTE["max_dateien"] + 1)])["modus"] == "voll"
    assert wahl(["docs/a.md"], letzter_voll=datetime.date(2026, 11, 1))["modus"] == "voll"
    assert ta.auswahl(["docs/a.md"], KARTE, TESTS, None, heute=HEUTE, letzter_voll=None)["modus"] == "voll"
    assert wahl(["docs/a.md"], erzwinge_voll=True)["modus"] == "voll"
    assert ta.letzter_voll_aus_tags(["v1", "voll-ok-2026-11-03", "voll-ok-2026-12-01"]) == datetime.date(2026, 12, 1)


def test_geaenderter_test_laeuft_selbst():
    assert "tests/test_cast_2360.py" in wahl(["tests/test_cast_2360.py"])["tests"]
    assert "tests/test_web.py" in wahl(["tests/test_web.py"])["tests"]


def test_veroeffentlichen_vergleicht_nicht_mit_sich_selbst():
    wf = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".github", "workflows", "android.yml"), encoding="utf-8").read()
    assert 'EIGENER_TAG: ${{ inputs.tag }}' in wf and '--exclude "$EIGENER_TAG"' in wf


if __name__ == "__main__":
    for n, f in sorted(globals().items()):
        if n.startswith("test_") and callable(f):
            f()
    print("test_testauswahl: ok")
