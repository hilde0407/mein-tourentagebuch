#!/usr/bin/env python3
"""2.36.0: statische Prüfung der Cast-Brücke (Diashow auf den Fernseher streamen). Ohne Android-SDK, ohne Browser: liest Quelltexte und prüft zugesagte Eigenschaften
(Server nur im Heimnetz, nur Token-Pfade, kein Zugriff auf andere Dateien, Brücke und Manifest verdrahtet, Bibliotheken wie in Meine Touren, Versionsstellen)."""
import os
import pathlib
import re
import sys

R = pathlib.Path(__file__).resolve().parent.parent
J = R / "android/app/src/main/java/de/tourentagebuch/app"
A = R / "android/app/src/main/assets/www"


def lies(p):
    return pathlib.Path(p).read_text(encoding="utf-8")


def ok(b, msg):
    if not b:
        print("FEHLER:", msg)
        sys.exit(1)


bridge, server, regeln, opts, main = (lies(J / n) for n in ("CastBridge.java", "CastServer.java", "CastRegeln.java", "CastOptionsProvider.java", "MainActivity.java"))
manifest = lies(R / "android/app/src/main/AndroidManifest.xml")
gradle = lies(R / "android/app/build.gradle")
props = lies(R / "android/gradle.properties")
styles = lies(R / "android/app/src/main/res/values/styles.xml")
show = lies(A / "js/v-show.js")
css = lies(A / "app.css")
icons = lies(A / "js/icons.js")

# ---- Verdrahtung
ok('addJavascriptInterface(cast, "MTCast")' in main and "cast.init()" in main and "cast.ende()" in main and "new CastBridge(this, web)" in main, "MainActivity: Brücke MTCast anlegen, init, ende (onDestroy)")
ok("OPTIONS_PROVIDER_CLASS_NAME" in manifest and "de.tourentagebuch.app.CastOptionsProvider" in manifest, "Manifest: Cast-Optionen")
ok("CHANGE_WIFI_MULTICAST_STATE" in manifest, "Manifest: Multicast für die Gerätesuche")
ok("MTCastTheme" in styles and "Theme.AppCompat" in styles and "MTCastTheme" in bridge, "Theme für die Geräteauswahl (AppCompat-Kontext)")
ok("ContextThemeWrapper" in bridge and "CastGeraeteDialog" in bridge and "MediaRouteChooserDialog" in lies(R / "android/app/src/main/java/de/tourentagebuch/app/CastGeraeteDialog.java") and "Theme_AppCompat_Light_NoActionBar" in bridge, "Geräteauswahl mit Theme-Kontext und Rückfall")
ok("DEFAULT_MEDIA_RECEIVER_APPLICATION_ID" in opts and "setResumeSavedSession(false)" in opts and "setStopReceiverApplicationWhenEndingSession(true)" in opts, "Standard-Medienempfänger, keine Wiederaufnahme")
for dep in ("play-services-cast-framework:21.5.0", "androidx.mediarouter:mediarouter:1.7.0", "androidx.appcompat:appcompat:1.7.0", "kotlin-bom:1.8.22"):
    ok(dep in gradle, "Gradle: " + dep)
ok(re.search(r"^android\.useAndroidX=true", props, re.M), "AndroidX an")
_app = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "android/app/src/main/java/de/tourentagebuch/app")
ok("ZeppLoginActivity.offen == 0" in open(os.path.join(_app, "MainActivity.java"), encoding="utf-8").read(), "2.74.1: Zepp-Anmeldung wird nicht angehalten")
_z = open(os.path.join(_app, "ZeppLoginActivity.java"), encoding="utf-8").read()
ok("offen++" in _z and "offen--" in _z, "2.74.1: Zähler der offenen Zepp-Anmeldung")
ok("versionName '2.75.0'" in gradle and "versionCode 181" in gradle, "Version in build.gradle")
for dep in ("okhttp:4.12.0", "smbj:0.13.0", "bcprov-jdk18on:1.85"):
    ok(dep in gradle, "bisherige Bibliothek bleibt: " + dep)

# ---- Methoden der Brücke (Name und Umfang dokumentiert im Kopf der Klasse)
for m in ("verfuegbar", "status", "start", "freigeben", "senden", "stop"):
    ok(re.search(r"@JavascriptInterface\s+public\s+\w+\s+" + m + r"\(", bridge), "Brücke: " + m)
ok(len(re.findall(r"@JavascriptInterface", bridge)) == 6, "Brücke: genau sechs Methoden für die Seite")
ok("window.MTCast" in bridge and "freigeben(idsJson)" in bridge and "senden(fotoId, titel)" in bridge, "Brücke ist im Klassenkopf dokumentiert")
ok("senden" in bridge and "tabelle.tokenVon(fotoId)" in bridge and "nicht-freigegeben" in bridge, "senden nur für freigegebene Fotos")
ok("urlFuerLog" in bridge and not re.search(r"AppLog\.log\([^;]*\burl\b(?!\w)[^;]*\);", bridge.replace("CastRegeln.urlFuerLog(url)", "")), "Adresse mit Token nie im Protokoll")
ok("endCurrentSession(true)" in bridge and bridge.count("sitzungEnde()") >= 5, "Sitzungsende beendet Server und Token")

# ---- Server: nur Heimnetz, nur Token, kein Dateizugriff aus der Anfrage
ok("new ServerSocket(0, 20, InetAddress.getByName(adresse))" in server and "istPrivat(adresse)" in server, "Server bindet an eine private Adresse")
ok(not re.search(r"new ServerSocket\(\s*\d+\s*\)|new ServerSocket\(\s*0\s*\)|0\.0\.0\.0", server), "Server nicht auf allen Schnittstellen")
ok("getRemoteSocketAddress" in server and "istPrivat(((InetSocketAddress)" in server, "nur Verbindungen aus privaten Adressen")
ok("tabelle.foto(CastRegeln.tokenAusPfad(rq[1]))" in server, "Foto nur über die Token-Tabelle")
ok(not re.search(r"new File\([^)]*(rq|ziel|pfad|path)\b", server, re.I) and server.count("new File(") == 1 and "new File(dir, id + \".jpg\")" in server, "Datei nur aus streng geprüfter Kennung (nie aus der Anfrage)")
ok("getCanonicalPath().startsWith(dir.getCanonicalPath() + File.separator)" in server and "streamFoto(id)" in server, "Kennung und Ordner doppelt geprüft")
ok("getAssets" not in server and "getCacheDir" not in server and "getExternal" not in server and "openFileInput" not in server, "Server greift auf keine anderen Dateien zu")
ok("MAX_LANG = 2000" in server and "QUALITAET = 85" in server and "Bitmap.CompressFormat.JPEG" in server and "ExifInterface" not in server, "verkleinert auf 2000 px, JPEG 85 %, neu geschrieben (ohne Exif)")
ok("equals(\"OPTIONS\")" in server and "equals(\"HEAD\")" in server and "CastRegeln.bereich(range" in server and "405" in server, "OPTIONS, HEAD, Range, andere Methoden 405")
ok("Access-Control-Allow-Origin: *" in regeln and "Access-Control-Expose-Headers" in regeln and "Content-Range" in regeln and "Accept-Ranges" in regeln, "CORS-Köpfe")
ok("pool = Executors.newFixedThreadPool(4)" in server and "setSoTimeout" in server and "MAX_ZEILE = 2048" in regeln and "b.size() > MAX_ZEILE" in regeln, "Grenzen: Fäden, Zeitlimit, Zeilenlänge")
# 2.57.2 (TD-04): feste Gesamtfrist für Anfrage- und Kopfzeilen (nicht nur Lese-Zeitlimit je Aufruf); die Prüfung mit tröpfelnder Gegenstelle steht in tests/android/PfadRegelnCheck.java
ok("CastRegeln.zeile(in, frist)" in server and "CastRegeln.KOPF_MS" in server and "Kopfzeilen zu langsam" in regeln and "KOPF_MS = 10_000L" in regeln and "MAX_KOPFZEILEN = 60" in regeln, "Gesamtfrist für die Kopfzeilen")
ok(re.search(r"^import android\.", regeln, re.M) is None, "CastRegeln ohne Android-Klassen (mit javac prüfbar)")
ok(not re.search(r"okhttp|nanohttpd|ktor|jetty|netty", server, re.I), "keine schwere neue Abhängigkeit")

# ---- Oberfläche
ok("window.MTCast" in show and "cast.verfuegbar()" in show and "id: 'sh-cast'" in show, "Seite: Knopf nur mit Brücke")
ok("Auf Fernseher streamen" in show and "Streamen beenden" in show and "Verbinde mit dem Fernseher …" in show, "Seite: Texte nach Leitfaden")
ok("cast.freigeben(" in show and "cast.senden(p.id" in show and "cast.stop()" in show and "removeEventListener('mtcast'" in show, "Seite: freigeben, senden, stop, Ereignis abmelden")
ok("Kein Heimnetz-WLAN gefunden" in show and "Code: " in show, "Seite: Meldungen")
ok(re.search(r"\bcast:\s*'<path", icons) and ".sh-ctl.c7" in css and ".sh-note" in css, "Symbol und Stil")
ok("MTCast" in lies(R / "docs/LEITFADEN-BEGRIFFE.md") and "MTCast" in lies(R / "docs/versionen/2.36.0.md"), "Brücke in Leitfaden und Versionsnotiz dokumentiert")

# ---- Versionsstellen
v = lies(R / "docs/versionen/2.36.0.md")
ok(v.startswith("# 2.36.0") and "Nicht auf einem Gerät geprüft" in v and "Testanleitung" in v and v.count("\n1. ") + v.count("\n2. ") + v.count("\n3. ") >= 3, "Versionsnotiz: ehrlich ungeprüft, Testanleitung")
ok("tabelle.ersetzen(" in bridge and "server.vergessen(" in bridge and "ungueltig:zuviele" in bridge and "castFenster" in show and "freigeben(JSON.stringify(castFenster()))" in show, "2.36.1: Fenster statt aller Fotos, ersetzen")
ok(not re.search(r"list\.forEach\(p => \{ if \(castFoto", show), "2.36.1: nie die ganze Liste freigeben")
ok("2.36.1" in lies(R / "README.md") and lies(R / "docs/versionen/2.36.1.md").startswith("# 2.36.1") and "Nicht auf einem Gerät geprüft" in lies(R / "docs/versionen/2.36.1.md"), "2.36.1: README, Handbuch, Versionsnotiz")
ok("2.36.2" in lies(R / "README.md") and lies(R / "docs/versionen/2.36.2.md").startswith("# 2.36.2") and "Nicht auf einem Gerät geprüft" in lies(R / "docs/versionen/2.36.2.md"), "2.36.2: README, Handbuch, Versionsnotiz")
ok("CAPABILITY_VIDEO_OUT" in bridge and "kein-bildschirm" in bridge and "endCurrentSession" in bridge and "kein-bildschirm" in show and "CastGeraeteDialog" in bridge and "onFilterRoutes" in lies(R / "android/app/src/main/java/de/tourentagebuch/app/CastGeraeteDialog.java"), "2.36.2: Bildschirm-Prüfung nach dem Verbinden, gefilterte Auswahl, Meldung")
ok("2.36.3" in lies(R / "README.md") and "Nicht auf einem Gerät geprüft" in lies(R / "docs/versionen/2.36.3.md") and "Küche" in lies(R / "docs/versionen/2.36.3.md"), "2.36.3: README, Handbuch, Versionsnotiz")
_dlg = lies(R / "android/app/src/main/java/de/tourentagebuch/app/CastGeraeteDialog.java")
ok("isDefault()" in _dlg and "CastRegeln.behalten" in _dlg and "static boolean zeigeRoute" in lies(R / "android/app/src/main/java/de/tourentagebuch/app/CastRegeln.java"), "2.36.3: Gerät selbst ausgeblendet, Rückfall")
ok("2.36.0" in lies(R / "README.md") and "Regeln 15 bis 19" in lies(R / "docs/LEITFADEN-BEGRIFFE.md"), "README, Handbuch, Leitfaden nennen 2.36.0")
ok("CastRegelnCheck" in lies(R / ".github/workflows/android.yml") and "test_cast_2360.py" in lies(R / ".github/workflows/android.yml"), "CI ruft die Prüfungen auf")
ok('src="user"' not in lies(R / "android/app/src/main/res/xml/network_security_config.xml"), "TD-01: keine Benutzer-Zertifikate")
# 2.69.4 Akku: Webansicht im Hintergrund anhalten, außer bei Vordergrunddiensten / Cast
main_java = (J / "MainActivity.java").read_text(encoding="utf-8")
ok("onStop()" in main_java and "web.pauseTimers()" in main_java and "web.resumeTimers()" in main_java, "Webansicht wird im Hintergrund angehalten und beim Zurückkehren fortgesetzt")
ok("hintergrundArbeit()" in main_java and "si.foreground" in main_java and "cast.aktiv()" in main_java, "Ausnahme bei Vordergrunddiensten und Cast-Verbindung")
ok("boolean aktiv()" in (J / "CastBridge.java").read_text(encoding="utf-8"), "CastBridge.aktiv() vorhanden")

# 2.70.0 DLNA/UPnP als zweiter Weg zum Fernseher
dlna_r = (J / "DlnaRegeln.java").read_text(encoding="utf-8"); dlna_n = (J / "Dlna.java").read_text(encoding="utf-8")
ok(re.search(r"^import android\.", dlna_r + dlna_n, re.M) is None, "DlnaRegeln/Dlna ohne Android-Klassen (mit javac prüfbar)")
ok("setInstanceFollowRedirects(false)" in dlna_n and "CastRegeln.istPrivat" in dlna_n and "MAX_ANTWORT" in dlna_n and "esc(" in dlna_r, "DLNA: keine Weiterleitungen, nur private Adressen, Größengrenze, Maskierung")
ok("fernseherWaehlen()" in bridge and "dlnaVerbinden(" in bridge and "dlnaLaden(" in bridge and "dlnaBeenden()" in bridge and "createMulticastLock" in bridge, "CastBridge: Auswahl, Verbinden, Laden, Beenden, Multicast-Sperre")
ok("DlnaCheck" in lies(R / ".github/workflows/android.yml") and "CHANGE_WIFI_MULTICAST_STATE" in lies(R / "android/app/src/main/AndroidManifest.xml"), "CI ruft DlnaCheck auf; Multicast-Berechtigung vorhanden")
ok("AppLog.log(\"DLNA: verbunden mit \" + g.name)" in bridge and not re.search(r"AppLog\.log\([^;]*\burl\b(?!\w)[^;]*\);", (bridge + dlna_n).replace("CastRegeln.urlFuerLog(url)", "").replace("CastRegeln.urlFuerLog(a[0])", "")), "DLNA: Adresse mit Token nie im Protokoll")

print("test_cast_2360: ok")
