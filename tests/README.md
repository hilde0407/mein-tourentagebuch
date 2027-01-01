# Tests (Mein Tourentagebuch)

* **Node:** `node tests/test_parse.js`, `test_calc.js`, `test_gleitschirm.js`, `test_gelaende.js`, `test_satellit.js`, `test_ski.js`, `test_skitag.js`, `test_trackfahrt.js` (seit 2.69.1 auch die Fahrt-Regel: Tabelle aus Meine Touren 3.126.1), `test_begriffe.js`, `test_takt.js` (Akku: Takt der Oberfläche bei verdeckter App, Hülle ohne Dauerläufer), `test_tempo.js` (Tempo-Warnung: Grenzen je Sportart wie in Java, Vorschlag „Fahrt am Ende abschneiden“, Verdrahtung; die Erkennung selbst prüft `tests/android/TempoWacheCheck.java` mit `javac`, z. B. Wanderung + Autofahrt, Stau, einmal je Fahrt, später, Schalter aus); **Java-Prüfungen** in `tests/android` (siehe `.github/workflows/android.yml`) – billig, laufen immer.
* **Browser:** `python tests/test_cast_2360.py`, `python tests/test_web.py` (ein langes Skript, ca. 35 min; einzelne Blöcke: `TD_NUR=ski_2560` oder mehrere `TD_NUR=ski_2560,gleitschirm_2510`, nur Blöcke, die ohne Vorarbeit anderer Blöcke laufen); z. B. `TD_NUR=tempo_2690` (Frage „Du bewegst dich schnell“ in der Attrappe-Hülle, Beenden, Vorschlag auf der Tourseite) oder `TD_NUR=holen_zuordnung_2670` (Touren holen: dieselbe Wanderung nicht doppelt) oder `TD_NUR=neuverbinden_2642`, `python tests/audit_kontrast.py --fail`.
* **Wartezeiten:** `ms(n)` in `test_web.py` skaliert alle Obergrenzen (`TD_WAIT_FACTOR`, in der CI 2, lokal 1); keine nackten Zahlen in `timeout=`. 3D-Blöcke beenden ihren Kontext mit `schliesse_3d(ctx, pg)` (Szene zerstören, `about:blank`, schließen, auf den Leerlauf des GPU-Prozesses warten) statt fest zu schlafen. Bei einem Hänger schreibt `faulthandler` alle 20 min die Stacks ins Protokoll.

## Testauswahl: nur die passenden Tests, der volle Lauf monatlich

* **Standard** (Push, „Veröffentlichen“): `tools/testauswahl.py` vergleicht mit dem Vorgänger-Commit bzw. dem letzten Release-Tag und wählt die Browser-Prüfungen nach `tests/testkarte.json`: Grundsatz-Satz (Cast, Kontrast) + Regeln (Ski-Dateien → Blöcke `ski_2560` + `ski_satellit_2660`, Gleitschirm/3D → `gleitschirm_2510` + `ski_2560` + Satellit-Blöcke, sonstige App-Skripte → ganze `test_web.py`, Doku → nur der Grundsatz-Satz). Das Protokoll nennt geänderte Dateien, Regeln, Tests, Rückfall und das Datum des letzten vollen Laufs.
* **Rückfall auf voll:** Datei ohne Zuordnung, Kerndatei (`index.html`, `app.css`, `app.js`, `db.js`, `store.js`, `util.js`, `ui.js`, Manifest, Gradle außer Versionszeilen, Workflows, `testauswahl.py`/`testkarte.json`, `ski_fixture.js`), mehr als 40 Dateien, letzter voller Erfolg älter als 31 Tage oder unbekannt.
* **Voller Lauf:** monatlich (am 1., 03:17 UTC), auf Abruf (Actions → Android-App → Run workflow mit `voll`, oder „Veröffentlichen“ mit `voll`) und als Rückfall. Nach einem vollen Erfolg auf `main` setzt der Workflow den Git-Tag `voll-ok-JJJJ-MM-TT`.
* **Lokal:** `python tools/testauswahl.py --basis v2.56.0 --zeige` (Trockenlauf), `--dateien a b`, `--voll`; Test der Auswahl: `python tests/test_testauswahl.py`.
* **Pflege:** neue Tests/Blöcke in `tests/testkarte.json` eintragen; fehlt eine Zuordnung, läuft sicherheitshalber alles.

## Fester Testtag (Januar/Februar)

Anfang des Jahres gibt es „dieses Jahr“ noch kaum Daten, Tests für Jahresziele und Rückblick scheitern dann. Die CI startet die Browser-Prüfung deshalb über `tools/testuhr.sh python tests/test_web.py`:
im Januar und Februar steht die Uhr auf dem 15.12. des Vorjahres, sonst bleibt alles unverändert. Anderer Tag: `MT_TESTTAG="JJJJ-MM-TT 12:00"` (Linux, braucht `gcc`).

## Wartung

`tests/test_wartung.py` (ohne pytest: `python tests/test_wartung.py`, die CI ruft es bei den Node-Prüfungen auf) prüft die monatliche Wartung (`tools/wartung.py`, Workflow „Wartung“, `docs/WARTUNG.md`) ohne Netz. Der Testkarte nach läuft er bei jeder Änderung an `tools/wartung*`.
