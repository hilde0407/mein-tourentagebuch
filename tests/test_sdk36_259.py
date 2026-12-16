"""2.59.0 – Android-Zielniveau 36: Gradle/Manifest/Workflow, Rand-zu-Rand-Rahmen, Zurück-Rückruf, Zeitgrenze der dataSync-Dienste (statisch)
und die Rechenregeln (reines Java). Lauf: pytest oder `python tests/test_sdk36_259.py`."""
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "android/app/src/main/java/de/tourentagebuch/app"


def lies(p):
    return Path(p).read_text(encoding="utf-8")


def test_gradle_ziel_36():
    g = lies(ROOT / "android/app/build.gradle")
    assert re.search(r"^\s*compileSdk 36\b", g, re.M) and re.search(r"^\s*targetSdk 36\b", g, re.M) and re.search(r"^\s*minSdk 26\b", g, re.M)
    assert "version '8.10.1'" in lies(ROOT / "android/build.gradle")      # erste AGP-Reihe mit API 36, verlangt Gradle 8.11.1
    wf = lies(ROOT / ".github/workflows/android.yml")
    assert 'gradle-version: "8.11.1"' in wf and "platforms;android-36" in wf and "RandRegelnCheck" in wf
    soll = lies(ROOT / "tools/wartung_soll.json")
    assert '"ziel_sdk_pflicht": 36' in soll and '"compile_sdk_empfohlen": 36' in soll


def test_manifest():
    m = lies(ROOT / "android/app/src/main/AndroidManifest.xml")
    assert 'android:enableOnBackInvokedCallback="true"' in m
    assert "BOOT_COMPLETED" not in m and "SCHEDULE_EXACT_ALARM" not in m and "screenOrientation" not in m
    # jeder dataSync-Dienst braucht eine Zeitgrenzen-Behandlung (Android 15: sonst Absturz nach 6 Stunden)
    for name in re.findall(r'android:name="\.(\w+)"\s+android:exported="false"\s+android:foregroundServiceType="dataSync"', m):
        assert "public void onTimeout(int startId, int fgsType)" in lies(D / (name + ".java")), name


def test_rand_rahmen_und_zurueck():
    ma = lies(D / "MainActivity.java")
    assert "new Raender(this, web)" in ma and "setContentView(raender.wurzel()" in ma and "ZurueckHilfe.an(this)" in ma and "raender.vollbild(on)" in ma
    assert "new Raender(this, root)" in lies(D / "ZeppLoginActivity.java") and "ZurueckHilfe.an(this)" in lies(D / "ZeppLoginActivity.java")
    vp = lies(D / "VideoPlayerActivity.java")
    assert "new Raender(this, root)" in vp and "ZurueckHilfe.an(this)" in vp
    r = lies(D / "Raender.java")
    assert "SDK_INT >= 35" in r and "android.R.attr.statusBarColor" in r and "WindowInsets.Type.ime()" in r and "WindowInsets.CONSUMED" in r
    z = lies(D / "ZurueckHilfe.java")
    assert "registerOnBackInvokedCallback" in z and "a.onBackPressed()" in z


def test_rand_regeln_java():
    if not shutil.which("javac"):
        return
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(["javac", "-d", t, str(D / "RandRegeln.java"), str(ROOT / "tests/android/RandRegelnCheck.java")], check=True)
        r = subprocess.run(["java", "-cp", t, "de.tourentagebuch.app.RandRegelnCheck"], capture_output=True, text=True, cwd=t)
        assert r.returncode == 0 and "OK" in r.stdout, r.stdout + r.stderr


if __name__ == "__main__":
    fehler = 0
    for n, f in sorted(globals().items()):
        if n.startswith("test_") and callable(f):
            try:
                f()
                print("ok  ", n)
            except Exception as e:  # noqa: BLE001
                fehler += 1
                print("FEHL", n, repr(e))
    sys.exit(1 if fehler else 0)
