# Mein Tourentagebuch – Handbuch

**Für Anwenderinnen und Anwender · Stand: Version 2.64.0 (Text; Bilder von 2.62.1 bis 2.64.0)**

Dieses Handbuch erklärt Schritt für Schritt, wie du mit **Mein Tourentagebuch** arbeitest: Touren aufzeichnen, planen und importieren, ansehen und auswerten, mit Fotos verbinden, Wanderführer abhaken, alles sichern und – wenn du magst – mit der Server-App „Meine Touren“ abgleichen. Es richtet sich an Menschen, die die App benutzen, nicht an Entwickler.

* Die Installation steht kurz auch in der [README](../README.md); verbindliche Namen und Bedienmuster in [LEITFADEN-BEGRIFFE.md](LEITFADEN-BEGRIFFE.md); was sich in welcher Version geändert hat, in [docs/versionen](versionen/).
* Dieses Handbuch gibt es auch als **PDF**: [Handbuch-Mein-Tourentagebuch.pdf](Handbuch-Mein-Tourentagebuch.pdf).
* Alle Bilder zeigen **erfundene Beispieldaten** (Tourennamen, Orte, Zahlen und Fotos sind ausgedacht). Die Texte auf den Knöpfen stehen so da, wie du sie in der App siehst.

> **Hinweis zu den Bildern:** Die Aufnahmen stammen aus der Oberfläche der App in einem Testbrowser mit nachgestellter Android-Hülle. Die Kartenkacheln (OpenStreetMap) sind darin künstlich gezeichnet, deshalb sieht der Kartenhintergrund anders aus als auf deinem Handy; die Fotos sind einfache Farbverläufe mit Bergsilhouette; Gelände und Satellitenbild der Seite „Flug“ sind künstlich erzeugt. Funktionen, die nur auf dem Handy selbst laufen (GPS-Aufzeichnung, Kamera, Sprachansagen, Ordner und Netzwerkfreigaben), sind hier mit nachgestellten Werten gezeigt. Die Aufnahmen entstanden mit Version 2.62.1, die zu 2.63.0 und 2.64.0 geänderten (Wanderführer, Fotos an Meine Touren senden) mit Version 2.64.0; die Uhr des Testbrowsers stand zu Beginn auf dem 16. Dezember 2026, deshalb stimmen „heute“, Wochen-Serie und Jahreszahlen zu den erfundenen Touren.

> **Hinweis zur Prüfung:** Die Versionsnotizen halten fest, was auf einem echten Handy und gegen echte Dienste geprüft wurde und was bisher nur im Browser-Test mit nachgestellter Hülle. Das betrifft vor allem neuere Funktionen (zum Beispiel Offline-Karten, Panorama, Video zuschneiden, 3D-Strecke als Video, den Abgleich mit Meine Touren, die Wanderführer-Namen, die Erkennung von Personen auf Fotos und das Zählen gleicher Strecken). Wo du sie nutzt, sieh sie bitte zuerst an einer Test-Tour an und prüfe das Ergebnis.

<a id="inhalt"></a>

## Inhaltsverzeichnis

1. [Einführung und Überblick](#k1)
2. [Installation, Prüfsumme und Updates](#k2)
3. [Erste Schritte und Navigation](#k3)
4. [Die Startseite](#k4)
5. [Aufzeichnen](#k5)
6. [Touren und die Tourseite](#k6)
7. [Planen: Tour planen und geplante Touren](#k7)
8. [Touren importieren](#k8)
9. [Wanderführer](#k9)
10. [Zusammenarbeit mit „Meine Touren“](#k10)
11. [Karte, Offline-Karten, 3D-Strecke und Flug](#k11)
12. [Fotos und Videos](#k12)
13. [Schlagwörter, Alben, Reisen und Mehrtagestouren](#k13)
14. [Statistik und Auswertungen](#k14)
15. [Teilen und Exportieren](#k15)
16. [Sicherung und Wiederherstellung](#k16)
17. [Einstellungen im Überblick](#k17)
18. [Datenschutz und Berechtigungen](#k18)
19. [Fehlerbehebung und häufige Fragen](#k19)
20. [Glossar](#glossar)
21. [Versionsübersicht](#k21)

---

<a id="k1"></a>

## 1. Einführung und Überblick

**Zweck:** Mein Tourentagebuch ist dein **privates Tourenbuch auf dem Android-Handy**. Wanderungen, Radtouren, Läufe, Skitouren und andere Touren liegen **nur auf deinem Handy** – mit Karte, Höhenprofil, Fotos, Statistik und Auswertungen. Es gibt kein Konto, keinen Server und keine Cloud, in der deine Daten liegen müssen.

**Was die App kann (Auswahl):**

* Touren per GPS **aufzeichnen** – im Hintergrund, mit Pause, Fotos, Videos, Pins und Panorama, mit **Sprachansagen** auf einer geplanten Route und mit Sicherung, falls die Aufzeichnung unterbrochen wird.
* Touren **planen**: Wegpunkte setzen, auf Wegen routen, Höhenprofil und geschätzte Gehzeit; geplante Touren in **Ordnern** sammeln.
* Touren **importieren**: aus Dateien (GPX, FIT, TCX, KML, ZIP), Komoot, Strava, Zepp/Amazfit, Bosch eBike Flow, per Teilen-Menü, über einen Link oder aus einem überwachten Ordner. Die App erkennt, was es schon gibt, und legt nichts doppelt an.
* **Wanderführer** anlegen (Bücher mit GPX-Dateien) und sehen, welche Buchtouren du schon gewandert bist.
* **Fotos und Videos** automatisch den Touren zuordnen, Diashow, Erzählung, Orte aus der Tour ergänzen, doppelte Fotos aufräumen.
* **Karte** mit allen Touren, **Offline-Karten** für unterwegs ohne Netz, **3D-Strecke** über die Tour, bei Gleitschirmflügen die Seite **Flug**.
* **Statistik** mit vier Reitern (**Übersicht** mit Jahresvergleich und Zielen, **Bestwerte**, **Auswertung** mit der Fitness-Einordnung, **Kalender**) und der **Jahresrückblick**.
* **Teilen und Exportieren**: Tour als PDF oder Bild, GPX, Komoot-Paket; Jahresrückblick als PDF oder Bild.
* **Sicherung** der Touren (Datei `.mtl`) und der Fotos und Videos (ZIP), auf Wunsch automatisch.
* Optional: Zusammenarbeit mit der Server-App **„Meine Touren“**.

**Was die App bewusst nicht ist:** Sie ist keine Navigations-App mit Karten-Download für ganze Länder und kein soziales Netzwerk. Sie hat keine Werbung und keine Analyse- oder Absturzmeldedienste; die Oberfläche ist deutsch.

![Überblick: Start, Tourenliste, Tour und Aufzeichnung](handbuch/bilder/ueberblick.png)

**Begriffe:** Die App und dieses Handbuch benutzen für dieselbe Sache immer dasselbe Wort (verbindlich in [LEITFADEN-BEGRIFFE.md](LEITFADEN-BEGRIFFE.md)). Die wichtigsten:

| Sache | So heißt es |
| --- | --- |
| Art der Tour (Wandern, Radtour, Skitour …) | **Sportart** |
| Tour per GPS mitschreiben | **aufzeichnen** (Aufzeichnung) |
| Foto oder Video machen | aufnehmen (Aufnahme) |
| Stichwort an einer Tour | **Schlagwort** („Schlagwörter & Alben“) |
| Messwerte | **Strecke**, **Aufstieg**, **Dauer**, **Bewegungszeit** (Dauer ohne Pausen) |
| Beste Werte | **Bestwerte** |
| Tour, die noch bevorsteht | **geplante Tour** (Funktion „Planung“; Seite „Planen“, Knopf „Neue Tour planen“) |
| Daten vom Dienst oder von der Uhr abrufen | **holen** („Touren holen“) |
| Daten aus einer Datei | **importieren** |
| Vorhandenes vergleichen und angleichen | **abgleichen** (nur mit Meine Touren und Komoot) |
| Datei erzeugen | **exportieren** |
| Kopie aller Daten | **Sicherung** (sichern, wiederherstellen) |
| Dieselbe Tour mehrfach | **mögliche doppelte Tour** |

Ein ausführliches [Glossar](#glossar) steht am Ende.

<a id="k2"></a>

## 2. Installation, Prüfsumme und Updates

### Installieren

1. Öffne auf GitHub **Releases** des Projekts, wähle die neueste Version und lade **Tourentagebuch.apk** (daneben liegt **Tourentagebuch.apk.sha256**).
2. Öffne die Datei. Android fragt einmal, ob der Browser oder der Dateimanager Apps installieren darf – erlaube das.
3. **Google Play Protect** kann die App prüfen oder warnen, weil sie nicht aus dem Play Store kommt. Lass die Prüfung zu und fahre nach eigener Abwägung fort.
4. Starte die App „Mein Tourentagebuch“.

Die App braucht Android mit WebView (auf aktuellen Handys vorhanden). Seit 2.61.0 ist sie für **Android 16** gebaut (Zielniveau 36, wie Google es für neue Apps und Updates verlangt); sie läuft weiter auch auf älteren Android-Versionen. Auf Android 15 und 16 zeichnet das System Fenster bis an den Rand des Bildschirms: Die App lässt deshalb oben und unten einen Rand für Statusleiste, Kamera-Ausschnitt, Navigationsleiste und Tastatur frei und färbt den Streifen oben in Petrol, damit nichts unter den Leisten verschwindet. Die **Zurück-Geste** (Wischen vom Rand) und die Zurück-Taste tun dasselbe wie bisher. Version 2.61.0 ist auf einem Xiaomi-Handy mit Android 17 getestet: Fotos aufnehmen, Querformat und die Aufzeichnung bei gesperrtem Bildschirm laufen, Status- und Navigationsleiste zeigen keine Streifen. Auf anderen Geräten und Android-Versionen ist es noch nicht geprüft (siehe Versionsnotiz 2.61.0). Einige Funktionen unterscheiden sich nach Android-Version: Videos in die Galerie kopieren und Bilder „In Galerie speichern“ gibt es ab Android 10; Benachrichtigungen (laufende Aufzeichnung) brauchen auf neueren Android-Versionen deine Erlaubnis.

### Prüfsumme und Signatur (optional, empfohlen)

* **Prüfsumme:** `sha256sum Tourentagebuch.apk` muss denselben Wert ergeben wie in der Versionsbeschreibung bzw. in der Datei `Tourentagebuch.apk.sha256` (`sha256sum -c Tourentagebuch.apk.sha256` im selben Ordner). Unter Windows: `certutil -hashfile Tourentagebuch.apk SHA256`.
* **Signatur:** Veröffentlichte Versionen sind mit dem Schlüssel des Projekts signiert ([signieren.md](signieren.md)). Android installiert Updates nur über dieselbe Signatur. Selbst gebaute oder Test-APKs tragen eine andere Signatur und lassen sich nicht über eine veröffentlichte Version legen (zuerst die andere Version deinstallieren – vorher eine **Sicherung** machen, siehe [Kapitel 16](#k16)). Die Signatur zeigt `apksigner verify --print-certs Tourentagebuch.apk`. Selbst bauen und veröffentlichen: [SELBST-VERWALTEN.md](SELBST-VERWALTEN.md).

### Updates

Die App prüft beim Start **höchstens alle 12 Stunden** bei github.com (öffentliche Release-Seite des Projekts), ob es eine neue Version gibt. Übertragen wird nur diese Anfrage, ohne Anmeldung und ohne Daten von dir.

* Gibt es eine neuere Version, erscheint auf **Start** ein ruhiger Hinweis: „Neue Version 2.28.0 verfügbar (installiert: 2.27.0)“ mit den Knöpfen **Herunterladen** (öffnet die Release-Seite im Browser; nichts wird von selbst geladen oder installiert) und **Später** (bis eine noch neuere Version erscheint).
* Unter **Mehr → Einstellungen → Über die App → Updates** schaltest du die Prüfung mit **Auf neue Version prüfen** ab (Vorgabe: an) oder prüfst mit **Jetzt prüfen** von Hand; dort stehen auch die ersten Zeilen der Änderungsliste.
* Offline, Fehler und Rate-Limit bleiben still.
* Ein Update installierst du, indem du die neue **Tourentagebuch.apk** öffnest und die Frage „Aktualisieren?“ bestätigst. Deine Daten bleiben erhalten (sie liegen in der App). Mach trotzdem vor jedem Update eine Sicherung.

### Berechtigungen

Die App fragt erst, wenn die Funktion gebraucht wird:

| Berechtigung | Wofür |
| --- | --- |
| **Standort** | Aufzeichnung (GPS), Mein Standort auf der Karte |
| **Fotos** und deren Aufnahmeort | Fotos den Touren zuordnen, Position der Fotos |
| **Benachrichtigungen** | laufende Aufzeichnung (Vordergrunddienst), Hintergrundarbeiten wie Offline-Karten oder Sicherungen |
| Internet | Karten-Kacheln, Routing, Importe, Update-Prüfung (siehe [Kapitel 18](#k18)) |

<a id="k3"></a>

## 3. Erste Schritte und Navigation

### Der erste Start

Solange noch keine Tour im Tagebuch steht, zeigt **Start** ein Willkommen mit den drei Wegen zur ersten Tour: **Aufzeichnung starten**, **Touren importieren** und **Tour planen**.

![Willkommen, solange noch keine Tour da ist](handbuch/bilder/start-leer.png)

Beim ersten Start fragt die App außerdem ruhig: „Nutzt du auch „Meine Touren“ (eigener Server)?“ – **Nein, nur das Tagebuch** (Vorgabe) oder **Ja, mit Meine Touren**. Bei „Nein“ gibt es in der ganzen App keine Knöpfe, Hinweise und Texte zu Meine Touren und keinen einzigen Netzaufruf dorthin. Ändern kannst du das jederzeit unter **Mehr → Einstellungen → Zusammenarbeit** ([Kapitel 10](#k10)). Wer die Verbindung schon früher genutzt hat, wird beim Update automatisch auf „Ja“ gestellt.

### Die fünf Reiter

Unten steht die Leiste mit fünf Reitern; **Aufzeichnen** sitzt in der Mitte als gelbe Scheibe (sie wird **rot**, solange eine Aufzeichnung läuft oder pausiert ist).

| Reiter | Was dort ist |
| --- | --- |
| **Start** | die letzte Tour groß, ein Hinweis (wenn etwas zu sagen ist), die Knöpfe **Tour planen**, **Importieren** und **Touren holen**, „Dieses Jahr“ mit Zielen, letzte Touren, „An diesem Tag“ ([Kapitel 4](#k4)) |
| **Touren** | die Tourenliste mit Suche, Chips und Filter; oben rechts **Karte** und **＋** ([Kapitel 6](#k6), [11](#k11)) |
| **Aufzeichnen** | GPS-Aufzeichnung starten und steuern ([Kapitel 5](#k5)) |
| **Fotos** | alle Fotos und Videos, nach Tag, auch als Karte ([Kapitel 12](#k12)) |
| **Mehr** | alles aus der zweiten Reihe ([unten](#mehr)) |

Tippst du auf den schon offenen Reiter, rollt die Seite nach oben. Die **Zurück-Taste** von Android (oder die Wisch-Geste) führt von einer Unterseite eine Ebene zurück, von einem Reiter zur Startseite, und schließt zuerst offene Fenster, Vollbild und Diashow. In den **Einstellungen** führt sie genau eine Ebene hoch.

<a id="mehr"></a>

### Die Seite „Mehr“

Hier liegt alles, was nicht in die Leiste passt – in drei Gruppen:

![Mehr](handbuch/bilder/mehr.png)

| Gruppe | Einträge |
| --- | --- |
| **Unterwegs** | **Planen** (Touren zeichnen, geplante Touren ordnen), **Karte**, **Offline-Karten**, **Wanderführer** |
| **Rückblick** | **Reisen & Alben**, **Statistik** (mit dem Jahresrückblick) |
| **Daten** | **Touren importieren**, **Foto-Quellen**, **Aufräumen**, **Einstellungen** |

Unten steht, wie viele Touren und Fotos im Tagebuch sind – „alles nur auf diesem Handy“.

### Gemeinsame Bedienmuster

Die App benutzt überall dieselben Muster:

* **Fenster von unten („Blätter“):** Menüs und Eingaben öffnen sich als Blatt. Es schließt mit ✕, mit einem Tipp daneben, mit der Zurück-Taste. Blätter ohne Speichern-Schritt (zum Beispiel die Zusammenfassung nach einem Import oder nach dem Export eines PDF) haben unten **Schließen**; nur der Filter der Tourenliste heißt **Fertig**. Solange ein Blatt offen ist, bleibt die Seite dahinter unbedienbar.
* **Knöpfe in Fenstern:** links **Abbrechen**, rechts die Hauptaktion mit ihrem Namen („Speichern“, „Löschen“, „Exportieren“, „Holen“). Ist die Hauptaktion **rot**, gehen dabei Daten verloren. Gelb ist nur die eine Hauptaktion einer Karte; Auswahlchips sind dunkel, Nebenknöpfe neutral.
* **Löschen** fragt immer nach: Der Titel nennt die Sache („Tour „…“ löschen?“), der Text sagt, was verloren geht und ob es sich zurückholen lässt. **Entfernen** (zum Beispiel eine Tour aus einem Ordner) beendet nur eine Zuordnung und fragt nicht nach.
* **Rückmeldungen** kommen als kurze Meldung unten: „Name gespeichert“, „Tour gelöscht“, bei Fehlern „Sicherung speichern nicht möglich: …“.
* **Menüpunkte, die ein weiteres Fenster öffnen,** enden auf „ …“ („Umbenennen …“).
* **Hell und Dunkel** folgen automatisch der Einstellung deines Handys. Die App berücksichtigt die Schriftgröße von Android (bis 130 % ohne abgeschnittene Texte); Tippflächen sind mindestens 48 px groß.
* **Zahlen und Einheiten:** Strecke in km, Aufstieg in m, Dauer als „2:30 Std.“ oder „45 Min.“, Datum als TT.MM.JJJJ, Zahlen mit Tausenderpunkt und Dezimalkomma.

<a id="k4"></a>

## 4. Die Startseite

**Start** besteht aus Bausteinen von oben nach unten:

![Start](handbuch/bilder/start.png)

1. **Aufmacher:** die letzte Tour groß – mit einem Foto der Tour, sonst mit einem Kartenausschnitt, ohne Netz als Zeichnung aus Strecke und Höhenprofil. Ein Tipp öffnet die Tour.
2. **Ein Hinweis** (nur, wenn etwas zu sagen ist; ruhig, nie als Dialog). Seit 2.43.0 steht hier **höchstens ein Hinweiskasten** – der wichtigste zuerst; ist er erledigt oder weggetippt, erscheint der nächste an derselben Stelle. Die Rangfolge:
   1. **Aufzeichnung unterbrochen** mit **Fortsetzen**, **Als Tour speichern**, **Verwerfen** – oder **Aufzeichnung noch nicht gespeichert** mit **Aufzeichnung öffnen** ([Kapitel 5](#k5)).
   2. **Neue Version verfügbar** mit **Herunterladen** und **Später** ([Kapitel 2](#k2)).
   3. **Sicherung fällig** („Noch keine Sicherung gemacht“ bzw. „Letzte Sicherung vor 20 Tagen“) mit **Jetzt sichern** und **Später** (7 Tage Ruhe); die Schwelle (7, 14, 30 Tage oder aus) stellst du unter **Einstellungen → Sicherung** ein.
   4. **Mögliche doppelte Touren** nach einem Import mit **Prüfen** und **Später** ([Kapitel 8](#k8)).
   5. Der einmalige Hinweis nach einer **Neuberechnung** (nach einem Update) mit **Verstanden**.
   6. Die Frage **Nutzt du auch „Meine Touren“ (eigener Server)?** ([Kapitel 10](#k10)).
3. **Aktionen:** **Tour planen**, **Importieren** und **Touren holen** stehen als drei gleich große Knöpfe in einer Zeile (Symbol über dem Wort). **Touren holen** erscheint, sobald eine Quelle verbunden ist (Komoot, Strava, Zepp, Meine Touren …); es ist nicht gelb, und der Stand des letzten Abgleichs steht klein darunter. Ohne verbundene Quelle bleiben zwei Knöpfe, dann mit dem vollen Namen **Tour planen** und **Touren importieren**. Aufgezeichnet wird über den gelben Knopf **Aufzeichnen** in der unteren Leiste – der große gelbe Knopf **Aufzeichnung starten** steht nur noch im Willkommen, solange es keine Tour gibt. **Läuft eine Aufzeichnung**, steht hier das rote Schild **Aufzeichnung läuft – öffnen**.
4. **Dieses Jahr:** Strecke, Touren und Aufstieg des laufenden Jahres, die Monate als Säulen, darunter deine **Ziele** mit Balken. Die Chips darüber (Sportarten) filtern Zahlen und Ziele; ein Vergleich nennt, wie das Jahr gegen das Vorjahr zum gleichen Tag steht („50 % mehr Strecke als 2025 um diese Zeit“). **Im Dezember** steht darunter der Knopf **Jahresrückblick ansehen**.
5. **Wochen-Serie** und **Fitness-Einordnung** (beide standardmäßig aus, einschaltbar).
6. **Letzter Skitag** (seit 2.58.0, nur wenn es etwas zu zeigen gibt, siehe unten).
7. **Letzte Touren:** die nächsten vier nach der letzten; **Alle 12** führt zur Liste.
8. **An diesem Tag:** Touren vom gleichen Kalendertag früherer Jahre (nur wenn es welche gibt).
9. **Wanderführer:** eine ruhige Zeile „Wanderführer: 4 von 11 gewandert“, sobald es ein Buch gibt.
10. **Jahresrückblick:** ein ruhiger Eintrag „Dein Jahr 2026 im Rückblick“. **Im Januar** rückt er als schmale Zeile direkt unter „Dieses Jahr“ und führt zum Rückblick des **Vorjahres**; im Dezember ersetzt ihn der Knopf in „Dieses Jahr“ (siehe 4). Dieselben Jahreszahlen stehen so nie zweimal auf der Seite.

![Start, weiter unten](handbuch/bilder/start-unten.png)

![Start mit verbundener Quelle: drei gleich große Knöpfe](handbuch/bilder/start-holen.png)

**Letzter Skitag (seit 2.58.0):** Die Karte steht zwischen **Wochen-Serie** und **Letzte Touren**. Sie zeigt Titel und Datum der jüngsten Tour mit der Sportart **Ski alpin**, vier Kennzahlen (**Abfahrten**, **Abstieg**, **Höchste Geschwindigkeit**, **Dauer**) und darunter eine schmale Leiste der **Zeitverteilung** mit **Auf der Piste**, **Im Lift**, **Warten am Lift** und **Übrige Zeit** (jeweils mit der Zeit).

![Start: Karte „Letzter Skitag“ (erfundener Skitag)](handbuch/bilder/start-skitag.png)

* **Antippen:** Ein Tipp auf die Karte öffnet die Seite **Ski** dieser Tour ([Kapitel 11](#k11), Abschnitt „Ski“).
* **Wann sie erscheint:** nur wenn die jüngste Skitour höchstens **12 Monate** alt ist und die Aufzeichnung einen Skitag hergibt (Zeit, Höhe, mindestens eine Abfahrt). Sonst fehlt die Karte ganz, ohne Hinweis. Ist die jüngste Skitour zu alt oder ohne Skidaten, greift die Karte **nicht** auf eine ältere Skitour zurück.
* **Übrige Zeit:** Hier ist das der Rest des Tages: **Pausen**, **Aufstieg zu Fuß** und Übriges zusammen. Die Seite **Ski** nennt Pausen und Aufstieg zu Fuß einzeln.
* **Rechnung:** dieselbe wie auf der Seite **Ski**, ohne Netz, ohne 3D und ohne Pistennamen. Das Ergebnis wird auf dem Handy zwischengehalten (nicht in der Sicherung) und neu gerechnet, wenn sich die Tour ändert.
* **Ein- und ausschalten:** **Mehr → Einstellungen → Persönliches und Startseite → Startseite → Letzter Skitag** (Vorgabe: an).

**Startseite einrichten:** Unter **Mehr → Einstellungen → Persönliches und Startseite → Startseite** schaltest du jeden Baustein ein oder aus: Dieses Jahr und Ziele, Wochen-Serie, Fitness-Einordnung, Letzter Skitag, Letzte Touren, Jahresrückblick, Wanderführer, An diesem Tag. Die Reihenfolge ist fest. Schaltest du **Jahresrückblick** aus, entfallen auch der Knopf im Dezember und die Zeile im Januar; ist **Dieses Jahr und Ziele** aus, zeigt die Startseite im Dezember stattdessen den Block „Dein Jahr 2026“ mit Strecke, Touren und Aufstieg.

<a id="k5"></a>

## 5. Aufzeichnen

Die Aufzeichnung läuft in einem **Vordergrunddienst**: Sie schreibt auch bei ausgeschaltetem Bildschirm und mit der App im Hintergrund weiter (in der Benachrichtigungsleiste steht eine Meldung dazu). Dafür braucht die App die **Standort**-Berechtigung; ohne sie steht oben ein Hinweis „Für die Aufzeichnung braucht die App den Standort“ mit **Standort erlauben**, bei ausgeschaltetem GPS „GPS ist ausgeschaltet. Bitte im Android-Schnellmenü einschalten.“ Im Browser (ohne Android-Hülle) ist die Aufzeichnung nicht verfügbar.

### Vorbereiten und starten

![Aufzeichnen: Sportart, Name, Start](handbuch/bilder/aufzeichnen.png)

1. **Sportart:** Die **Favoriten-Sportarten** stehen als Knöpfe (Voreinstellung Wandern, Laufen, Radtour, Skitour, Mountainbike); **Mehr …** öffnet alle Sportarten nach Kategorien. Die zuletzt benutzte Sportart ist vorgewählt. Welche Favoriten-Sportarten es gibt, stellst du unter **Einstellungen → Sportarten → Favoriten-Sportarten** ein (höchstens 12).
2. **Name der Tour (optional):** Ohne Namen vergibt die App einen („Wandern am Morgen · 22.11.“); später lässt sich die Tour umbenennen.
3. **Aufzeichnung starten** antippen (das gelbe Schild).

![Alle Sportarten nach Kategorien](handbuch/bilder/aufzeichnen-sportarten.png)

Unter dem Startknopf stehen zwei **Zeilen mit Zustand** und der Abschnitt **Außerdem** (Planen, Letzte Aufzeichnungen, Akku-Einstellungen). Seit 2.43.0 passt die Seite damit fast ganz auf einen Bildschirm:

* **Route: keine gewählt** – oder, sobald eine Route gewählt ist, **Route: Hüttenrunde · 12,3 km**. Ein Tipp öffnet das Blatt **Route mit Ansagen** (nächster Abschnitt).
* **Karte vorladen** – oder **Karte geladen (12.09.2026)**, wenn für die gewählte Route (sonst für deinen Heimatort bzw. Standort) schon eine Offline-Karte vorliegt; das Datum ist das der neuesten passenden Karte. Ein Tipp öffnet das Blatt **Karte vorladen**: Es lädt die Wanderkarte für unterwegs ohne Netz – um die gewählte Route, sonst um deinen Ort. Ein Hinweis sagt, ob dort schon eine Offline-Karte vorliegt und wie viel Speicher alle Offline-Karten belegen. **Karte vorladen** öffnet die Seite Offline-Karten mit dem passenden Ausschnitt (Größe und Kachelzahl siehst du vor dem Laden, das Laden lässt sich abbrechen), **Offline-Karten verwalten** führt zum Löschen (siehe [Kapitel 11](#k11)).

![Aufzeichnen, weiter unten](handbuch/bilder/aufzeichnen-unten.png)

![Blatt „Karte vorladen“](handbuch/bilder/aufzeichnen-karte.png)

### Route mit Ansagen

Mit einer **Route** sagt die App Abbiegungen an und warnt, wenn du vom Weg abkommst – ohne dass du aufs Handy schauen musst. Eine Route wählst du auf drei Wegen:

* Zeile **Route: keine gewählt** → **Geplante Tour wählen …** (Auswahlfeld) – eine Tour, die du geplant oder importiert hast.
* Zeile **Route: keine gewählt** → **GPX-Datei vom Handy wählen** – die Datei wird direkt als Route benutzt, ohne sie zu importieren.
* Auf der Tourseite einer geplanten Tour: **Mit Ansagen starten**; bei jeder Tour **Ansehen → Als Route nachgehen (mit Ansagen)**; in der Planung **Speichern & starten**.

![Zeile „Route: …“ nach der Wahl](handbuch/bilder/aufzeichnen-route-zeile.png)

![Blatt „Route mit Ansagen“: Wege ansagen, Ansage testen](handbuch/bilder/aufzeichnen-route.png)

Nach der Auswahl schließt sich das Blatt, und die Zeile nennt Name und Länge der Route. Tippst du sie erneut an, siehst du im Blatt den Namen, den Schalter **Wege ansagen** (Vorgabe an), **Ansage testen** und **Entfernen** (die geplante Tour oder Datei selbst bleibt erhalten). Die gewählte Route **bleibt gemerkt**, auch nach einem Neustart der App, bis die damit gestartete Aufzeichnung gespeichert oder verworfen ist oder du sie entfernst. Wurde die Tour inzwischen gelöscht, steht auf der Seite ein Hinweis „Route nicht mehr vorhanden“.

**Was die App ansagt** (Sprachausgabe von Android; sie braucht eine installierte deutsche Sprachausgabe):

| Situation | Ansage (sinngemäß) |
| --- | --- |
| Du erreichst die Route | „Du bist auf der Route. Sie ist 12,3 Kilometer lang.“ |
| Du bist noch weit weg | „Die Route ist 400 Meter entfernt. Geh zur Route, dann beginnt die Führung.“ |
| Abbiegung voraus | „In 150 Metern rechts abbiegen.“ – kurz davor: „Jetzt rechts abbiegen.“ Folgt gleich eine zweite Abbiegung, wird sie mit „danach …“ genannt. Scharfe Kehren: „scharf rechts“, „Kehre nach links“; leichte Biegungen: „leicht links halten“ |
| Du kommst vom Weg ab (mehr als etwa 40 m, mindestens zwei Messungen hintereinander) | „Du bist vom Weg abgekommen. Bis zur Route sind es 80 Meter.“ – danach alle 90 Sekunden „Noch nicht auf der Route, … entfernt.“ |
| Zurück auf der Route | „Wieder auf dem Weg.“ |
| Noch ein Kilometer (ab 2,5 km Streckenlänge) | „Noch ein Kilometer bis zum Ziel.“ |
| Am Ziel | „Du hast das Ziel erreicht.“ |

Die Ansage kommt zu Fuß rund 50 m vor der Abbiegung, mit dem Rad entsprechend früher (nach Tempo, 45 bis 200 m). **Ansage testen** spricht einen Probesatz, damit du Lautstärke und Sprachausgabe vor dem Start prüfen kannst. Unterwegs lässt sich **Wege ansagen** ausschalten, ohne die Route zu verlieren.

### Während der Aufzeichnung

Der Seitentitel sagt, was gerade läuft: **Aufzeichnung läuft** oder **Pause**.

![Aufzeichnung läuft](handbuch/bilder/aufzeichnen-laeuft.png)

* Oben die **Karte** mit deiner Strecke (orange), deinem Standort (blauer Punkt), Fotos und Pins; bei gewählter Route zusätzlich die Route (blau mit weißem Rand) und die Zeile „Route: …“ mit **Ganze Route**, die alles wieder einpasst. Ohne Netz und ohne Offline-Karte für den Ort steht „Keine Karte offline – Aufzeichnung läuft trotzdem“.
* **Karte groß:** Der Knopf links oben auf der Karte stellt sie auf den ganzen Bildschirm (hochkant und quer). Unten bleibt eine Leiste mit Dauer, Strecke, **Pause**/**Weiter** und **Beenden** (jeweils mit Rückfrage); die Aufzeichnung läuft unverändert. **Karte verkleinern** oder **Zurück** bringt die normale Ansicht wieder.
* In sehr großen Ziffern die **Dauer**, darunter **Strecke**, **Höhe**, **Aufstieg** und **Abstieg**; eine kleine Zeile nennt Tempo und GPS-Qualität („GPS-Signal gut, auf 6 m genau“ bzw. „GPS-Signal wird gesucht …“).
* **Pause:** Taste **gedrückt halten** (etwa 0,6 Sekunden, oben füllt sich ein Balken, am Ende ruckelt das Handy kurz). Kurzes Antippen tut bewusst nichts – so löst sich nichts in der Hosentasche aus. Während der Pause heißt die Taste **Weiter**; dann genügt ein Tipp. Mit Tastatur oder Bildschirmleser öffnet Enter bzw. Doppeltippen eine Rückfrage „Aufzeichnung pausieren?“.
* **Foto** und **Video** öffnen die Kamera; die Aufnahmen werden der Tour zugeordnet. Die längste Video-Aufnahme stellst du unter **Einstellungen → Aufzeichnung, Fotos und Videos → Videos** ein.
* **Pin setzen** merkt den Ort mit einem Kommentar; **Foto mit Text** nimmt dazu ein Foto auf, der Kommentar wird der **Kommentar** des Fotos (siehe [Kapitel 12](#k12)). Pins erscheinen später auf der Tourseite unter „Pins“.
* **Panorama** öffnet die Kamera-App (den Modus „Panorama“ wählst du dort selbst); beim Zurückkommen fragt die App „Panorama übernehmen?“ mit Fotoauswahl. Breite Bilder kannst du später im Vollbild seitlich schieben.

![Weiter unten: Pin, Foto mit Text, Panorama, Beenden](handbuch/bilder/aufzeichnen-laeuft-unten.png)

![Pause](handbuch/bilder/aufzeichnen-pause.png)

### Beenden und speichern

Unten steht die Leiste **Zum Beenden schieben**: Den roten Griff mit dem Finger nach rechts ziehen. Ab etwa 80 % des Wegs löst Loslassen das Beenden aus (das Handy ruckelt kurz); wer vorher loslässt, sieht den Griff zurückfedern, und nichts passiert. Mit Tastatur oder Bildschirmleser öffnet Enter bzw. Doppeltippen die Rückfrage „Aufzeichnung beenden?“.

Danach speichert die App die Aufzeichnung als Tour („Tour gespeichert“), ordnet passende Fotos zu und öffnet die Tourseite. Ist dieselbe Spur schon gespeichert, meldet sie „Diese Tour war schon gespeichert“. Wurde die Aufzeichnung aus einer Planung gestartet, ist die Tour mit ihr verknüpft und zeigt **Planung und Ergebnis** ([Kapitel 7](#k7)).

### Wenn etwas dazwischenkommt

* **Gesichert wird laufend:** Jeder Punkt wird sofort in eine Datei auf dem Handy geschrieben. Wird die App von Android beendet, der Akku leer oder das Handy neu gestartet, gehen höchstens die letzten Punkte verloren.
* **Aufzeichnung unterbrochen:** Beim nächsten Öffnen steht auf **Start** und unter **Aufzeichnen** „Aufzeichnung vom … wurde unterbrochen“ (mit Punktzahl und Strecke) und drei Knöpfe: **Fortsetzen** (bis 12 Stunden nach dem letzten Punkt; die Lücke wird als neuer Abschnitt markiert und zählt nicht zur Strecke), **Als Tour speichern** und **Verwerfen** (mit Rückfrage; eine Sicherungskopie bleibt).

![Aufzeichnung unterbrochen](handbuch/bilder/aufzeichnen-unterbrochen.png)

* **Letzte Aufzeichnungen** (Aufzeichnen → Außerdem; bis 2.61 „Gesicherte Aufzeichnungen“): die Rettungskopien der letzten zehn beendeten Aufzeichnungen; antippen und **Wiederherstellen** holt eine als neue Tour zurück. Das Wort „Sicherung“ meint in der App nur die Kopie aller Daten ([Kapitel 16](#k16)).
* **Akku-Einstellungen** (Aufzeichnen → Außerdem oder Einstellungen): Manche Handys beenden Apps im Hintergrund, um Akku zu sparen – dann bricht eine lange Aufzeichnung ab. Öffne die Akku-Einstellungen, suche „Tourentagebuch“ und wähle „Nicht eingeschränkt“ (je nach Handy auch „Nicht optimieren“; bei Xiaomi/HyperOS „Autostart“ und „Keine Einschränkungen“). Die App kann das nicht selbst einstellen; sie zeigt nur den Stand.
* **Noch nicht gespeicherte Aufzeichnung:** Eine beendete, aber nicht gespeicherte Aufzeichnung wird beim Öffnen angeboten (**Als Tour speichern** / **Verwerfen**). Läuft eine Aufzeichnung, springt die App beim Öffnen zu **Aufzeichnen**.

<a id="k6"></a>

## 6. Touren und die Tourseite

### Die Tourenliste

**Touren** zeigt alle Touren des Tagebuchs, nach Monaten gegliedert, die neueste zuerst. Jede Zeile hat links ein Bild (Foto der Tour, sonst eine Zeichnung der Strecke in der Farbe der Sportart), den Namen, Datum, Sportart und Sterne, darunter Strecke, Aufstieg, Dauer, Puls und – wenn es welche gibt – die Zahl der Fotos. Über dem Monat steht, wie viele Touren und wie viele Kilometer er hat.

![Tourenliste](handbuch/bilder/touren.png)

* **Suche:** „Touren suchen …“ sucht im Namen (und in Schlagwörtern).
* **Chips:** **Lieblingstouren**, **Geplant ›** (kein Filter: der Chip öffnet die Seite **Planen** – geplante Touren stehen nur dort, [Kapitel 7](#k7)), **Mehrfach gelaufen** (erscheint, sobald du eine Strecke mehr als einmal gemacht hast; [Strecken und Wiederholungen](#strecken)) und die **Sportarten** (nach Kategorien: Zu Fuß, Rad, Winter …). „Alle Sportarten“ hebt den Filter auf. Darunter steht die Summe: „12 Touren · 245 km · ↑ 6.248 m“.
* **Filter:** Hinter dem Knopf **Filter** liegen die selten gebrauchten Auswahlen **Jahr** („Gesamte Zeit“), **Bewertung** („ab 3 Sternen“ …) und – sobald Touren in mindestens zwei Gebieten liegen – **Region**. Dazu die **Sortierung**: **Neueste zuerst** oder **Häufigkeit** (meistgemachte Strecken zuerst, mit den Überschriften „5-mal gemacht“ und „Nur einmal gemacht“) und der Schalter **Wiederholungen bündeln**. **Zurücksetzen** stellt Suche und Filter zurück, **Fertig** schließt das Blatt.
* **Wiederholungen bündeln:** Hast du dieselbe Strecke mehrmals gemacht (auch in Gegenrichtung), steht sie in der Liste nur einmal: mit dem Namen und den Zahlen der neuesten Tour, „4-mal gemacht · zuletzt Sa., 03.10.2026 · Wandern“ und dem Kennzeichen „4×“. Ein Tipp klappt die einzelnen Touren auf (Datum, Strecke, Aufstieg, Dauer; weicht der Name ab, steht er darunter); ein Tipp auf eine Tour öffnet sie wie sonst. Gezählt werden nur Touren, die bei der aktuellen Suche und den Filtern in der Liste stehen; ist es nur eine, steht sie wie gewohnt als eigene Zeile. Ausschalten: **Filter → Wiederholungen bündeln** (die Auswahl bleibt gespeichert). Löschen und andere Aktionen gelten immer nur für eine einzelne Tour, nie für das ganze Bündel.
* **Weitere nicht in der Liste:** Sind durch Suche oder Filter nicht alle Touren der Strecke zu sehen, sagt es das Kennzeichen: „2× (1 weitere nicht in der Liste)“, auf dem Handy kurz „+1 ausgeblendet“. Der Tooltip des Kennzeichens (am Rechner beim Darüberfahren mit der Maus) und die Sprachausgabe nennen die Daten der ausgeblendeten Touren, höchstens fünf, dann „und 2 weitere“; ein abweichender Tourname steht in Klammern dahinter. Sind alle Touren der Strecke sichtbar, steht nichts dazu. Das gilt für gebündelte Zeilen und – bei ausgeschaltetem Bündeln oder nur einer sichtbaren Tour – für einzelne Zeilen.
* **Karte:** oben rechts öffnet die Karte mit allen Touren ([Kapitel 11](#k11)).
* **＋:** öffnet das Blatt **Neue Tour** mit den Wegen **Tour planen**, **Touren importieren** und **Aufzeichnung starten**.

![Filter und Neue Tour](handbuch/bilder/touren-filter.png)

![Neue Tour](handbuch/bilder/touren-neu.png)

![Gebündelte Wiederholungen](handbuch/bilder/touren-buendel.png)

![Bündel mit „+1 ausgeblendet“ nach einem Filter](handbuch/bilder/touren-weitere.png)

Mit **Lieblingstour** (Stern oben auf der Tourseite) markierst du Touren, die du schnell wiederfinden willst; der Chip **Lieblingstouren** zeigt nur diese.

### Die Tourseite

Ein Tipp auf eine Tour öffnet die **Tourseite**. Oben liegt die **Karte** mit der Strecke (Start „S“ grün, Ziel „Z“ rot, Fotos als runde Bilder); darauf **＋ −** zum Zoomen. Über der Karte schweben **Zurück** und der **Stern** (Lieblingstour). Alle Aktionen liegen seit 2.43.0 hinter den drei Knöpfen **Ansehen**, **Bearbeiten** und **Teilen & Export** unter dem Namen der Tour ([Die drei Wege](#wege)); das frühere Menü „⋮“ gibt es nicht mehr.

![Tourseite oben](handbuch/bilder/tour.png)

Von oben nach unten:

1. **Name, Datum, Uhrzeit, Sportart und Herkunft** („Aufzeichnung“, „Datei“, „Komoot“ …). Ein Tipp auf den Namen benennt die Tour um.
2. **Sterne:** gleich unter der Datumszeile fünf Sterne in einer Zeile. Du bewertest die Tour selbst mit 1 bis 5 Sternen; ein erneuter Tipp auf denselben Stern nimmt die Bewertung zurück. Stammt die Bewertung aus Meine Touren, steht „aus Meine Touren“ dahinter.
3. **Ansehen, Bearbeiten, Teilen & Export:** die drei Wege zu allen Aktionen ([unten](#wege)). Darunter die **Schlagwörter** der Tour als Chips (siehe [Kapitel 13](#k13)) und Hinweise zur Tour.
4. **Kennzahlen:** **Strecke**, **Aufstieg**, **Dauer**; darunter **Abstieg**, **Bewegungszeit** (Dauer ohne Pausen), **Ø Tempo**, **Höchster Punkt**, **Tiefster Punkt**, **Ø Puls** und **Höchster Puls** – was nicht vorhanden ist, bleibt weg. **Ø Tempo** ist überall in der App die Strecke geteilt durch die Bewegungszeit.
   * **Einstiegszeile (seit 2.60.0):** Gleich unter den Kennzahlen steht, wo es eine Sonderansicht gibt, eine schmale Zeile wie „Notiz hinzufügen“: **Flug ansehen** (Gleitschirm), **Ski: Abfahrten ansehen** (Ski alpin) oder **Tagesübersicht ansehen** (Wandern, Rad und andere Touren mit Zeit und Höhe). Dieselbe Ansicht steht auch im Blatt **Ansehen** als erster Punkt ([Kapitel 11](#k11)).
5. **Notiz:** eine schmale Zeile gleich unter den Kennzahlen – **Notiz hinzufügen** oder, wenn es schon eine gibt, ihr Anfang. Ein Tipp klappt das Feld auf („Was war besonders an dieser Tour?“); ein zweiter Tipp auf die Zeile, **Speichern** oder das Verlassen der Seite speichert und klappt wieder zu. Die Notiz steht auch im PDF der Tour, auf Wunsch im Komoot-Paket, und die Suche in der Tourenliste findet sie.
6. **Höhenprofil:** Wenn du das Profil mit dem Finger berührst, wandert ein Punkt auf der Karte mit. Bei Touren mit Puls liegt die Pulskurve in Rot darüber.
7. **Puls:** Durchschnitt, Höchst- und Mindestwert und die Zeit je **Pulszone** (Zone 1 ruhig bis Zone 5). Der Schalter **Strecke nach Puls einfärben** färbt die Strecke auf der Karte nach der Zone. Die Zonen richten sich nach deinem **Maximalpuls** ([Kapitel 17](#k17)).
8. **Fotos:** die Fotos der Tour als Streifen; **Diashow** und **＋ Fotos** ([Kapitel 12](#k12)).
9. **Pins:** die beim Aufzeichnen gesetzten Orte mit Uhrzeit und Kommentar.
10. Je nach Tour weitere Abschnitte:
   * **Wie ist es gelaufen?** – bei gemachten Touren, sobald du mindestens 5 Touren derselben Art aus den 12 Monaten davor hast: Dauer, Strecke, Aufstieg und Tempo gegen den Mittelwert („kürzer als üblich“, „ähnlich wie üblich“, „schneller als üblich“). Unter 80 % gilt als weniger, über 125 % als mehr.
   * **Planung und Ergebnis** – wenn die Tour aus einer Planung entstand oder du sie über **Ansehen → Mit Planung vergleichen …** verknüpft hast: geplante gegen gelaufene Strecke, Aufstieg und Dauer, mit den Knöpfen **Zur Planung „…“** und **Verknüpfung lösen**.
   * **Diese Strecke hast du 3-mal gemacht** – bei gemachten Touren, deren Strecke du schon öfter gemacht hast ([Strecken und Wiederholungen](#strecken)).
   * **Aus dem Buch** – eine ruhige Zeile „Aus dem Buch: Tour 1 · … (Wanderführer …)“, wenn die Tour einer Buchtour folgt ([Kapitel 9](#k9)).

![Kennzahlen, Höhenprofil, Puls](handbuch/bilder/tour-mitte.png)

![Pulszonen, Fotos](handbuch/bilder/tour-unten.png)

<a id="strecken"></a>

### Strecken und Wiederholungen: Wie oft habe ich das gemacht?

Das Tagebuch erkennt, wenn zwei gemachte Touren **dieselbe Strecke** sind, und zählt sie. Die Hinweise sind ruhig: kein Fenster, nichts wird blockiert, und ohne Treffer ist nichts zu sehen. Es gibt dafür keinen Schalter in den Einstellungen. Gerechnet wird einmal für alle Touren im Hintergrund (die Seiten stehen sofort, Kennzeichen und Hinweise kommen kurz danach) und auf dem Handy gemerkt.

* **Tourseite:** „Diese Strecke hast du 3-mal gemacht“. Ein Tipp öffnet das Blatt **Diese Strecke: 3-mal gemacht** mit allen Touren der Strecke, neueste zuerst (Datum, Name, Dauer, Strecke). Die gezeigte Tour steht als **Diese Tour** darin, jede andere Zeile öffnet ihre Tour. Darunter der kleine Vergleich **Kürzeste Dauer** und **Längste Dauer**; er erscheint, wenn mindestens zwei Touren **derselben Sportart** eine Dauer haben.
* **Tourenliste:** das Kennzeichen **3×** an der Zeile (ab zwei), der Chip **Mehrfach gelaufen**, die Sortierung **Häufigkeit** und das **Bündeln** der Wiederholungen ([Die Tourenliste](#k6)).
* **Statistik:** **Bestwerte → Lieblingsstrecken** zeigt die zehn meistgemachten Strecken ([Kapitel 14](#k14)).
* **Warum zählt eine Tour nicht?** (seit 2.44.1) Wurde die Strecke nur einmal gefunden, gibt es aber ähnliche Touren, steht unter dem Hinweis eine ruhige Zeile: „Diese Strecke wurde nur einmal gefunden. Ähnliche Touren: … – zählt nicht: …“ mit dem Grund je Tour (ohne Zeiten – nur, wenn auch kein Datum da ist –, ausgeblendet, Strecke weicht ab, Start oder Ziel der kürzeren Tour zu weit weg, nur n % deckungsgleich, dieselbe Aufzeichnung bzw. am selben Tag). Mit verbundenem Meine Touren nennt sie auch Läufe, die es dort gibt und im Tagebuch fehlen.

![Hinweis auf der Tourseite](handbuch/bilder/tour-strecke.png)

![Blatt „Diese Strecke“](handbuch/bilder/tour-strecke-blatt.png)

**Wann ist es dieselbe Strecke?** Beide Touren müssen sich in beide Richtungen mindestens zu **90 %** decken (die Punkte liegen höchstens **40 m** von der anderen Tour), Start und Ziel der **kürzeren** Tour müssen höchstens **150 m** von der längeren Tour liegen (seit 2.44.2; vorher musste jede Tour am Start und Ziel der anderen liegen, eine Anfahrt oder Abkürzung von 200 bis 400 m am Anfang oder Ende machte aus derselben Strecke zwei), und die Touren müssen ähnlich lang sein (höchstens das 1,25-Fache plus 300 m). Die **Gegenrichtung zählt**, ein **Teilstück nicht**. Eine Aufzeichnung, die du zweimal importiert hast (die Zeiten überlappen oder beginnen höchstens fünf Minuten nacheinander), zählt **einmal**; zwei getrennte Touren am selben Tag zählen zweimal. Gezählt werden gemachte Touren (nicht geplant, nicht ausgeblendet, mindestens 500 m) aller Sportarten, **mit Zeiten oder – seit 2.44.2 – ohne Zeitstempel, wenn sie ein Datum haben** (z. B. aus Meine Touren geholt: Datum und Dauer kommen vom Server). Eine Tour ohne Zeitstempel hat keine echte Dauer; mehrere solcher Touren derselben Strecke **am selben Kalendertag** (auch mit einer Tour mit Zeiten) zählen als **ein** Lauf, damit ein doppelter Import nicht doppelt zählt. Eine GPX-Datei ohne Zeitstempel bekommt beim Import nur den Zeitpunkt des Imports als Start; das ist kein Datum der Tour, sie zählt nicht (die Zeile unter dem Hinweis nennt dann „ohne Zeiten“).

> **Grenzen:** Die App vergleicht Linien, nicht Wege. Zwei verschiedene Pfade, die auf 90 % der Länge dicht nebeneinander liegen, gelten als dieselbe Strecke; sehr ungenaue GPS-Spuren (über 40 m Streuung) werden nicht erkannt. Das Bündel zählt die **sichtbaren Touren**: Dieselbe Aufzeichnung zweimal importiert zählt dort zweimal; solche Fälle zeigt **Doppelte Touren prüfen** ([Kapitel 8](#k8)).

**Schon gelaufen?** Für eine Strecke, die du noch nicht gemacht hast (geplante Tour, Datei als „Geplant“ geöffnet), sagt die App, ob du ihr schon einmal gefolgt bist: [Die Seite einer geplanten Tour](#k7).

<a id="wege"></a>

### Die drei Wege: Ansehen, Bearbeiten, Teilen & Export

Unter dem Namen der Tour stehen drei Knöpfe. Jeder öffnet ein kurzes Blatt; Punkte, die ein weiteres Fenster öffnen, enden auf „ …“. (Bis 2.42.0 lagen alle diese Einträge in einem langen Menü hinter „⋮“ über der Karte.)

![Ansehen](handbuch/bilder/tour-ansehen.png)

![Bearbeiten](handbuch/bilder/tour-menue.png)

| Weg | Eintrag | Wirkung |
| --- | --- | --- |
| **Ansehen** | **Flug**, **Ski** oder **Tagesübersicht** (nur wenn es sie für die Tour gibt; derselbe Eintrag wie die Zeile „… ansehen“ auf der Tourseite) | die Sonderansicht ([Kapitel 11](#k11)); steht als erster Punkt |
| | **3D-Strecke über die Tour** | ([Kapitel 11](#k11)) |
| | **Erzählung** | die Tour als Zeitleiste ([Kapitel 12](#k12)) |
| | **Als Route nachgehen (mit Ansagen)** | startet die Aufzeichnung mit dieser Tour als Route ([Kapitel 5](#k5)) |
| | **Mit Planung vergleichen …** | verknüpft die Tour mit einer geplanten Tour derselben Sportart (nur bei gemachten Touren ohne Planung) |
| **Bearbeiten** | **Umbenennen …** | neuer Name (nicht leer, höchstens 120 Zeichen) |
| | **Namensvorschläge …** | bis zu sechs Vorschläge aus Start, Ziel, weitestem Punkt und einem Gipfel in der Nähe des höchsten Punkts (braucht Internet); bei einer Buchtour steht der Buchtitel ganz oben |
| | **Sportart ändern …** | ändert die Sportart der Tour |
| | **Schlagwörter & Alben …** | Schlagwörter setzen; daraus entstehen **Alben** ([Kapitel 13](#k13)) |
| | **Orte der Fotos aus der Tour ergänzen …** | gibt Fotos ohne Ort einen Ort aus der Aufnahmezeit ([Kapitel 12](#k12)) |
| | **Doppelte Fotos prüfen** | sucht gleiche Fotos dieser Tour (erscheint, wenn die Tour mindestens zwei Fotos hat) |
| | **Fotos aus der Galerie suchen** | findet Fotos der Galerie, die zur Zeit der Tour passen |
| | **Höhe korrigieren …** | öffnet das Blatt **Höhe korrigieren** und fragt, woher die Höhen kommen sollen: **Aus dem Geländemodell** (ersetzt die GPS-Höhen durch Geländehöhen, Internet nötig) oder **Aus der Uhr (Zepp)** (Höhe der Uhr mit Luftdrucksensor; steht nur zur Wahl, wenn Zepp eingerichtet ist und die Tour Zeiten hat). Nach einer Korrektur steht dort auch **Originalhöhen wiederherstellen**. Bei der Sportart **Gleitschirm** fehlt **Aus dem Geländemodell**; ein Hinweis sagt: „Bei Gleitschirmflügen gilt die gemessene Flughöhe, keine Geländehöhe.“ |
| | **GPS-Track korrigieren** | zeigt Ausreißer und für die Sportart zu schnelle Abschnitte (zum Beispiel Auto oder Seilbahn); du kannst sie entfernen oder ausschließen; **Original wiederherstellen** macht alles rückgängig |
| | **Kennzahlen neu berechnen** | rechnet Aufstieg und Abstieg neu (nach einer Änderung an der Spur) |
| | **Tour löschen …** | ganz unten, abgesetzt und rot, mit Rückfrage |
| **Teilen & Export** | **Als Bild teilen …** | Bildkarte im Hoch- oder Quadratformat ([Kapitel 15](#k15)) |
| | **Diashow teilen** | baut aus den Fotos der Tour eine Diashow als HTML-Datei und gibt sie über das Teilen-Menü weiter (erscheint, wenn die Tour Fotos hat; [Kapitel 15](#k15)) |
| | **Zusammenfassung teilen** | Name, Datum, Strecke, Aufstieg und Dauer als Text |
| | **Als PDF exportieren** | A4-Seite mit Karte, Profil, Notiz und Fotos; mit zugehöriger Buchtour-Beschreibung folgen die Seiten „Beschreibung aus dem Wanderführer“ (ab 2.50.0) |
| | **Als GPX exportieren** | GPX-Datei der Strecke |
| | **Komoot-Paket …** | ZIP zum Selbst-Hochladen bei Komoot |

Bei einer Tour aus einem Wanderführer kommt unter **Bearbeiten** **Name aus Wanderführer übernehmen …** hinzu, nach dem Angleichen auch **Alten Namen wiederherstellen** ([Kapitel 9](#k9)). Mit eingeschalteter Zusammenarbeit gibt es unter **Teilen & Export** zusätzlich **An Meine Touren senden …**, fürs gezielte Senden einzelner Fotos **Fotos an Meine Touren senden …** (seit 2.64.0) und, bei verbundenen Touren, **Mit Meine Touren abgleichen …** ([Kapitel 10](#k10)).

![Teilen & Export](handbuch/bilder/tour-menue2.png)

![Blatt „Höhe korrigieren“](handbuch/bilder/tour-hoehe.png)

**Tour löschen** fragt nach („Tour „…“ löschen?“). Zurückholen lässt sich eine gelöschte Tour nur aus einer **Sicherung**. Bei Touren aus Komoot, Strava, Zepp oder Meine Touren merkt sich die App die Löschung: Beim nächsten **Touren holen** kommt die Tour nicht wieder.

<a id="k7"></a>

## 7. Planen: Tour planen und geplante Touren

Seit 2.44.0 gibt es **eine** Seite **Planen** (**Mehr → Planen**, auch **Aufzeichnen → Außerdem → Planen** und der Chip **Geplant ›** oben in der Tourenliste). Oben steht der gelbe Knopf **Neue Tour planen**, darunter die Liste der geplanten Touren ([unten](#planen-liste)). Geplante Touren stehen nur dort, nicht mehr zusätzlich als Filter in der Tourenliste. **Tour planen** auf Start und im Blatt **Neue Tour** (＋) öffnet wie bisher gleich den Editor.

### Tour planen

**Planen → Neue Tour planen** (oder **Tour planen** auf Start). Der Zurück-Pfeil führt zur Seite **Planen**. Die Planung zeichnet eine Route auf der Karte, rechnet sie nach und speichert sie als **geplante Tour**.

![Tour planen](handbuch/bilder/plan.png)

1. Tippe auf die Karte: Der erste Punkt wird der **Start** („S“), jeder weitere ein Wegpunkt; der letzte Punkt ist das **Ziel** („Z“). Punkte lassen sich verschieben; langes Drücken löscht einen Punkt. Die Taste **Rückgängig** (Pfeil oben rechts) nimmt den letzten Schritt zurück; die Zielscheibe springt zu deinem Standort.
2. Wähle die **Sportart** (Wandern, Laufen, Radtour, Skitour, Mountainbike oder **Mehr …**).
3. Mit **Wegen folgen** (Vorgabe an) legt die App die Route zwischen den Punkten auf vorhandene Wege (Routing-Server BRouter, Einstellung unter **Karte und Planung → Routing**, Internet nötig). Ohne den Schalter verbindet sie die Punkte mit geraden Linien.
4. Unter der Karte stehen **Strecke**, **Aufstieg**, **Abstieg** und die **Geschätzte Gehzeit** (bei Rad: **Geschätzte Fahrzeit**) mit dem **Höhenprofil**.
5. **Rundtour** schließt die Route zum Start, **Umkehren** dreht die Richtung um, **Leeren** löscht alle Punkte, **Als GPX exportieren** schreibt die Route als Datei.
6. **Tour speichern** legt die geplante Tour an. **Speichern & starten** speichert und beginnt sofort die Aufzeichnung mit Ansagen ([Kapitel 5](#k5)).

![Planung, weiter unten](handbuch/bilder/plan-unten.png)

Bei einer bereits gespeicherten Planung heißt der Knopf **Änderungen speichern**; darunter steht der rote Knopf **Tour löschen …**. Verlässt du die Planung mit nicht gespeicherten Änderungen, fragt die App „Planung verwerfen?“.

### Die Seite einer geplanten Tour

Die Tourseite einer geplanten Tour zeigt unter dem Namen dieselben drei Knöpfe **Ansehen**, **Bearbeiten** und **Teilen & Export** (ohne Sterne; „Mit Planung vergleichen …“ und „Orte der Fotos …“ entfallen, Höhen aus der Uhr gibt es nur für gemachte Touren) und den Kasten **Geplante Tour** mit **Im Planer öffnen** und **Mit Ansagen starten**. Darunter stehen die Kennzahlen (ohne Dauer), die Zeile **Notiz hinzufügen**, das **Höhenprofil** und die beiden Hilfen aus „Meine Touren“, die in der App ohne Netz auskommen:

![Geplante Tour](handbuch/bilder/tour-geplant.png)

* **Schon gelaufen:** Ist eine deiner gemachten Touren dieser Strecke schon gefolgt, steht unter „Geplante Tour“ eine ruhige Zeile: „Schon gelaufen: Mo., 12.05.2025 – Hüttenrunde Probealm (ganz)“. Der Text führt zur neuesten Tour; gibt es mehrere, öffnet **+ 2 weitere** eine Liste (Name, Datum, Sportart, „ganz“ oder „überwiegend“) mit Sprung zur jeweiligen Tour. Läuft die Strecke nirgends nach, erscheint nichts. „ganz“ heißt: mindestens 95 % der Strecke gedeckt und die Tour höchstens 1,25-mal so lang; sonst „überwiegend“. Als Treffer zählt, wenn mindestens 85 % der Strecke höchstens 40 m neben einer deiner Touren liegen und Start und Ziel höchstens 150 m davon entfernt sind – ein bloßes Stück der Strecke ist kein Treffer, die Richtung spielt keine Rolle, jede Sportart zählt.

![Schon gelaufen](handbuch/bilder/tour-geplant-gelaufen.png)

* **Passt die Tour zu mir?** – **Form**: Strecke, Aufstieg und Dauer gegen deine eigenen Touren derselben Art der letzten 12 Monate (sobald mindestens 5 vorhanden sind, sonst steht dort, wie viele fehlen). **Tageslicht**: Du gibst **Datum**, **Start** und **Puffer in %** an; die App sagt, ob du vor Sonnenuntergang zurück bist („Rückkehr vor Sonnenuntergang mit 4:34 Std. Reserve“), und nennt Sonnenaufgang und Sonnenuntergang für den Startpunkt in der Zeitzone des Handys. Das ist eine Orientierung, keine Sicherheitsgarantie.
* **Notizen & Quellen** – eine Notiz zur Planung („Zustieg, Einkehr, Alternativen …“), die **Herkunft** (zum Beispiel Wanderführer) und bis zu 20 **Links** (Wetter, Lawinenbericht, Hütte …). Links werden nie automatisch geladen, sondern öffnen erst auf deinen Tipp, im Browser des Handys; erlaubt sind nur Adressen mit `http://` oder `https://`.

![Passt die Tour zu mir?](handbuch/bilder/tour-geplant-unten.png)

<a id="planen-liste"></a>

### Die Liste der geplanten Touren (Ordner, Umbenennen, doppelte)

Die Seite **Planen** sammelt unter dem Knopf **Neue Tour planen** alle geplanten Touren, auch die aus Komoot, aus Dateien oder aus einem Wanderführer.

![Geplante Touren](handbuch/bilder/geplant.png)

* **Ordner:** **Neuer Ordner …** legt einen Ordner an (Name nicht leer, höchstens 60 Zeichen, ohne Rücksicht auf Groß- und Kleinschreibung nur einmal; „Ohne Ordner“ ist reserviert). Jeder Ordner lässt sich ein- und ausklappen (die Zahl der Touren steht daneben), umbenennen (Stift) und löschen (Papierkorb). Beim Löschen eines Ordners werden die Touren darin **nie** gelöscht; sie kommen zurück nach „Ohne Ordner“. Die Ordner sind alphabetisch sortiert.
* **Einzelne Tour:** Das Menü **⋯ Weitere Aktionen** je Zeile bietet **Umbenennen …**, **In Ordner verschieben …** und **Aus Ordner entfernen**; der Papierkorb löscht die geplante Tour (mit Rückfrage).
* **Mehrere Touren:** Hake Touren an (oder **Alle** / **Keine**). Dann erscheinen **In Ordner verschieben …**, **Aus Ordner entfernen** und **n Touren löschen …** (rot).
* **Schon gelaufen:** Zeilen, deren Strecke du schon gemacht hast, tragen „schon gelaufen: Mo., 12.05.2025“ (bei mehreren „(+ 1)“). Der Schalter **Noch nie gelaufen** zeigt nur die übrigen; er erscheint erst, wenn mindestens eine Strecke schon gelaufen ist („Alle geplanten Touren bist du schon gelaufen.“, wenn nichts übrig bleibt). Die Liste steht sofort; Kennzeichen und Schalter kommen, sobald die App fertig gerechnet hat.
* **Doppelte:** Gibt es mögliche doppelte Touren, steht oben ein Satz dazu; der Weg zum Zusammenführen steht unter **Mehr → Aufräumen → Doppelte Touren prüfen** ([Kapitel 8](#k8)).

![Ordner](handbuch/bilder/geplant-ordner.png)

![Schon gelaufen und Filter „Noch nie gelaufen“](handbuch/bilder/geplant-gelaufen.png)

![Mehrere Touren ausgewählt](handbuch/bilder/geplant-auswahl.png)

![Weitere Aktionen einer geplanten Tour](handbuch/bilder/geplant-menue.png)

![In Ordner verschieben](handbuch/bilder/geplant-verschieben.png)

Die Ordner liegen in deiner Sicherung; die Ordner einer Sicherung und die vorhandenen werden beim Wiederherstellen vereinigt. Ob ein Ordner eingeklappt ist, merkt sich die App nur auf diesem Handy.

**Ordner ein- und ausklappen** (seit 2.45.0): Der Kopf eines Ordners (auch von „Ohne Ordner“) ist ein Knopf mit Pfeil und Zähler, zum Beispiel „Heimat 7“. Tippen, Enter oder Leertaste klappt ihn auf oder zu; der Pfeil zeigt den echten Zustand (› zu, ⌄ auf). Stift (Umbenennen) und Papierkorb (Löschen) am Kopf klappen nicht. Neue Ordner sind aufgeklappt; die App merkt sich den Zustand je Ordner, auch nach Verschieben, Neustart der App und beim Neuzeichnen. Ist der Filter **Noch nie gelaufen** an, steht am Kopf die Trefferzahl („1 von 2“), damit nichts in einem zugeklappten Ordner unsichtbar bleibt.

<a id="k8"></a>

## 8. Touren importieren

**Mehr → Touren importieren** (oder **Touren importieren** auf Start). Importierte Touren werden auf dem Handy gespeichert. **Doppelte Touren werden erkannt und übersprungen – du kannst jeden Import beliebig oft wiederholen.**

![Touren importieren](handbuch/bilder/import.png)

![Weitere Wege](handbuch/bilder/import-unten.png)

Unter den Quellen steht eine Zeile **Aufräumen ›**; sie führt zur eigenen Seite **Mehr → Aufräumen** (siehe unten). Dort – und nur dort – stehen seit 2.44.0 auch **Doppelte Touren prüfen**, **Doppelte Fotos prüfen**, **Beim Import übersprungen** und **Vorhandene Videos umwandeln**.

Bei eingeschalteter Zusammenarbeit mit Meine Touren steht oben der große Knopf **Touren holen** (holt aus allen verbundenen Quellen nacheinander) und der Schalter **Beim Öffnen automatisch Touren holen** ([Kapitel 10](#k10)).

### Dateien (GPX, FIT, TCX, ZIP)

Der Eintrag **Dateien (GPX, FIT, TCX, ZIP)** öffnet die Dateiauswahl des Handys. Du kannst mehrere Dateien auf einmal wählen. Gelesen werden **GPX**, **FIT**, **TCX**, **KML** und **ZIP**; aus einer ZIP-Datei – auch einem ganzen Datenexport von Strava, Garmin, Suunto, Polar oder Wahoo – werden alle Touren übernommen. Dateien ohne Zeitstempel (Routen, Planungen) werden als **geplante Touren** angelegt. Das Ergebnis steht am Ende in einer Meldung („3 neu, 1 übersprungen“).

### Teilen und „Öffnen mit“

Andere Apps (Garmin Connect, Suunto, Polar Flow, Wahoo, Coros, Outdooractive, Gipfelbuch …) übergeben eine Tour an das Tagebuch:

* **Teilen:** Wähle in der anderen App die Tour als GPX- oder FIT-Datei zum Teilen und dann **Mein Tourentagebuch**.
* **Öffnen mit:** Tippe im Dateimanager auf eine GPX- oder TCX-Datei und wähle **Mein Tourentagebuch**.
* Nach dem Übernehmen fragt die App bei einer Strecke, ob sie **gemacht oder geplant** ist.
* Wählst du **Geplant** und bist du der Strecke schon gefolgt, endet die Meldung mit „Diese Strecke bist du schon gelaufen (am 12.05.2025)“, bei mehreren Dateien mit „Schon gelaufen: 2 dieser Strecken“. Der Import wird dadurch nie aufgehalten ([Schon gelaufen?](#strecken)).

### Komoot

**Komoot** holt deine **aufgezeichneten** Touren aus deinem Konto, auf Wunsch auch die **geplanten** (Schalter **Auch geplante Touren holen**). Du gibst E-Mail und Passwort ein; das **Passwort wird nicht gespeichert**, die App merkt sich nur einen Zugriffsschlüssel auf diesem Handy. Namen, Strecke, Zeiten und Puls kommen mit.

![Komoot](handbuch/bilder/import-komoot.png)

Das **Komoot-Paket** (Tourseite → Teilen & Export → **Komoot-Paket …**) geht den umgekehrten Weg: Es ist eine ZIP-Datei zum Selbst-Hochladen bei Komoot mit Strecke, Pins, Notiz, einer Anleitung und – nur wenn du sie ankreuzt – Fotos. Es wird nichts an Komoot gesendet ([Kapitel 15](#k15)).

### Strava, Zepp / Amazfit, Bosch eBike Flow

* **Strava** holt Aktivitäten über die Strava-Schnittstelle.
* **Zepp / Amazfit** holt Aktivitäten mit GPS direkt aus der Zepp-Cloud. Zur Anmeldung wählst du **Mit Token** (für Konten mit Google-, Apple- oder Mi-Anmeldung: Die App öffnet die Zepp-Seite, du meldest dich an, und die App übernimmt das Zugangs-Token selbst; die Anleitung für das Token von Hand steht im Fenster) oder **E-Mail / Passwort**.
* **Bosch eBike Flow** holt Fahrten aus der Flow-App.

![Zepp / Amazfit](handbuch/bilder/import-zepp.png)

### Weitere Dienste

**Garmin, Suunto, Polar, Wahoo, Coros …** hat keinen eigenen Zugang; das Fenster **Weitere Dienste** erklärt die Wege: **Teilen-Menü**, **Datenexport** (vollständige ZIP-Exporte über „Dateien“) und **überwachter Ordner**: Du wählst einen Ordner, in den zum Beispiel Syncthing, ein Cloud-Dienst oder die Garmin-Sync-App neue Dateien legt; mit **Jetzt importieren** übernimmt die App neue GPX-, FIT- und TCX-Dateien.

![Weitere Dienste](handbuch/bilder/import-weitere.png)

**Link auf eine GPX-Datei** lädt eine Strecke von einer Internet-Adresse (zum Beispiel von Outdooractive, Wikiloc, RideWithGPS oder aus einem Gipfelbuch).

### Doppelt-Prüfung

Jede Tour wird vor dem Anlegen an **einer** Stelle geprüft. Die App überspringt eine Tour, wenn

1. sie dieselbe **Quell-Kennung** hat (zum Beispiel dieselbe Komoot-Nummer),
2. ihre Strecke denselben **Abdruck** hat (Punktzahl, Anfang, Ende, zehn Zwischenpunkte, Startzeit) – dieselbe Datei wird also auch unter anderem Namen oder auf anderem Weg erkannt,
3. sie fast gleichzeitig beginnt (bis 5 Minuten Unterschied), etwa gleich lang ist (± 10 %) **und** am selben Ort startet (höchstens 5 km auseinander),
4. sie bei Zeitzonen-Versatz (bis 3 Stunden) sonst gleich ist, oder
5. bei Planungen ohne Zeit die Form (± 100 m) und Strecke (± 2 %) übereinstimmen.

Ausgeblendete Touren zählen als vorhanden. Der Name spielt nie eine Rolle.

![Meldung nach einem Import](handbuch/bilder/import-meldung.png)

### Beim Import übersprungen

**Mehr → Aufräumen → Beim Import übersprungen** zeigt die letzten 100 Touren, die die App nicht angelegt hat, mit dem Grund: „schon vorhanden als „…“ (gleiche Startzeit)“ oder „früher gelöscht“. **Liste leeren** räumt die Liste auf.

![Beim Import übersprungen](handbuch/bilder/import-uebersprungen.png)

### Mögliche doppelte Touren

Was die automatische Prüfung nicht sicher erkennt, meldet die App danach als **mögliche doppelte Tour**. Auf **Start** erscheint der Hinweis „3 mögliche doppelte Touren unter den neuen Touren – Von allein wird nichts zusammengeführt“ mit **Prüfen** und **Später**.

![Hinweis auf Start](handbuch/bilder/start-doppelt.png)

**Mehr → Aufräumen → Doppelte Touren prüfen** zeigt jede Gruppe mit dem Grund („gleiche Startzeit“) und beiden Touren nebeneinander. Die App schlägt vor, welche **bleibt** (mehr Daten, sonst die früher angelegte) und welche **gelöscht wird**; Namen, Puls, Fotos und Schlagwörter der gelöschten Tour gehen auf die bleibende über, wo dort nichts steht. Du entscheidest:

* **Zusammenführen** – fragt einmal nach und führt zusammen (die Kennungen der gelöschten Tour bleiben als Alias erhalten, sodass sie nicht wieder importiert wird).
* **Andere behalten** – du tauschst, welche Tour bleibt.
* **Keine Doppelten** – die Touren sind verschieden; die App fragt für diese Gruppe nicht wieder.

![Doppelte Touren prüfen](handbuch/bilder/doppelt.png)

Dieselbe Tour dreimal (Uhr, Komoot, Strava) ist **eine** Karte „Dieselbe Tour liegt 3 Mal vor“. Die Zeile **Doppelte Touren prüfen** auf der Seite **Aufräumen** nennt den Stand („1 mögliche doppelte Tour“ oder „Keine doppelten Touren“).

![Aufräumen](handbuch/bilder/import-aufraeumen.png)

### Die Seite „Aufräumen“

**Mehr → Daten → Aufräumen** sammelt alles zum Aufräumen an einem Ort – nichts davon geschieht von selbst:

| Zeile | Was sie tut |
| --- | --- |
| **Doppelte Touren prüfen** | zeigt den Stand und führt zur Prüfung (oben) |
| **Doppelte Fotos prüfen** | sucht gleiche Fotos und Videos ([Kapitel 12](#k12)) |
| **Beim Import übersprungen** | die Liste der letzten 100 nicht angelegten Touren (oben) |
| **Vorhandene Videos umwandeln** | HEVC-Videos in H.264 ([Kapitel 12](#k12)); nur in der App |

<a id="k9"></a>

## 9. Wanderführer

**Mehr → Wanderführer.** Du legst deine Wanderführer als **Bücher** an und siehst, **welche Buchtouren du schon gewandert bist**. Das Tagebuch gleicht dafür deine Touren mit den Strecken aus dem Buch ab.

![Wanderführer](handbuch/bilder/fuehrer.png)

**Aufbau der Seite (ab 2.52.0):** Die Kopfzeile hat die **Suche** (Lupe) und das Menü **⋮** mit **Neuer Ordner …**, **Reihenfolge …**, **Wanderführer exportieren …**, **Wanderführer importieren …** und (mit eingeschalteter Zusammenarbeit) **Aus Meine Touren holen …**. Darunter wählst du den Reiter **Bücher** (die Liste, auch mit den Ordnern), **Entdecken** (Vorschläge, Einkehr, Eigener Wanderführer, Alle Buchtouren auf der Karte) (seit 2.63.0 gibt es nur diese beiden Reiter, mit Unterstrich wie in der Statistik; die Ordner stehen im Reiter Bücher); die Wahl bleibt auf diesem Gerät gemerkt. Ganz oben im Reiter Bücher steht die Karte **Als Nächstes**: die beste offene Buchtour nach der Rechnung der Vorschläge (Entfernung vom Ausgangsort, deine Sterne, Jahreszeit; ohne Zufall und ohne schon geplante Touren) mit Strecke, Aufstieg, Entfernung und dem Knopf **Planen**. Darunter stehen bei Bedarf die ruhigen Hinweise zu Tournamen und doppelten Büchern, die Zeile „2 Bücher · 4 von 11 Buchtouren gewandert“, die Filter **Alle**, **Offen**, **Gewandert** und die Bücher. Unter der Liste steht **＋ Buch**.

![Reiter Entdecken](handbuch/bilder/fuehrer-entdecken.png)

### Ein Buch anlegen

1. Tippe im Reiter **Bücher** unter der Liste auf **＋ Buch**.
2. Gib den **Namen** ein, zum Beispiel „Rother Wanderführer Gran Canaria“.
3. Wähle die **GPX-Dateien** des Buches – mehrere auf einmal, oder eine **ZIP-Datei** mit GPX-Dateien (bei vielen Verlagen liegen sie im Download-Bereich zum Buch). Jede GPX-Datei ist eine **Buchtour**. Die Reihenfolge richtet sich nach den Dateinamen („Tour 2“ vor „Tour 10“). Dateien, die sich nicht lesen lassen, werden gemeldet und übersprungen. Liegt in der ZIP-Datei ein Bild, wird es das **Titelbild**.

Später ergänzt du Dateien über **Aktionen … → GPX-Dateien hinzufügen …**; was schon im Buch steht, wird nicht doppelt angelegt.

### Was die Seite zeigt

Jedes Buch ist eine Karte mit Titelbild, Namen, „4 von 7 gewandert“ und dem Anteil in Prozent. Ein Tipp klappt die Buchtouren auf.

![Aufgeklapptes Buch](handbuch/bilder/fuehrer-buch.png)

* **Gewanderte Buchtouren** tragen einen Haken und zeigen „gewandert am 22.11.2026“; ein Tipp führt zu deiner Tour. Gibt es mehrere, zählt die jüngste („+1 weitere“).
* **Offene Buchtouren** („offen · 5,0 km · ↑ 189 m“) haben rechts den Knopf **Planen**; ein Tipp auf die Zeile zeigt die **Strecke auf einer Karte** mit dem Knopf **Als Planung übernehmen**. Daraus wird eine geplante Tour (Herkunft „Wanderführer“). Bei jeder Buchtour steht außerdem das Menü **⋮** (ab 2.52.0) mit den weiteren Aktionen: **Beschreibung**, **Bewertung und Notiz bearbeiten …**, **Notiz zeigen**, **Strecke auf der Karte** und **Name aus Wanderführer übernehmen**.
* **Buchtouren auf der Karte** (ab 2.38.0, Knopf im aufgeklappten Buch) zeigt alle Buchtouren des Buchs als Punkte am Startpunkt (**Alle Buchtouren auf der Karte** im Reiter **Entdecken**, ab 2.52.0, zeigt die aller Bücher): **gewandert** gefüllt grün, **offen** als grauer Umriss. Darüber stehen „4 von 7 gewandert“ und die Legende. Ein Tipp auf einen gewanderten Punkt öffnet deine Tour, ein Tipp auf einen offenen die Buchtour (mit **Als Planung übernehmen**). Die Karte passt sich dem Buch an. Hat eine Buchtour keine Position (zum Beispiel aus einer alten Sicherung), fehlt sie auf der Karte und „n ohne Position“ steht darunter.
* **Filter** **Alle**, **Offen**, **Gewandert**; die **Suche** (Lupe in der Kopfzeile) über Buch- und Tourtitel und die Reihenfolge **Buchreihenfolge** oder **Nach Strecke** (Menü ⋮ der Kopfzeile → **Reihenfolge …**).
* **Titelbild ändern** wählt ein Bild aus der Galerie oder aus einer Datei und ersetzt das alte. Das Titelbild **bleibt immer erhalten** (seit 2.63.0 gibt es kein „Titelbild entfernen“ mehr): Ein unlesbares Bild ändert nichts, und Import, Sicherung, Zusammenführen und „GPX-Dateien hinzufügen …“ füllen es nur, wenn noch keines da ist; nur **Buch löschen …** nimmt es mit. Die App lädt keine Titelbilder aus dem Netz (Rechte der Verlage); das Bild wird auf etwa 400 Pixel verkleinert.
* **Aktionen …** (am aufgeklappten Buch) bietet **Umbenennen …**, **In Ordner verschieben …**, **Beschreibung des Buchs …**, **Titelbild ändern …**, **GPX-Dateien hinzufügen …**, **Mit anderem Buch zusammenführen …** und **Buch löschen …** (rot; deine Touren bleiben).

![Buchtouren und Strecke](handbuch/bilder/fuehrer-buch2.png)

![Strecke einer offenen Buchtour](handbuch/bilder/fuehrer-buchtour.png)

![Aktionen eines Buches](handbuch/bilder/fuehrer-verwalten.png)

### Beschreibung und Bilder (ab 2.47.0)

Zu jeder Buchtour kannst du einen **Text** und bis zu **6 Bilder** ablegen, ohne Netz.

![Buchtouren mit Beschreibung](handbuch/bilder/fuehrer-beschr-liste.png)

![Beschreibung mit Bildern und Vergleich](handbuch/bilder/fuehrer-beschr.png)

![Beschreibung, weiter unten](handbuch/bilder/fuehrer-beschr2.png)

![Beschreibung bearbeiten](handbuch/bilder/fuehrer-beschr-bearbeiten.png)

* Im Menü **⋮** einer Buchtour steht **Beschreibung hinzufügen** (hat sie schon eine: **Beschreibung**, mit Zahl der Bilder; bis 2.51 war es ein Knopf unter der Zeile). Der Text zeigt zuerst die Einleitung; Abschnitte mit Überschriften in Großbuchstaben (zum Beispiel „WEGVERLAUF“) klappen auf Tipp auf, **Quellen** ist immer offen. Adressen mit `http://` oder `https://` öffnen erst auf deinen Tipp im Browser.
* Darunter steht der Hinweis: **GPX-Werte gelten, nur privater Gebrauch** – Länge und Aufstieg kommen aus der GPX-Datei, nicht aus dem Text.
* **Bearbeiten:** Text ändern (bis 20 000 Zeichen), Bilder **hinzufügen**, mit den Pfeilen **nach oben/unten** verschieben oder **entfernen** (mit Rückfrage). Das erste Bild ist das Titelbild. Ein Tipp auf ein Bild vergrößert es; mit den Knöpfen oder den Pfeiltasten blätterst du.
* Hast du einen importierten Text geändert, steht **von dir geändert** daneben. **Aus Import wiederherstellen** holt die Fassung aus der Datei zurück (mit Rückfrage, weil deine Änderung verloren geht).
* Das Buch selbst hat einen Text: **Aktionen … → Beschreibung des Buchs …**.
* Das **Suchfeld** der Seite findet auch Wörter aus den Beschreibungen.
* Bei einer geplanten Tour aus dem Wanderführer führt ein kleiner Knopf zur Beschreibung (Tourseite und Fenster der Buchtour).
* **ZIP-Datei:** Beim **Buch anlegen** darf eine ZIP-Datei Ordner `01 - Tourname/` mit `Beschreibung.txt`, einer GPX-Datei und `Titelbild.jpg` enthalten. Eine Datei `00-Übersicht.txt` im Hauptordner wird der Buchtext, ein Bild im Hauptordner das Titelbild des Buchs.
* **Austausch mit Meine Touren (ab Version 3.101.0):** Beim **Wanderführer exportieren** nimmt der Schalter **Bilder der Buchtouren mitnehmen** die Bilder (verkleinert auf 400 px) mit; Texte gehen immer mit. Beim Importieren werden nur **leere** Felder gefüllt, nichts wird überschrieben; die Vorschau nennt „n Beschreibungen, n Bilder“. Dateien ohne diese Felder gehen wie bisher.
* **Sicherung:** Texte und Bilder sind in der Sicherung (.mtl). Bilder machen sie größer; die Seite zeigt, wie viele Beschreibungen und Bilder du hast.

### Bewertung, Notiz, Vergleich und Einkehr bei Buchtouren (ab 2.49.0)

![Bewertung und Notiz](handbuch/bilder/fuehrer-bewertung.png)

![Einkehr und Rast](handbuch/bilder/fuehrer-einkehr.png)

* **Eigene Bewertung und Notiz:** Im Menü **⋮** einer Buchtour öffnet **Bewertung und Notiz bearbeiten …** ein Fenster mit fünf Sternen (derselbe Stern noch einmal oder **Bewertung entfernen** nimmt sie zurück) und einer Notiz (bis 1.000 Zeichen). Beides steht nicht im Buch und wird beim Import des Buchtextes nie überschrieben. Die Sterne stehen in der Zeile; die **Notiz** klappt darunter auf.
* **Mit gewanderter Tour gilt die Tour:** Folgt eine deiner Touren der Buchtour (oder ist die Buchtour mit einer Tour verknüpft), zeigt das Fenster Bewertung und Notiz dieser Tour; Speichern ändert die Tour, die eigenen Felder der Buchtour bleiben unverändert gespeichert.
* **Suche:** Das Suchfeld findet auch die Notiz („Notiz · Treffer“).
* **Buch und deine Tour im Vergleich:** In der Beschreibung einer gewanderten Buchtour zeigt eine kleine Tabelle Strecke, Aufstieg und Dauer **laut Buch** (nur eindeutige Angaben im Text; „k. A.“ oder widersprüchliche Angaben zählen nicht), **deine Tour** und die **Abweichung** in Prozent. Es gelten immer die Werte deiner Tour; die Tabelle ändert nichts. Bücher mit Auswahl (Eigener Wanderführer) haben sie nicht.
* **Einkehr und Rast** (Reiter **Entdecken**) öffnet **Einkehr und Rast**: alle Abschnitte der Beschreibungen, deren Überschrift „Einkehr“ enthält oder mit „Rast“ beginnt. Filter nach Buch oder Ordner, Suche, „Mehr anzeigen“ ab 40 Einträgen; der Name der Buchtour führt zu ihrer Beschreibung. Hinweis: Öffnungszeiten prüfen, Angaben aus dem Buch.
* **Austausch mit Meine Touren (ab 3.103.0):** Im Export steht je Buchtour optional `meineSterne` (ganze Zahl 1–5) und `meineNotiz` (höchstens 1.000 Zeichen), und zwar die **eigenen** Felder der Buchtour, nie die der Tour. Der Import füllt nur Leeres, ignoriert Ungültiges und nennt in der Vorschau „n eigene Bewertungen oder Notizen“. Ältere Dateien bleiben lesbar; das Format bleibt Version 1.
* **Sicherung:** Die Felder stehen in der Bücherliste (kv `guides`) und kommen beim Wiederherstellen nur dorthin, wo sie fehlen.

### Vorschläge und Beschreibung im Tour-PDF (ab 2.50.0)

![Vorschläge: Drei Touren für Samstag](handbuch/bilder/fuehrer-vorschlaege.png)

* **Vorschläge** (Reiter **Entdecken**) öffnet das Fenster **Vorschläge** („Drei Touren für Samstag“): bis zu **drei Buchtouren, die du noch nicht gewandert bist** (keine deiner Touren folgt ihnen; bei einem eigenen Wanderführer zählt auch die verknüpfte Tour). Es wird nur gerechnet und angezeigt, nichts geändert.
* **Ausgangsort:** Vorgabe ist der **zuletzt gewählte Ort** (nur auf diesem Gerät gemerkt), sonst dein **Heimatort** (Mehr → Einstellungen → Persönliches und Startseite → Heimatort). **Ändern …** öffnet die Ortssuche wie beim Heimatort; **Mein Standort** fragt den Standort nur auf Tippen ab und speichert ihn nie; **Heimatort** geht zurück. Ohne Ausgangsort zählt die Entfernung nicht.
* **Was zählt:** die **Entfernung** (Luftlinie vom Ausgangsort zum Start der Buchtour, bei 25 km halbiert sich das Gewicht), deine **Bewertung** der Buchtour (Sterne: 5 Sterne bevorzugt, 1 Stern zurückgestellt, ohne Bewertung neutral) und die **Jahreszeit** aus dem Monat. Steht in der Beschreibung ein Hinweis wie „nur im Sommer“ oder „im Winter gesperrt“, erscheint er mit dem Wortlaut aus dem Buch unter **Hinweis aus der Beschreibung** und wertet die Buchtour ab, wenn er nicht zur Jahreszeit passt; ausgeschlossen wird sie nie.
* **Filter:** **Strecke** (Beliebig, Bis 10 km, Bis 15 km, Bis 20 km; Buchtouren ohne bekannte Strecke fallen dann heraus; die Wahl wird gemerkt) und **Sportart** (nur bei mehr als einer, zum Beispiel mit einem eigenen Wanderführer für Radfahren).
* **Zeile:** Entfernung, Strecke, Aufstieg, deine Sterne, der Hinweis und **Beschreibung ansehen** (bzw. **Zur Buchtour**, wenn es noch keine Beschreibung gibt): schließt das Fenster, zeigt Buch und Buchtour und öffnet die Beschreibung. Darüber steht „Aus n passenden Buchtouren“.
* **Anders würfeln** zieht neu und zeigt nichts noch einmal, solange es andere passende Buchtouren gibt. Dieselben Angaben und derselbe Zufallswert ergeben dieselbe Auswahl; Gewichte, Hinweiserkennung und Ziehung sind die von Meine Touren 3.104.0.
* **Tour-PDF mit Beschreibung:** Hat eine Tour eine zugehörige Buchtour mit Beschreibung (bei einer gemachten Tour die Buchtour, der sie nach dem Streckenabgleich folgt; bei einer geplanten Tour die Buchtour, aus der sie übernommen wurde), hängt **Als PDF exportieren** hinten die Seiten **Beschreibung aus dem Wanderführer** an: Buchtour, Buch, Strecke und Aufstieg laut GPX des Buchs, der Hinweis **Nur für den privaten Gebrauch**, ein kleines Titelbild (höchstens 400 Pixel), alle Abschnitte und **immer** der Abschnitt **Quellen** (steht keiner im Text, nennt eine Zeile Buch und Buchtour). Die Beschreibung kann mehrere Seiten füllen; bei einem extrem langen Text bricht sie nach zwölf Seiten mit einem Hinweis ab. Ohne Beschreibung und beim **eigenen Wanderführer** (dort ist der Text deine eigene Tour) bleibt das PDF unverändert.
* **Austausch mit Meine Touren:** unverändert, keine neuen Felder; die Vorschläge und das PDF lesen nur, was schon da ist.

### Eigener Wanderführer (ab 2.48.0)

Aus deinen **am besten bewerteten Touren** einer **Region** und **Sportart** entsteht ein eigener Wanderführer mit Strecke, Eckdaten und Bildern. Es sind alle gelaufenen Touren dabei, egal ob aufgezeichnet, importiert oder aus Büchern übernommen.

![Reiter Entdecken mit „Eigener Wanderführer“](handbuch/bilder/fuehrer-eigen.png)

![Eigenen Wanderführer anlegen](handbuch/bilder/fuehrer-eigen-anlegen.png)

![Gewählte Touren und Name](handbuch/bilder/fuehrer-eigen-anlegen2.png)

![Buch mit Auswahl](handbuch/bilder/fuehrer-eigen-buch.png)

![Beschreibung aus Eckdaten und Notiz](handbuch/bilder/fuehrer-eigen-beschr.png)

* **Anlegen:** Seite Wanderführer → Reiter **Entdecken** → **Eigener Wanderführer**. Wähle **Region**, **Sportart** (eine oder mehrere, auch eine Gruppe aus der Statistik) und die **Mindestbewertung** (Vorgabe **ab 4 Sternen**). Die Liste zeigt die passenden Touren, beste Bewertung zuerst, bei gleicher Bewertung die neuere. Mit dem Häkchen wählst du Touren ab, **Weitere Tour hinzufügen …** nimmt eine andere dazu. Der Name ist **Beste <Sportart> – <Region>** (änderbar), optional ein Ordner.
* **Region:** Das Tagebuch kennt keine Gebiete wie Meine Touren, sondern je Tour die **Insel**, das **Bundesland** (D, A, CH, I) oder das **Land**. Ein Land umfasst seine Inseln und Bundesländer. Die Orte werden im Hintergrund über die Ortssuche bestimmt (braucht einmal Netz).
* **Ergebnis:** ein ganz normales Buch (Strecke, **gewandert**, Ordner, Export). Die Beschreibung jeder Buchtour ist mit **Eckdaten** (Strecke, Aufstieg, Dauer, Bewertung, Datum) und deiner **Notiz** vorbelegt und gilt nicht als „von dir geändert“. Bis zu 6 **Bilder** kommen aus den Fotos der Tour (Titelfoto ohne Person zuerst).
* **Aus Tourfotos wählen …** (in der Beschreibung einer Buchtour mit Tour) zeigt die Fotos der Tour; schon verwendete sind markiert. Die **Bilder** lassen sich am Griff ziehen; die Pfeil-Knöpfe bleiben.
* **Neue Touren hinzufügen …** (am Buch, es zeigt „Auswahl: Region · Sportart · ab 4 Sternen“) schlägt nur Touren vor, die noch nicht im Buch sind und noch nie vorgeschlagen wurden. Abgewählte kommen nicht wieder; es wird nie etwas gelöscht oder überschrieben.
* **Austausch mit Meine Touren (ab 3.102.0):** Im Wanderführer-Export steht je Buch optional `auswahl` (`region`, `regionName`, `sports`, `minSterne`, `erstellt`). Region: `g:<Gebiet>` (Inseln gleich benannt), `s|<Land>|<Bundesland>`, `c|<Land>`. Der Import setzt die Auswahl nur bei Büchern ohne eine; Ungültiges wird ignoriert. Ein **Gebiet**, das nur Meine Touren kennt (zum Beispiel Pfälzerwald), bleibt erhalten und geht unverändert zurück; **Neue Touren hinzufügen …** findet dafür im Tagebuch nichts und sagt es.

### Bücher in Ordnern (ab 2.46.0)

Wie in **Meine Touren** kannst du die Bücher in **Ordnern** sammeln, zum Beispiel „Kanaren“ oder „Alpen“. Ordner sind freiwillig: Solange du keinen angelegt hast, bleibt die Liste so flach wie bisher. **Seit 2.63.0** stehen die Ordner im Reiter **Bücher** (einen Reiter „Ordner“ gibt es nicht mehr): je Ordner ein einklappbarer Kopf mit der Zahl der Bücher, ganz unten **Ohne Ordner**.

![Bücher in Ordnern](handbuch/bilder/fuehrer-ordner.png)

* **Neuer Ordner …** (Menü ⋮ der Kopfzeile und kleiner Knopf über der Liste) legt einen Ordner an; Enter bestätigt. Namen gelten ohne Rücksicht auf Groß- und Kleinschreibung und doppelte Leerzeichen als gleich („Alpen“ und „alpen “ sind derselbe Ordner); „Ohne Ordner“ ist als Name nicht erlaubt.
* **Aktionen … → In Ordner verschieben …** legt ein Buch in einen Ordner (auch über **Neuer Ordner …**); **Aus Ordner entfernen** nimmt es wieder heraus. Ein Buch liegt in höchstens einem Ordner; Bücher ohne Ordner stehen zuletzt unter **Ohne Ordner**.
* Am Ordnerkopf stehen die Zahl der Bücher, ein **Stift** (umbenennen; die Bücher folgen) und ein **Papierkorb** (löschen). Löschen fragt nach und löscht nie ein Buch: Die Bücher kommen zurück nach „Ohne Ordner“. Ein leerer Ordner bleibt bestehen, bis du ihn löschst.
* Ein Tipp auf den Ordnerkopf **klappt** den Ordner zu (Pfeil ›) oder auf (Pfeil ⌄); mit der Tastatur geht es mit Enter oder Leertaste. Die App merkt sich den Zustand je Gerät; neue Ordner sind aufgeklappt.
* **Suche und Filter** zeigen nur Ordner, in denen es Treffer gibt, und lassen sie aufgeklappt – ein Treffer steckt nie in einem zugeklappten Ordner. Am Kopf steht bei der Suche die Trefferzahl („2 Treffer“). Klappst du einen Ordner während der Suche zu, gilt das nur, bis du Suche oder Filter änderst; gemerkt wird es nicht.

**Nach Region ordnen … (ab 2.63.0):** Menü ⋮ der Kopfzeile oder der kleine Knopf über der Liste. Die App schlägt vor, Bücher ohne Ordner nach Region zu sortieren, zum Beispiel „Kanarische Inseln“ oder „Allgäu“. Das Blatt zeigt zuerst eine **Vorschau** („Das wird angelegt:“ mit Ordnern, Zahl und Buchnamen); erst **Ordnen** legt die Ordner an. Danach kannst du mit **Rückgängig** zurück, später mit **Ordnung nach Region zurücknehmen …** im Menü ⋮.

![Nach Region ordnen](handbuch/bilder/fuehrer-region.png)

* Die Region kommt ohne Netz aus der Auswahl eines Eigenen Wanderführers, aus dem **Buchnamen** oder aus der **Lage der Buchtouren**. Es sind Inselgruppen, Gebirge und Landschaften, keine Länder und keine Orte.
* Ein neuer Ordner entsteht erst **ab 2 Büchern**. Regionen mit weniger Büchern sammelt der Ordner **Weitere** (auch erst ab 2 Büchern); sonst bleibt das Buch ohne Ordner. Bücher ohne erkennbare Region bleiben ohne Ordner; die Vorschau nennt sie.
* **Nichts geht verloren:** Bücher, die schon in einem Ordner liegen, werden nie umsortiert; es wird nichts gelöscht; ein Ordner mit passendem Namen wird weiterbenutzt. Das Zurücknehmen entfernt nur, was die Ordnung selbst gesetzt hat (die Merkliste dafür gilt nur für dieses Gerät und steht nicht in der Sicherung).

**Austausch mit Meine Touren:** **Wanderführer exportieren** nimmt die Ordner mit (welches Buch in welchem Ordner liegt und die Liste aller Ordner, auch der leeren); **Wanderführer importieren** und **Aus Meine Touren holen** legen Ordner und Zuordnung an. Wie immer wird nichts überschrieben: Ein Buch, das schon in einem Ordner liegt, bleibt dort; ein vorhandenes Buch ohne Ordner bekommt den der Datei; heißt der Ordner der Datei anders geschrieben („BERGE“ statt „Berge“), gilt deine Schreibweise. Dateien aus älteren Versionen ohne Ordner lassen sich weiter importieren. In der Sicherung (**.mtl**) steht die Ordnerliste ebenfalls. Die Ordner der Seite **Planen** sind davon getrennt.

### Wann gilt eine Buchtour als gewandert?

Wenn eine deiner Touren (nicht geplant, nicht ausgeblendet) der Buchstrecke folgt:

* mindestens **70 %** der Buchstrecke liegen höchstens **120 m** neben deiner Tour, **und**
* mindestens **40 %** deiner Tour liegen höchstens **80 m** neben der Buchstrecke.

Die **Richtung spielt keine Rolle**. Eine kleine Abkürzung oder ein Abstecher schadet nicht; ein Teilstück reicht nicht. Der Abgleich läuft im Hintergrund in kleinen Schritten („Abgleich läuft … 40 %“); gerechnet wird nur, was neu oder geändert ist.

Auf **Start** steht eine ruhige Zeile „Wanderführer: 4 von 11 gewandert“ (abschaltbar unter **Einstellungen → Persönliches und Startseite**).

### Tournamen angleichen

Heißen deine gemachten Touren anders als ihre Buchtouren, meldet die Seite: „4 Touren heißen anders als ihre Buchtour“. **Tournamen angleichen …** öffnet eine Vorschau mit „Alt: …“ und „Neu: …“ je Tour; **nichts ist vorgewählt**. Wähle mit **Alle** oder **Keine** und einzelnen Haken, dann **Umbenennen** (erst dann ändert sich etwas).

**Nur teilweise gelaufene Touren (ab 2.34.0):** Deckt eine Tour die Buchtour zu weniger als 85 % ab, heißt der Vorschlag „Titel der Buchtour (gekürzt)“; die Zeile sagt „nur teilweise – Name mit „(gekürzt)““ und ist nie vorgewählt (auch nicht bei einer einzelnen Tour). Ab 85 % (genau 85 % zählt als voll) bekommt die Tour den reinen Titel. Heißt die Tour schon so (Groß-/Kleinschreibung egal), erscheint sie nicht in der Liste; eine volle Tour mit „… (gekürzt)“ bekommt den reinen Titel vorgeschlagen. Der Zusatz wird immer deutsch „(gekürzt)“ gespeichert. Welche Buchtour zur Tour gehört und was „schon gelaufen“ ist, richtet sich nach der Strecke, nicht nach dem Namen. „Rückgängig“ stellt den alten Namen wieder her. Nach dem Update vergleicht die App Touren und Bücher einmal neu (im Hintergrund), weil sie jetzt auch die Abdeckung merkt.

![Hinweis und Knopf](handbuch/bilder/fuehrer-namen.png)

![Vorschau mit Auswahl](handbuch/bilder/fuehrer-namen-alle.png)

* **Einzeln:** im Menü **⋮** einer gewanderten Buchtour **Name aus Wanderführer übernehmen**, oder an der Tour **Aktionen → Name aus Wanderführer übernehmen …**.
* **Rückgängig:** Die Meldung „Name gespeichert“ bzw. „n Touren umbenannt“ trägt acht Sekunden lang den Knopf **Rückgängig**. Später: an der Tour **Alten Namen wiederherstellen** oder auf der Seite **Alte Namen wiederherstellen …** (alle, mit Rückfrage).
* **Regeln:** Vorgeschlagen wird nur, wenn die Tour **genau einer** Buchtour folgt; Titel über 120 Zeichen, geplante und ausgeblendete Touren werden ausgelassen. Ein angeglichener Name wird später nicht von Komoot oder Meine Touren überschrieben. Wiederherstellen geht nur, solange die Tour noch genau den Buchnamen trägt.

![Nach dem Angleichen](handbuch/bilder/fuehrer-namen-fertig.png)

![Tour mit Buchnamen](handbuch/bilder/tour-buch.png)

![Menü einer Buchtour](handbuch/bilder/tour-menue-buch.png)

### Austausch

Im Menü **⋮** der Kopfzeile (bis 2.51 im Abschnitt **Übertragen** unter der Liste) sicherst du Bücher als Datei oder holst sie auf ein anderes Gerät:

* **Wanderführer exportieren** schreibt alle Bücher mit Buchtouren und Strecken als Datei (Download-Ordner); Titelbilder nur auf Wunsch (Schalter, Vorgabe aus). Auch der **Ordner** eines Buches (Gruppierung aus Meine Touren) wird mitgeschrieben. Keine Spuren deiner Touren, keine Fotos, keine Zugangsdaten.
* **Wanderführer importieren** wählt eine solche Datei. Die App zeigt vorher, was passiert („1 neues Buch · 3 neue Buchtouren in vorhandenen Büchern · 2 Buchtouren sind schon da“) und die Unterschiede. **Nichts wird überschrieben**: Es kommen nur neue Bücher und neue Buchtouren dazu.
* **Mögliche Doppelte** (ab 2.37.0): Hat ein Buch aus der Datei schon ein Gegenstück (gleiche Kennung, gleicher Name oder überwiegend dieselben Buchtouren), steht es in der Vorschau unter „Mögliche Doppelte“, mit „Schon vorhanden als „…“ (3 von 5 Buchtouren schon da)“. Je Buch wählst du **Überspringen** (Vorgabe: nichts ändert sich), **Zusammenführen** (nur Fehlendes kommt dazu: neue Buchtouren, Titelbild und Ordner, falls dein Buch keins hat; dein Name, deine Buchtouren, dein Titelbild und dein Ordner bleiben) oder **Trotzdem neu anlegen** (zweites Buch mit allen Buchtouren der Datei). Die Vorschau zählt mit, z. B. „Bücher: 3 übersprungen, 1 zusammengeführt, 2 neu“; dieselbe Zeile steht danach in der Meldung. Gleicher Titel mit anderer Länge wird auch beim Zusammenführen nicht übernommen, steht aber ausdrücklich unter „Unterschiede“. Das gilt für die Datei und für „Aus Meine Touren holen“.
* **Zuordnung nach Inhalt:** Ein Buch aus der Datei kommt in ein vorhandenes Buch, wenn die Kennung gleich ist, der Name gleich ist (ohne Rücksicht auf Groß- und Kleinschreibung, Akzente, Satzzeichen und Leerzeichen) oder seine Buchtouren schon überwiegend da sind. Die Vorschau sagt dann „Schon vorhanden als „Rother Gran Canaria“ (12 von 14 Buchtouren schon da)“ und lässt dich wählen (siehe „Mögliche Doppelte“; ab 2.37.0 ist die Vorgabe immer Überspringen). Unter 50 % Überdeckung ist es ohne Frage ein neues Buch. Dieselbe Datei zweimal zu importieren ergibt nichts Neues.
* **Aus Meine Touren holen** (nur mit eingeschalteter Zusammenarbeit): holt Bücher aus dem Server ([Kapitel 10](#k10)).

![Menü der Kopfzeile: Übertragen](handbuch/bilder/fuehrer-uebertragen.png)

### Doppelte Bücher zusammenführen

Scheinen zwei Bücher dasselbe zu sein, meldet die Seite ruhig: „2 Bücher scheinen doppelt vorhanden.“ Das gilt bei gleichem Namen oder wenn die Buchtouren des kleineren Buches zu mindestens 80 % (und mindestens zwei) im anderen stecken. **Bücher zusammenführen …** zeigt vorher je Gruppe, welche Buchtouren dazukommen und welche doppelten wegfallen, und lässt dich das Buch wählen, das **bleibt** („Behalten als“; Vorgabe: das größere). Erst **Zusammenführen** (rot, mit Rückfrage) ändert etwas; danach bietet die Meldung zehn Sekunden lang **Rückgängig** an. Der Name, das Titelbild und der Ordner des bleibenden Buches bleiben; hat es kein Titelbild, kommt das des aufgegangenen Buches. Deine Touren und angeglichene Tournamen bleiben unberührt, „gewandert“ wandert mit den Buchtouren.

Einzeln geht es im Menü **Aktionen …** eines Buches: **Mit anderem Buch zusammenführen …** (das Buch geht im gewählten auf, gleiche Vorschau und Rückfrage).

![Hinweis auf doppelte Bücher](handbuch/bilder/fuehrer-doppelt.png)

![Bücher zusammenführen](handbuch/bilder/fuehrer-zusammen.png)

> **Grenzen:** **Rückgängig** gilt nur direkt nach dem Zusammenführen und nur, solange die App läuft; wurde das Buch inzwischen geändert, lehnt es ab – danach hilft die Sicherung. Zwei verschiedene Ausgaben mit fast gleichen Buchtouren (80 % und mehr) gelten als dasselbe Buch.

Bücher, Buchstrecken und Titelbilder sind in der **Sicherung** enthalten. Beim Wiederherstellen kommen Bücher zurück, die es noch nicht gibt; vorhandene bleiben unverändert.

<a id="k10"></a>

## 10. Zusammenarbeit mit „Meine Touren“

„Meine Touren“ ist ein **eigener Server** des Projekts. **Nur wenn du ihn nutzt**, brauchst du diesen Abschnitt. Ohne die Zusammenarbeit bleibt das Tagebuch ganz für sich: Es gibt dann keine Knöpfe, Hinweise und Texte zu Meine Touren und **keinen einzigen Netzaufruf** dorthin.

### Ein- und ausschalten

**Mehr → Einstellungen → Zusammenarbeit → Mit Meine Touren zusammenarbeiten.** Das Umschalten wirkt sofort. Beim Ausschalten wird nichts gelöscht: Touren, die von dort stammen, bleiben normale Touren, und gemerkte Werte bleiben gespeichert. Beim ersten Start fragt Start ruhig „Nutzt du auch „Meine Touren“ (eigener Server)?“ ([Kapitel 3](#k3)).

![Einstellungen mit eingeschalteter Zusammenarbeit](handbuch/bilder/einstellungen-mt-an.png)

![Zusammenarbeit](handbuch/bilder/einstellungen-zusammenarbeit.png)

### Verbinden und holen

Unter **Touren importieren** erscheint die Karte **Meine Touren**. Im Fenster **Meine Touren** trägst du Adresse und Zugang ein; danach steht „Verbunden mit … als … (nur ansehen)“ bzw. mit Schreibrechten. Ein Konto zum **Ansehen** kann Touren **holen**, aber nicht senden; zum Senden braucht es ein Konto mit Schreibrechten.

![Import mit Meine Touren](handbuch/bilder/import-mt.png)

![Fenster Meine Touren](handbuch/bilder/import-mt-sheet.png)

* **Touren holen** holt Touren, Namen und Zahlen vom Server. Der Schalter **Zahlen aus Meine Touren übernehmen (Aufstieg, Strecke)** sorgt dafür, dass beide Apps für dieselbe Tour dieselben Zahlen zeigen; korrigierst du eine Strecke in der App, gilt dort deine Rechnung bis zum nächsten Holen.
* **Verbindung trennen** löscht die gespeicherte Anmeldung.
* Auf **Start** und unter **Touren importieren** steht, wenn zuvor Touren gelöscht wurden, der Hinweis zum **Abgleich fortsetzen**.

### Senden

Touren gehen **nur auf deinen ausdrücklichen Wunsch** an den Server (Menü **An Meine Touren senden** an der Tour, **Touren senden …** beim Import, auf Wunsch automatisch nach einer Aufzeichnung). Dafür braucht das Konto Schreibrechte.

### Notizen und Fotos abgleichen

Für Touren, die mit Meine Touren verbunden sind, gleicht die App auf Wunsch **Notizen** und **Fotos** ab: an der Tour **Mit Meine Touren abgleichen …** oder bei allen verbundenen Touren **Notizen und Fotos abgleichen …**. Abgeglichen wird **nie von selbst**: erst eine Vorschau („was ist neu“), dann deine Auswahl, dann **Abgleichen** und eine Rückfrage.

* **Notizen:** Die Vorschau sagt, wo die Notiz steht (nur hier, nur in Meine Touren, hier geändert, dort geändert, beide verschieden). Mit **Senden**, **Holen** oder **Beides** geht nichts verloren: Haben sich beide Fassungen geändert, werden sie mit einer Trennzeile („——— Aus Mein Tourentagebuch, TT.MM.JJJJ hh:mm ———“) zusammengefügt. Ein leerer Text löscht nie etwas; höchstens 20.000 Zeichen.
* **Fotos:** „N neue Fotos dort · M neu hier · K schon vorhanden“. Geholt werden Fotos verkleinert (1600 Pixel) mit Aufnahmezeit und Ort; schon vorhandene werden übersprungen.

* **Kommentare zu Fotos** (2.42.0, Meine Touren ab 3.94.0): Jedes Foto hat im Tagebuch einen Kommentar; in Meine Touren entspricht ihm der **neueste eigene Kommentar** des Fotos. Die Vorschau sagt „Kommentare zu Fotos: 3 Kommentare hier ändern · 3 in Meine Touren ändern.“ und die Wahl bei den Fotos (Holen, Senden, Beides, Nichts) gilt auch für sie. Die Fotos werden über den Foto-Abgleich zugeordnet. **Nichts wird stillschweigend überschrieben:** Hat sich seit dem letzten Abgleich nur eine Seite geändert, gilt deren Fassung. Haben sich beide geändert, stehen **beide Texte** untereinander (erst Meine Touren, dann das Tagebuch) an beiden Stellen. Wäre das Ergebnis länger als 500 Zeichen, bleibt alles unverändert („zu lang“ – bitte an einer Stelle kürzen). **Gelöscht** wird nur, wenn es eindeutig ist: Der Kommentar fehlt auf der einen Seite und steht auf der anderen noch genau so wie beim letzten Abgleich. **Kommentare von Gästen** bleiben in Meine Touren. Mit einem älteren Meine Touren (vor 3.94.0) werden keine Kommentare abgeglichen, und es wird nichts gelöscht.
* **Von selbst abgleichen** (2.42.0): Bei eingeschalteter Zusammenarbeit gibt es unter **Mehr → Einstellungen → Zusammenarbeit** den Schalter **Fotos und Kommentare automatisch abgleichen** (Vorgabe: an). Beim Öffnen der App gleicht sie dann **neue Fotos in beide Richtungen** und die Kommentare ab – **nur im WLAN**, höchstens **alle 6 Stunden**, nicht während einer Aufzeichnung, **höchstens 60 MB Fotos je Lauf** (der Rest folgt beim nächsten Mal), **nie Videos und nie Notizen** (die gleichst du wie bisher von Hand ab). Schon vorhandene Fotos werden nicht doppelt angelegt; in Meine Touren gelöschte oder ausgeblendete Fotos kommen nicht ins Tagebuch. Beim **ersten Mal fragt die App einmal**, was ansteht („Abgleichen“ oder „Nicht automatisch“). Fortschritt und **Abbrechen** gibt es wie beim Abgleich von Hand. Was abgeglichen wurde, steht in **Zuletzt abgeglichen** unter dem Schalter. Ist die Zusammenarbeit oder der Schalter aus, passiert nichts und es geht kein Netzaufruf nach Meine Touren.

Der Abgleich läuft auch bei gesperrtem Bildschirm weiter.

### Fotos gezielt senden (ab 2.64.0)

Mit **Fotos an Meine Touren senden …** schickst du **genau die Fotos, die du antippst**, an Meine Touren – nur in diese Richtung, ohne Notiz und ohne etwas zu holen. Diesen Weg gibt es nur, wenn die Zusammenarbeit eingeschaltet und die Verbindung mit Schreibrechten besteht.

* **An der Tour:** **Teilen & Export → Fotos an Meine Touren senden …** (steht, wenn die Tour mindestens ein Foto hat). Das Blatt zeigt die Fotos als Raster; antippen wählt aus, **Alle** und **Keine** helfen. **Nichts ist vorgewählt.** Rechts steht **n Fotos senden**, links **Abbrechen**.
* **Auf der Fotos-Seite:** **Auswählen** (Reiter Alle oder Ohne Tour), Fotos antippen, **Tag wählen**, **Alle** oder **Keine**, dann **An Meine Touren senden …**. Das Blatt zeigt die gewählten Fotos nach Touren geordnet; Fotos mehrerer Touren gehen in einem Zug. Danach endet der Auswahlmodus.

![Fotos an Meine Touren senden, an der Tour](handbuch/bilder/fotos-senden-tour.png)

![Auswählen auf der Fotos-Seite](handbuch/bilder/fotos-auswaehlen.png)

* **Nicht wählbar (ausgegraut):** Fotos, die **schon in Meine Touren** sind, die dort **gelöscht** wurden (sie kommen nicht wieder) und **Videos** (die gleichst du mit „Mit Meine Touren abgleichen …“ ab).
* **Foto ohne Tour:** nicht möglich. Das Blatt sagt „Nicht möglich: Diese Fotos gehören zu keiner Tour …“; ordne sie zuerst einer Tour zu.
* **Tour fehlt in Meine Touren:** Das Blatt bietet **Tour „…“ mitsenden** an (Vorgabe aus). Erst mit dem Schalter zählen die Fotos dieser Tour; beim Senden geht zuerst die Tour (wie bei „An Meine Touren senden …“), dann gehen die Fotos.

![Blatt von der Fotos-Seite](handbuch/bilder/fotos-senden-seite.png)

Vor dem Senden fragt die App nach („3 Fotos senden?“ mit Ziel, Konto und Größe), zeigt den Fortschritt mit **Abbrechen** und meldet „3 Fotos an Meine Touren gesendet“. Kommentare der gesendeten Fotos gehen mit; die Fotos werden auf 2200 Pixel verkleinert, und schon vorhandene werden nicht doppelt angelegt.

**Senden oder Abgleichen?** **Senden** schickt nur die gewählten Fotos in eine Richtung. **Abgleichen** vergleicht beide Seiten und überträgt alles Neue in beide Richtungen, auch Notizen. Beide benutzen denselben Übertragungsweg.

### Wanderführer aus Meine Touren

**Wanderführer → Menü ⋮ → Aus Meine Touren holen …** holt Bücher und Buchtouren aus dem Server (nur mit eingeschalteter Zusammenarbeit).

![Wanderführer mit Meine Touren](handbuch/bilder/fuehrer-mt.png)

![Mehr mit Meine Touren](handbuch/bilder/mehr-mt.png)

> **Was geprüft ist:** Der Abgleich mit Meine Touren ist im Browser-Test mit einem **nachgestellten Server** und mit Java-Prüfungen getestet, nicht gegen den echten Server und nicht auf einem Handy. Dasselbe gilt für **Fotos an Meine Touren senden …** (2.64.0). Probiere beides zuerst mit einer **Test-Tour** aus.

<a id="k11"></a>

## 11. Karte, Offline-Karten, 3D-Strecke und Flug

### Die Karte mit allen Touren

**Touren → Karte** (oder **Mehr → Karte**) zeigt alle Touren gemeinsam auf einer Karte, jede Strecke in der Farbe ihrer Sportart (oder in der festen **Streckenfarbe**, die du unter **Einstellungen → Karte und Planung** wählst). Ein Tipp auf eine Strecke öffnet die Tour.

![Karte mit allen Touren](handbuch/bilder/karte.png)

* **Jahr:** „Gesamte Zeit“ oder ein einzelnes Jahr.
* **Fotos zeigen:** blendet Fotos als runde Bilder an ihrem Ort ein; nahe Fotos werden gestapelt.
* **⬇ Offline-Karte:** übergibt den sichtbaren Ausschnitt an die Offline-Karten (siehe unten).
* **Chips** mit den Sportarten filtern die Strecken.
* **Alle Touren** passt den Ausschnitt so an, dass alle Strecken zu sehen sind; das Fadenkreuz **Mein Standort** zeigt dich auf der Karte; **＋ −** zoomen. Unten links steht die Zahl der gezeigten Touren, unten rechts die Quellenangabe der Karte.
* **Liste** wechselt zurück zur Tourenliste.

![Karte mit Fotos](handbuch/bilder/karte-fotos.png)

**Kartenquellen** (Einstellungen → Karte und Planung → **Kartenquelle**): **Straßenkarte (OpenStreetMap)**, **Wanderkarte (OpenTopoMap)** oder **Eigener Kartenserver** (Kachel-Adresse mit `{z}/{x}/{y}`, bei Bedarf mit Schlüssel). Die öffentlichen OpenStreetMap-Server sind für leichte, private Nutzung gedacht; bei intensivem Einsatz trage bitte einen eigenen Anbieter ein.

### Offline-Karten

Ohne Netz bleibt eine Karte normalerweise leer. Mit **Offline-Karten** lädst du vor der Tour einen Kartenausschnitt auf das Handy. Danach zeigen **Karte**, **Aufzeichnung** und **Tourseite** die Karte auch ohne Netz.

**Wo?** **Mehr → Offline-Karten**, **Einstellungen → Karte und Planung → Offline-Karten** oder auf der Karte **Offline-Karte** (mit dem Symbol Karte und Pfeil nach unten).

![Offline-Karten](handbuch/bilder/offline.png)

1. Oben steht, wie viel Platz die Offline-Karten belegen („Belegt: 15 MB von 400 MB“).
2. Wähle bei **Neuer Ausschnitt** zwischen **Kartenausschnitt** (du stellst auf der kleinen Karte den Ausschnitt ein) und **Um eine Tour** (du wählst eine Tour; geladen wird die Strecke mit etwa 2 km Rand, Rahmen und Strecke sind zu sehen).
3. Wähle das **Detail**: **Grob (bis 13)**, **Normal (bis 15)** – reicht für das Wandern und ist vorgewählt – oder **Fein (bis 16)**. Darunter steht die Schätzung „≈ 669 Kacheln, ≈ 16 MB“. Ist der Ausschnitt zu groß, steht dort der Grund und **Herunterladen** ist gesperrt.
4. Gib einen **Namen** an und lass **Nur über WLAN laden** eingeschaltet (Vorgabe), wenn du mobile Daten schonen willst.
5. **Herunterladen** fragt noch einmal nach (Umfang, Quelle, Zoomstufen). Das Laden läuft im Hintergrund mit einer Benachrichtigung („N von M Kacheln“); mit **Abbrechen** hörst du auf, schon geladene Kacheln bleiben.

![Ausschnitt um eine Tour](handbuch/bilder/offline-tour.png)

![Meine Offline-Karten](handbuch/bilder/offline-unten.png)

**Meine Offline-Karten** listet jeden Ausschnitt mit Namen, Zoomstufen, Kachelzahl, Größe und Datum; unvollständige sind markiert. **Aktualisieren** lädt fehlende und älter als eine Woche gespeicherte Kacheln nach, **Löschen** entfernt den Ausschnitt (Kacheln, die ein anderer Ausschnitt braucht, bleiben).

**Gesehene Kacheln:** Was du dir mit Netz ansiehst, merkt sich die App von selbst (Schalter **Gesehene Kacheln merken**, höchstens 7.500 Kacheln, etwa 150 MB; die ältesten fallen heraus; **Leeren** räumt auf). Das gilt auch für die Straßenkarte.

Gut zu wissen:

* **Offline gibt es nur die Wanderkarte (OpenTopoMap).** Die OpenStreetMap-Straßenkarte darf nach den Regeln ihres Betreibers nicht vorgeladen werden. Ohne Netz zeigt die Karte deshalb die gespeicherte Wanderkarte, wenn es eine für den Ort gibt.
* **Grenzen:** höchstens 2.000 Kacheln je Ausschnitt, Zoom bis 16, alle Offline-Karten zusammen höchstens 400 MB. Für einen eigenen Kartenserver gibt es kein Offline-Laden.
* Die App lädt schonend (höchstens 2 Anfragen gleichzeitig, mit Pausen).
* Startest du ohne Netz eine Aufzeichnung an einem Ort ohne Offline-Karte, steht unter der Karte „Keine Karte offline – Aufzeichnung läuft trotzdem“; die Aufzeichnung selbst braucht kein Netz.
* **Offline-Karten gehören nicht zur Sicherung**; du kannst sie jederzeit neu laden.
* **Symbol:** Offline-Karten tragen überall (Mehr, Einstellungen, Kartenansicht) ein eigenes Symbol, eine Karte mit Pfeil nach unten. Der einfache Pfeil nach unten bleibt dem Importieren vorbehalten.
* Liegt der ganze Ausschnitt eines Tour-PDFs in einer Offline-Karte, entsteht die Karte im PDF auch ohne Netz.

### 3D-Strecke

**Tour → Ansehen → 3D-Strecke über die Tour** (bis Version 2.50 hieß sie „3D-Flug“; der Name „3D-Flug“ gehört seit 2.51.0 der Seite **Flug** der Gleitschirmflüge, siehe unten): Die Kamera fliegt die Strecke über das Gelände ab (3D-Höhendaten; Straßen-, Wander- oder Satellitenkarte). Du stellst Tempo (0,5 bis 8-fach), Flughöhe, Neigung und Karte ein; die Auswahlfelder nennen ihren Namen („Flughöhe: mittel“, „Neigung: automatisch“, „Karte: Straßenkarte“, „Qualität: Flüssig“), springst mit dem Schieber an eine Stelle und kannst mit **Blick frei** (der Schalter heißt sonst **Blick folgt**) selbst drehen, kippen und zoomen. Oben stehen Strecke, Höhe, Aufstieg und Puls; Fotos tauchen auf, wenn du an ihnen vorbeifliegst. Der Pausenknopf heißt **Pause** und beim Anhalten **Abspielen** (am Ende **Nochmal**); gelb ist nur **Video erzeugen**, **Pause** und **Schnellaufnahme** sind dezent. Die Bedienelemente blenden sich beim Abspielen aus; ein Tipp auf die Karte bringt sie zurück. Die 3D-Strecke braucht Internet und ein Handy mit WebGL.

![3D-Strecke mit Blick folgt und Qualität](handbuch/bilder/strecke-3d.png)

* **Qualität:** Unter **Einstellungen → Karte und Planung → 3D-Strecke → Qualität** (bis 2.61 „Darstellung“) und in der 3D-Strecke selbst („Qualität: Flüssig“) wählst du **Flüssig (empfohlen)** (weniger Bildpunkte, einfacheres Gelände), **Normal** oder **Schön** (schärfer, mit Geländeschatten; braucht ein starkes Handy). Ruckelt die 3D-Strecke, schaltet die App selbst eine Stufe herunter.
* **Video erzeugen:** In der 3D-Strecke erzeugt **Video erzeugen** ein ruckelfreies Video, Bild für Bild gerechnet. Du wählst Auflösung (720p bis 4K), Format (quer, hoch, quadratisch), Dauer, Bilder je Sekunde, Qualität der Karte und Einblendungen; vor dem Start stehen geschätzte Dateigröße und Rechenzeit. Das Erzeugen dauert länger als das Video selbst; es läuft mit Benachrichtigung und lässt sich abbrechen. Das Ergebnis liegt als `Flug_<Tourname>_<Datum>.mp4` in Movies/Tourentagebuch (Galerie, ab Android 10). **Schnellaufnahme** filmt die Fahrt der Kamera in Echtzeit mit (schnell, kann ruckeln). Ton gibt es keinen.
* **Reiseflug:** Auf der Seite einer Reise oder eines Albums ([Kapitel 13](#k13)) fliegt die Kamera nacheinander über alle Touren.

> **Hinweis:** Laut den Versionsnotizen sind **Video erzeugen** und die Qualitätsstufen der 3D-Strecke auf dem Handy nur zum Teil geprüft, weil der Videokodierer vom Gerät abhängt. Probiere zuerst eine kurze Tour mit 1080p.

### Flug (Gleitschirm)

Für Touren mit der Sportart **Gleitschirm**, die **Zeit und Höhe** in der Strecke haben, zeigt die Tourseite unter den Kennzahlen die Zeile **Flug ansehen** (dasselbe steht im Blatt **Ansehen** als erster Punkt). Sonst bleibt die Tourseite, wie sie ist; bei anderen Sportarten oder ohne Zeit oder Höhe gibt es die Zeile nicht (die Seite selbst sagt dann ruhig, warum es keine Flugdaten gibt). Die Seite rechnet alles auf dem Handy aus der Strecke in voller Auflösung; alle Werte sind **Schätzungen aus den GPS-Daten**.

![Tourseite mit der Zeile „Flug ansehen“](handbuch/bilder/tour-flug.png)

![Seite „Flug“: Kennzahlen](handbuch/bilder/flug.png)

![3D-Flug mit Tempo und Kamera](handbuch/bilder/flug-3d.png)

![Pilotensicht](handbuch/bilder/flug-pilot.png)

![Höhenprofil und Flugdaten](handbuch/bilder/flug-profil.png)

![Thermiken](handbuch/bilder/flug-thermik.png)

![Streckenwertung und Wind](handbuch/bilder/flug-wertung.png)

* **Kennzahlen:** Flugdauer, Höchster Punkt, Aufstieg (Summe aller Höhengewinne), Strecke, Max. Steigen und Zahl der Thermiken.
* **3D-Flug:** Der Flug über dem Gelände. Mit **Kamera** wählst du **Umkreisen** (Vorgabe; **Höher** und **Flach** überhöhen das Gelände), **Verfolger**, **Pilotensicht** (der Blick geht in Flugrichtung; Ziehen schaut sich um, **Ansicht zurücksetzen** richtet ihn wieder nach vorn) oder **Kino** (die Kamera wechselt alle 9 Sekunden die Einstellung, ein Tipp aufs Bild springt zur nächsten; der Gleitschirm ist als Figur zu sehen). Mit **Karte** wechselst du zwischen Karte und Satellit. **Tempo** ist ein stufenloser Regler von **Echtzeit (1×)** bis **480×**; die **Schnellwahl** 15× · 60× · 240× rastet genau ein. Der Zeitregler und die Wiedergabetaste steuern die Zeit; die Anzeige oben im Bild nennt Zeit, Höhe, Steigen und, wo bekannt, die Höhe über Grund. **Vollbild** füllt den ganzen Bildschirm (ohne Status- und Navigationsleiste, Drehen bleibt möglich); die Bedienung liegt über dem Bild, ein Tipp aufs Bild blendet sie ein und aus, nach 4 Sekunden verschwindet sie von selbst; die Zurück-Taste beendet zuerst das Vollbild. Tempo, Kamera und Karte merkt sich die App.
* **Höhenprofil:** Die Höhe über der Zeit in Farben (Steigen ab +0,5 m/s, Gleiten, Sinken ab −2 m/s), die Thermiken sind hinterlegt. Antippen oder Ziehen setzt den Zeitzeiger und springt die 3D-Ansicht an die Stelle.
* **Flugdaten:** Start und Landung (Uhrzeit, Höhe, Ort), Flugdauer, höchster Punkt, Aufstieg, Strecke, Luftlinie, größte Entfernung vom Start, Steigen und Sinken, **Gleitzahl**, Geschwindigkeit, Anteile Kreisen, Gleiten und Hangflug, Zahl der Messpunkte.
* **Thermiken:** Jede Thermik mit Zeit, Höhengewinn, Steigen, Dauer, Kreisen, Drehrichtung und Ort; ein Tipp springt in der 3D-Ansicht zum Beginn der Thermik.
* **Streckenwertung und Wind (Schätzung)** (eingeklappt): freie Strecke, flaches und FAI-Dreieck mit Punkten nach den Faktoren von XContest, dazu der Wind, geschätzt aus dem Versatz der Thermikkreise. Das ist keine offizielle Wertung.

**Gelände und Internet:** Das Gelände braucht **WebGL** und **Höhenkacheln** (AWS Terrain Tiles) sowie Kartenkacheln. Die App lädt sie nur, wenn du die Seite **Flug** öffnest (innen höchstens 25 Höhen- und 144 Kartenkacheln, dazu die gröbere Umgebung mit höchstens 16 Höhen- und 64 Kartenkacheln und, dicht am Piloten, scharfe Bodenbilder aus je 16 Kacheln; höchstens 4 gleichzeitig; die Straßenkarte nie vorab), und merkt sie sich: Ein zweiter Besuch braucht für die Höhen kein Netz mehr. Satellitenkacheln (Esri) kommen erst, wenn du **Satellit** wählst. Geht das Gelände nicht (kein WebGL, Höhenserver nicht erreichbar, Flug über ein sehr großes Gebiet), zeigt die Seite die **einfache Ansicht** ohne Gelände mit einer Meldung, nie einen leeren Bildschirm; **Noch einmal versuchen** holt das Gelände nach. Kamera, Pilotensicht und Kino gibt es nur im Gelände.

**Standardname:** Ändert du die Sportart einer Tour mit **Sportart ändern …** auf der Tourseite und trägt sie noch ihren Standardnamen („Wandern am Mittag · 04.07.2026“), folgt der Name der neuen Sportart („Gleitschirmflug am Mittag · 04.07.2026“ – im Namen steht das Wort „Gleitschirmflug“ wie in Meine Touren, die Sportart selbst heißt weiter „Gleitschirm“); das Blatt meldet „Name angepasst: …“. Auch ein Name „Gleitschirm am Mittag · …“ aus Version 2.51.0 gilt noch als Standardname und wird bei einem Sportwechsel angepasst. Eigene Namen und Namen aus Komoot bleiben immer.

**Originalhöhen:** Kennzahlen, Höhenprofil, Thermiken, 3D-Flug und Steigen/Sinken der Seite **Flug** rechnen mit den **Höhen der Aufzeichnung** (Barometer oder GPS der Uhr), nicht mit Geländehöhen. Die Korrektur mit dem Geländemodell macht aus einem Flug einen Bodenverlauf; die gemessene Flughöhe ist die richtige. Wurde ein Flug früher mit dem Geländemodell korrigiert, nutzt die Seite trotzdem die gemerkten Originalhöhen (fehlen sie, gelten die vorhandenen Höhen). Höhen aus der Uhr (Zepp, Barometer) bleiben. In **Tour → Bearbeiten → Höhe korrigieren …** wird das Geländemodell bei Gleitschirmflügen nicht angeboten; **Originalhöhen wiederherstellen** gibt es nach einer früheren Korrektur weiterhin.

> **Hinweis:** Laut den Versionsnotizen ist die Flug-Seite bisher nur im Browser-Test mit nachgestellten Kacheln geprüft. Ob das Gelände auf deinem Handy flüssig läuft, wie sich die Pilotensicht anfühlt und ob die Höhenkacheln direkt geladen werden können, zeigt erst ein echter Flug auf dem Handy.

### Ski (Ski alpin)

Touren mit der Sportart **Ski alpin** zeigen auf der Tourseite die Zeile **Ski: Abfahrten ansehen** (auch im Blatt **Ansehen**). Die Seite zeigt im Kopf drei Kennzahlen (**Abfahrten**, **Abstieg**, **Höchste Geschwindigkeit**; Strecke, Dauer, Höchster Punkt und Ø Tempo stehen in der **Tagesbilanz** und auf der Tourseite), die **Tagesübersicht** im 3D-Gelände (Färben nach Geschwindigkeit, Gefälle oder Tageszeit; die Auswahl **Darstellung** des Geländes bietet **Schnee / Kartenbild**, das Kartenbild legt die Karte aufs Gelände), die **Zeitverteilung**, die **Abfahrten** und **Lifte** als Liste und die **Tagesbilanz**.

*Alle Bilder dieses Abschnitts zeigen einen erfundenen Skitag in einem erfundenen Skigebiet mit erfundenen Pistennamen.*

![Tourseite mit der Zeile „Ski: Abfahrten ansehen“](handbuch/bilder/ski-karte.png)

![Seite „Ski“: Kennzahlen und Tagesübersicht](handbuch/bilder/ski-uebersicht.png)

![Tagesübersicht im 3D-Gelände](handbuch/bilder/ski-3d.png)

* **Pistennamen aus OpenStreetMap:** Der Schalter **Pistennamen aus OpenStreetMap laden** (Vorgabe an) holt Namen, Farben der Pisten und die Art der Lifte von OpenStreetMap (Overpass). Gesendet wird nur das Rechteck um den Skitag, nichts über dich. Wo keine Piste sicher passt, bleibt es bei **Abfahrt 5** und **L1**; ohne Netz oder bei einem Ausfall gilt das auch. Das Ergebnis wird je Tour gespeichert (90 Tage, ohne Netz nutzbar, nicht in der Sicherung); **Neu laden** holt es frisch. Ist OpenStreetMap gerade überlastet, probiert die App mehrere Server nacheinander; klappt keiner, steht unter der Meldung die **Ursache** (zum Beispiel der Status des Servers), und **Neu laden** versucht es sofort noch einmal. Quelle: © OpenStreetMap-Mitwirkende.

![Schalter „Pistennamen aus OpenStreetMap laden“](handbuch/bilder/ski-schalter.png)

![Abfahrten mit Pistennamen und Pistenfarben](handbuch/bilder/ski-pisten.png)

![Wertekarte einer Abfahrt](handbuch/bilder/ski-wertekarte.png)

* **Zeitverteilung:** **Auf der Piste**, **Im Lift**, **Warten am Lift**, **Pausen**, bei Fußaufstiegen **Aufstieg zu Fuß** und **Übrige Zeit** als Balken mit Minuten und Prozent, darunter **Der Tag im Verlauf** (farbige Leiste von Beginn bis Ende der Aufzeichnung).

![Zeitverteilung des Skitags](handbuch/bilder/ski-zeit.png)

* **Als Bild teilen …:** Standbild der Tagesübersicht als PNG, **Hochformat 4:5** (1080 × 1350) oder **Quadrat 1:1** (1080 × 1080); **Bild speichern** (in die Galerie) oder **Teilen …**. **Video aufnehmen** (Kamerafahrt, einige Sekunden) erscheint nur, wenn die WebView es kann.

![Dialog „Als Bild teilen“](handbuch/bilder/ski-export.png)

### Tagesübersicht (Wandern, Rad und andere Touren)

Touren mit Spur, **Zeit und Höhe** (nicht Ski, nicht Gleitschirm) haben auf der Tourseite die Zeile **Tagesübersicht ansehen** (auch im Blatt **Ansehen**). Die Seite zeigt im Kopf drei Kennzahlen (**Etappen**, **Pausen**, **Höchste Geschwindigkeit**), die Tour im 3D-Gelände, die **Etappen** (getrennt durch Pausen ab 10 Minuten, Gipfel und Wendepunkte), das **Höhenprofil** und die eingeklappte **Tourbilanz** (dort stehen Strecke, Aufstieg, Abstieg, Dauer, Bewegungszeit, Höchster Punkt und **Ø Tempo**, die Strecke durch die Bewegungszeit).

*Die Bilder dieses Abschnitts zeigen eine erfundene Wanderung mit erfundenem Gelände.*

![Tourseite mit der Zeile „Tagesübersicht ansehen“](handbuch/bilder/wandern-karte.png)

![Seite „Tagesübersicht“: Kennzahlen](handbuch/bilder/wandern-uebersicht.png)

![Die Tour im 3D-Gelände im Sommerlook](handbuch/bilder/wandern-3d.png)

* **Färben nach:** Geschwindigkeit, Steigung, Höhe oder Tageszeit; die Wahl bleibt gemerkt. **Darstellung:** Sommer, Winter oder Kartenbild (die Karte als Bild auf dem Gelände; welche Karte, bestimmt die Kartenart Straße, Topografisch oder Satellit).
* Eine Etappe antippen (Liste oder Bild) zeigt ihre Werte; ein Finger dreht und neigt die Ansicht, zwei Finger zoomen, ein Doppeltipp setzt zurück.

![Etappen mit Pausen](handbuch/bilder/wandern-etappen.png)

![Höhenprofil, gefärbt nach Steigung](handbuch/bilder/wandern-profil.png)

<a id="k12"></a>

## 12. Fotos und Videos

Die App verbindet Fotos und Videos über die **Aufnahmezeit** mit den Touren. Fotos werden **verkleinert** (längste Seite höchstens 2.400 Pixel) in den privaten Speicher der App kopiert; deine **Originale bleiben unverändert**. Eine Tour, zu der Fotos gehören, zeigt in der Liste und auf Start eines davon als Bild (bevorzugt ohne erkannte Gesichter).

### Der Reiter „Fotos“

**Fotos** zeigt alle Fotos und Videos nach Tag gegliedert, mit den Reitern (Unterstrich wie in der Statistik) **Alle**, **Ohne Tour** und **Karte**. Oben stehen ▶ (**Diashow**, gemischt) und **＋** (**Fotos hinzufügen**). Ein Tipp öffnet das Vollbild. Mit eingeschalteter Zusammenarbeit steht rechts über dem Raster außerdem **Auswählen**, um Fotos gezielt an Meine Touren zu senden ([Kapitel 10](#k10)).

![Fotos](handbuch/bilder/fotos.png)

* **Ohne Tour:** Fotos, die zu keiner Tour passen. Dort ordnest du sie von Hand zu (im Vollbild ⓘ → **Tour wählen**).
* **Karte:** alle Fotos mit Ort auf einer Karte.

![Fotos auf der Karte](handbuch/bilder/fotos-karte.png)

### Fotos hinzufügen

Auf **＋** (Reiter Fotos, auf der Tourseite oder unter **Mehr → Foto-Quellen → Fotos hinzufügen**) wählst du den Weg:

![Fotos hinzufügen](handbuch/bilder/fotoquellen-hinzu.png)

| Weg | Was passiert |
| --- | --- |
| **Aus der Galerie wählen** | du wählst einzelne Fotos aus |
| **Passende Fotos zu allen Touren finden** (an einer Tour: **Passende Fotos automatisch finden**) | die App durchsucht die Galerie nach Fotos, deren Aufnahmezeit zu einer Tour passt |
| **Ordner auf dem Handy** | ein Ordner (zum Beispiel Kamera-Ordner, Syncthing, Cloud-Ordner); die App merkt sich den Ordner, **Gemerkte Ordner jetzt importieren** holt später Neues |
| **Vom Rechner im WLAN** | das Handy zeigt eine Adresse (`http://192.168.…`); du öffnest sie im Browser von Mac oder PC im selben WLAN und ziehst Fotos auf die Seite. Der Empfang läuft nur, solange das Fenster offen ist; die Adresse enthält ein zufälliges Kennwort; die Übertragung ist nicht verschlüsselt – nur im eigenen WLAN nutzen; bis 120 MB je Datei |
| **Netzwerkfreigabe (SMB)** | NAS, Fritz!Box, Windows-Freigabe |
| **Nextcloud / WebDAV** | Fotos von deinem Server |

Der Schalter **Schon vorhandene Fotos überspringen** (Vorgabe an) verhindert doppelte Fotos: Als vorhanden gilt ein Foto bei gleicher Kennung, gleichem **Abdruck** (dasselbe Original, auch wenn ein Rechner es verkleinert hat) oder gleichem Namen mit gleicher Aufnahmezeit und Größe. Die Meldung nennt, wie viele übersprungen wurden.

Fotos auf dem Handy, die du mit der Kamera-App aufgenommen hast, braucht die App nur zu **lesen**; sie fragt dafür einmal nach der Berechtigung für Fotos und deren Aufnahmeort ([Kapitel 18](#k18)).

![Foto-Quellen](handbuch/bilder/fotoquellen.png)

### Zuordnung zu Touren und Orte

* Ein Foto kommt zur Tour, in deren Zeitraum seine Aufnahmezeit liegt; das **Zeitfenster um die Tour** (Einstellungen → Aufzeichnung, Fotos und Videos → **Fotos**) legt fest, wie viele Minuten davor und danach noch zählen. **Alle Fotos neu zuordnen** wendet es auf alle Fotos an.
* Der **Ort** eines Fotos kommt aus dem Foto selbst oder wird aus der Aufnahmezeit und der Spur berechnet („aus der Tour berechnet“).
* **Orte der Fotos aus der Tour ergänzen …** (Tour → Bearbeiten): Für Fotos ohne eigenen Ort berechnet die App den Ort aus der Aufnahmezeit. Ging die Kamera-Uhr falsch, gleichst du sie mit der **Uhrzeit-Verschiebung** aus („− 1 Stunde“, „+ 1 Stunde“ oder Stunden und Minuten). Eine **Vorschau** zeigt am Beispielfoto, wo es liegen würde („Foto 1 liegt dann bei km 3,2 (09:41 Uhr)“). Übernommen wird erst nach einer Rückfrage; **Rückgängig** stellt den alten Zustand her.

### Personen auf Fotos

Wo es auf Personen ankommt (Auswahl für das **Komoot-Paket**, Titelfoto der Kacheln, Startseite, Jahresrückblick, PDF, **Tour als Bild**), sucht das Handy **Gesichter** auf den Fotos – nur auf dem Gerät, nichts geht ins Netz. Das Ergebnis ist immer ein **Vorschlag**, nie eine Sperre:

* Seit **2.39.0** sucht die App mit **Google ML Kit Face Detection**; das Modell steckt in der App, es wird nichts nachgeladen und nichts geht ins Netz. Sie prüft die gespeicherte Kopie des Fotos (lange Seite bis 2.400 Pixel): erst das ganze Bild, dann überlappende Ausschnitte für weiter entfernte Gesichter, bis zu acht Sekunden je Foto, im Hintergrund. Gesichter, die zu mehr als etwa 2 % der Bildbreite zu sehen sind, werden gefunden; Gruppen und Gesichter von der Seite (bis etwa 60 Grad Kopfdrehung) gehören dazu.
* **Gegen Falschtreffer** (Fels, Wolken, Laub) prüft die App jeden Treffer nach: Augen und Nase oder Mund müssen gefunden sein (im Profil genügt ein Auge), die Gesichtsform darf nicht zu schmal oder zu breit sein, das Gesicht muss mindestens 28 Pixel breit sein, der Kopf darf nicht stärker als 60 Grad zur Seite oder 45 Grad zur Schulter geneigt sein, und die Lage von Augen, Nase und Mund muss zur Gesichtsbox passen. Zu strenge Regeln würden echte Gesichter verwerfen: Ein kleines Gesicht im Gegenlicht oder mit Sonnenbrille fällt deshalb gelegentlich durch.
* **Nach dem Wechsel:** Fotos mit einem Ergebnis des alten Gesichtsfinders (Stand 2) werden einmal neu geprüft, auch frühere Treffer (viele davon waren Falschtreffer). Das passiert im Hintergrund, wenn die App die Fotos braucht (Komoot-Paket, Titelfoto), je Durchgang höchstens 120 Fotos. Deine Handwahl („Person markieren“, „Keine Person“) bleibt dabei unberührt.
* **Grenzen:** Gefunden werden Gesichter von vorn und leicht von der Seite. **Wanderer von hinten, mit Hut oder Sonnenbrille, im Gegenlicht oder ganz klein im Bild (unter etwa 2 % der Bildbreite) erkennt die Erkennung oft nicht.** Auf Geräten, auf denen ML Kit nicht läuft, meldet die Diagnose „Gesichtssuche auf diesem Gerät nicht möglich“; die Fotos behalten dann ihren bisherigen Stand und werden später wieder versucht. Ein fehlender Hinweis heißt darum nie „keine Person“ – sieh die Fotos selbst an.
* **Korrektur von Hand:** Im Komoot-Paket hat jede Kachel den Knopf **Person markieren** bzw. **Keine Person**. Deine Wahl gilt vor der Erkennung, wird von ihr nie überschrieben und wirkt auch auf **Alle ohne Personen wählen**, das Titelfoto und **Als Bild teilen**. Die Kachel nennt den Grund: „Gesicht erkannt – Rechte der Personen beachten“ bzw. „Von dir als Person markiert – Rechte der Personen beachten“.
* **Gesichtserkennung testen …** (**Mehr → Einstellungen → Über die App**): Tippe eines der letzten 36 Fotos an; die App prüft es vollständig und zeigt Kreise an den Fundstellen, die Zahl, die Breite und Kopfdrehung je Gesicht, ob das ganze Bild oder ein Ausschnitt getroffen hat, wie viele Treffer der Filter als unplausibel verworfen hat (und warum), die geprüfte Größe und die Zeit. So siehst du, was gefunden wird und was nicht.

### Vollbild, Details und Diashow

Im Vollbild blätterst du durch Wischen. Oben stehen die Nummer („1 / 17“), ▶ **Diashow**, ⓘ **Details** und ✕. ⓘ zeigt Name, Datum und Uhrzeit, den Ort (mit dem Zusatz „aus der Tour berechnet“, falls er berechnet wurde), die Tour (antippbar) und Aktionen: **Auf Karte**, **Tour wählen** (zuordnen) und **Löschen** (mit Rückfrage; die Originale in der Galerie bleiben).

![Vollbild](handbuch/bilder/foto-vollbild.png)

**Diashow:** Die Fotos laufen im Vollbild mit weicher Überblendung und langsamem Zoom, unten stehen Tour und Zeit. Wischen oder links/rechts tippen blättert; ein Tipp in die Mitte zeigt Pause, Tempo (3, 6, 10, 15 Sekunden) und Schließen. Du startest sie im Reiter Fotos, in einer Tour und in Reisen und Alben.

**Auf Fernseher streamen (seit 2.36.0):** Hat dein Handy Google Play Services, steht in der Diashow der Knopf **Auf Fernseher streamen** (ein Fernseher-Symbol, auf schmalen Handys in einer zweiten Zeile unter **Schließen**). Handy und Fernseher (Chromecast oder Fernseher mit Google Cast) müssen **im selben WLAN** sein, nicht im Gast-WLAN. Tippe auf den Knopf, wähle den Fernseher, und die Diashow läuft auf beiden: Jedes Foto, das du auf dem Handy siehst, zeigt auch der Fernseher; Blättern, Pause und Tempo gelten für beide. Mit **Streamen beenden** (derselbe Knopf, gelbes Symbol) oder beim Schließen der Diashow endet die Verbindung. Die Fotos liegen auf dem Handy: Dafür öffnet die App nur während des Streamens einen kleinen Server in deinem Heimnetz. Er gibt ausschließlich das gezeigte Foto und einige seiner Nachbarn in der Diashow heraus (auch bei Tausenden Fotos), unter zufälligen Adressen, verkleinert (höchstens 2000 Pixel) und ohne Ort und Aufnahmedaten; nach dem Streamen sind die Adressen gesperrt. Videos werden nicht gestreamt. Meldet die App „Kein Heimnetz-WLAN gefunden“, verbinde das Handy mit dem WLAN des Fernsehers. Steht bei einer Fehlermeldung „(Code: …)“, nenne ihn bei Rückfragen; er steht auch im Protokoll (Zeilen „Cast: …“).

**Kommentar zum Foto (seit 2.41.0):** Unter dem Foto steht **Kommentar hinzufügen**; hat das Foto schon einen Kommentar, steht er dort (antippen zum Ändern). Du schreibst bis zu 500 Zeichen (der Zähler zeigt „12 / 500“) und tippst auf **Speichern**; **Löschen** fragt zurück. Beim Weiterblättern und Schließen speichert die App einen angefangenen Kommentar von selbst. Pro Foto gibt es einen Kommentar; ein früher in der Erzählung geschriebener Kommentar wurde übernommen, ebenso der Text von **Foto mit Text**. Er gehört zum Foto, die **Notiz** zur Tour. Der Kommentar steht in der Sicherung, und beim Aufräumen doppelter Fotos bleiben die Kommentare beider Fotos erhalten. Auch in der **Erzählung** (siehe unten) lässt er sich bearbeiten. **Panoramafotos** tragen ein kleines Panorama-Zeichen; breite Bilder lassen sich im Vollbild seitlich schieben.

### Doppelte Fotos aufräumen

**Mehr → Aufräumen → Doppelte Fotos prüfen** (oder an der Tour **Bearbeiten → Doppelte Fotos prüfen**) sucht gleiche Fotos und Videos. Je Gruppe stehen die Fotos nebeneinander (Vorschaubild, Zeit, Tour, Größe, Pixel, Quelle, „mit Ort / mit Notiz / Titelfoto“). Es sind drei Arten: **Gleiche Datei**, **Gleicher Name, gleiche Zeit und Größe** und **Gleiche Zeit, fast gleiches Bild – bitte vergleichen**. Vorgewählt zum Löschen ist das jeweils schwächere Foto; du kannst die Auswahl je Foto ändern, eines je Gruppe bleibt immer. **Gelöscht wird nur nach Rückfrage**; vorher gehen Ort, Tour, Notiz, Kommentare und Titelfoto-Wahl auf das behaltene Foto über. Originale in Galerie und Ordnern bleiben unberührt. Nicht erkannt werden bearbeitete, gedrehte oder zugeschnittene Fotos.

### Videos

* Videos stehen zwischen den Fotos (Vorschaubild mit Abspiel-Symbol und Dauer). Ein Tipp öffnet den **Vollbild-Player** der App; **Zurück** oder ✕ schließt ihn. Kann er ein Video nicht abspielen, steht der Grund da, und die App bietet **In Video-App öffnen** und bei HEVC **Jetzt umwandeln** an.
* In **ⓘ Details** eines Videos stehen **Abspielen**, **In Video-App öffnen**, **Umwandeln (HEVC → H.264)**, **Zuschneiden** und **Löschen**.
* **Zuschneiden** ändert die Bild- und Tonspur nicht (ohne Neu-Kodierung): Du stellst Anfang und Ende ein; weil ein Video nur an einem Schlüsselbild beginnen kann, nimmt die App das letzte davor und sagt es („Schnitt bei 0:02,0 (nächstes Schlüsselbild davor)“). Du speicherst **als neues Video** (Vorgabe) oder ersetzt das Original (mit Rückfrage).
* **Aufgenommene Videos auch in der Galerie speichern** (Einstellungen → Aufzeichnung, Fotos und Videos → Videos, ab Android 10): legt eine Kopie in Movies/Tourentagebuch ab. **Vorhandene Videos in die Galerie kopieren** holt Älteres nach.
* **HEVC-Videos beim Aufnehmen automatisch umwandeln** und **Vorhandene Videos umwandeln** (unter **Mehr → Aufräumen**): Manche Handys nehmen in HEVC auf, das nicht jeder Player abspielt; in H.264 spielt es überall.

### Panorama

Beim Aufzeichnen öffnet **Panorama** die Kamera-App; den Modus „Panorama“ wählst du dort selbst. Zurück in der App fragt sie „Panorama übernehmen?“ (**Foto auswählen**, **Später**, **Nein**). Das gewählte Foto wird der Tour zugeordnet.

### Erzählung

**Tour → Ansehen → Erzählung** zeigt die Tour als **Zeitleiste**: Start, die Fotogruppen mit Uhrzeit und Abstand („09:55 · +10 Min.“) und das Ziel, dazu die Ortsnamen und eine Karte mit den Fotostandorten. Tippst du dort auf ein Foto, kannst du seinen **Kommentar** schreiben, ändern oder löschen (wie in der Vollbild-Ansicht); Fotos mit Kommentar tragen ein kleines Sprechblasen-Zeichen, der Text steht unter der Fotogruppe.

![Erzählung](handbuch/bilder/erzaehlung.png)

<a id="k13"></a>

## 13. Schlagwörter, Alben, Reisen und Mehrtagestouren

**Mehr → Reisen & Alben** hat zwei Reiter (Unterstrich wie in der Statistik; ein Pillen-Umschalter dient nur noch für Auswahlen wie Beste / Beste drei, Format oder Zeitraum).

### Reisen

Als **Reise** gelten Touren, die **mehr als 60 km von deinem Zuhause** entfernt liegen, an **mindestens 4 Tagen**; bis 7 Tage Pause im gleichen Gebiet gehören dazu. Dein Zuhause erkennt die App aus deinen Touren, oder du trägst den **Heimatort** unter **Einstellungen → Persönliches und Startseite** ein. Reisen heißen nach ihren Regionen und der Jahreszeit („La Gomera Herbst 2026“); du kannst den Namen ändern (Stift auf der Reiseseite).

![Reisen](handbuch/bilder/reisen.png)

**Mehrtagestouren** erkennt die App an Namen wie „… Tag 3“ oder „… Etappe 2“. Mit **Erkennung anpassen** stellst du die Mindestzahl Tage einer Reise ein; **Standard wiederherstellen** setzt zurück.

Die **Reiseseite** zeigt Karte, Zeitraum und Zahlen (Touren, Tage, Strecke, Aufstieg, Dauer, Fotos), **Reiseflug**, **Diashow** (wenn es Fotos gibt) und die Touren der Reise. Mit **Zeitraum ändern …** korrigierst du Anfang und Ende, **Ausblenden** blendet die Reise aus (unter „Ausgeblendete Reisen“ holst du sie zurück), **Als Album speichern …** macht aus ihr ein Album mit einem Schlagwort.

![Reiseseite](handbuch/bilder/reise.png)

![Reiseseite, weiter unten](handbuch/bilder/reise-unten.png)

### Schlagwörter und Alben

Ein **Schlagwort** ist ein Stichwort an einer Tour. **Tour → Bearbeiten → Schlagwörter & Alben …** setzt und entfernt Schlagwörter (zum Beispiel „Urlaub Südtirol 2026“). **Alle Touren mit demselben Schlagwort bilden ein Album.** Der Reiter **Alben** listet sie mit Titelbild, Zahl der Touren, Strecke und Zeitraum; ein Album hat wie eine Reise eine Seite mit Karte, Zahlen, **Reiseflug** und **Diashow**. Die Schlagwörter stehen auch als Chips auf der Tourseite.

![Alben](handbuch/bilder/alben.png)

<a id="k14"></a>

## 14. Statistik und Auswertungen

**Mehr → Statistik.** Oben wählst du das **Jahr** („Gesamte Zeit“ oder ein Jahr) und die **Sportart** (Chips). Vier Reiter wechseln die Sicht, alle vier passen ohne Wischen auf den Bildschirm: **Übersicht**, **Bestwerte**, **Auswertung**, **Kalender**. Bis 2.43.0 waren es sieben; **Vergleich** und **Ziele** sind jetzt Abschnitte unter der Übersicht, **Fitness** ein Abschnitt der Auswertung. Die alten Adressen funktionieren weiter und springen zum richtigen Reiter und Abschnitt.

| Bis 2.43.0 | Seit 2.44.0 |
| --- | --- |
| Reiter **Vergleich** | **Übersicht** → Abschnitt **Vergleich zweier Jahre** |
| Reiter **Ziele** (auch „Ziele ändern“ auf Start) | **Übersicht** → Abschnitt **Ziele** |
| Reiter **Fitness** | **Auswertung** → Abschnitt **Fitness-Einordnung** (am Ende) |
| **Mehr → Jahresrückblick** | Knopf **Jahresrückblick** oben in der **Übersicht**, neben der Jahresauswahl (im Dezember und Januar weiter auch auf Start) |
| Reiter Bestwerte, Auswertung, Kalender | unverändert |

![Statistik: Übersicht](handbuch/bilder/statistik.png)

### Übersicht

Oben stehen **Jahr** und der Knopf **Jahresrückblick** (öffnet den Rückblick des gewählten Jahres, bei „Gesamte Zeit“ den vorgeschlagenen). Dann Strecke, Aufstieg, Zahl der Touren, Dauer, **aktive Tage** und die mittlere Strecke je Tour; **Strecke je Monat** als Säulen; **Sportarten** als Balken. Gibt es Pulsdaten, stehen darunter **Puls**, **Zonen** und die Touren mit dem höchsten Durchschnittspuls. Darunter folgen die Abschnitte **Vergleich zweier Jahre** und **Ziele** (beide unabhängig vom Zeitraum oben; der Vergleich beachtet die Sportart).

![Statistik, weiter unten](handbuch/bilder/statistik-unten.png)

### Bestwerte

Bestwerte (**Längste Strecke**, **Größter Aufstieg**, **Längste Dauer**, **Höchster Punkt**, **Stärkster Monat**); die Wahl **Beste** / **Beste drei** zeigt auch Platz 2 und 3. Dazu die **Wochen-Serie** (aktuelle Serie, Bestwert, Wochen mit Tour – eine Woche zählt, wenn sie mindestens eine Tour enthält), **Zeiträume** (bester Tag, beste Woche, meiste Touren in einem Jahr, stärkstes Jahr, längste Serie in Tagen) und **Bestwerte je Sportart**. Das Tempo zählt nur aus der Bewegungszeit. Unter der Wochen-Serie stehen die **Lieblingsstrecken**: die zehn meistgemachten Strecken (gleiche Strecke, auch in Gegenrichtung) mit „5-mal gemacht · 47,3 km gesamt“, dem ersten und letzten Mal und – wenn alle Läufe dieselbe Sportart haben und mindestens zwei eine Dauer – der **Kürzesten Dauer**. Ein Tipp öffnet dasselbe Blatt wie auf der Tourseite ([Strecken und Wiederholungen](#strecken)). Zeitraum und Sportart der Statistik gelten; „Lieblingsstrecken“ sind nicht die Lieblingstouren (die mit Stern). Ohne Treffer steht dort: „Noch keine Strecke mehrfach gemacht. Sobald du eine Strecke zum zweiten Mal gehst oder fährst, erscheint sie hier.“

![Bestwerte](handbuch/bilder/statistik-bestwerte.png)

![Bestwerte je Sportart](handbuch/bilder/statistik-bestwerte2.png)

![Lieblingsstrecken](handbuch/bilder/statistik-lieblinge.png)

### Übersicht: Vergleich zweier Jahre

Vergleicht zwei Jahre („2026 gegen 2025“, beide wählbar) nach **Strecke**, **Aufstieg**, **Dauer** oder **Touren**: eine große Differenz („+50 % Strecke“), die Summen und ein Liniendiagramm je Monat, aufsummiert (gewähltes Jahr durchgezogen, Vergleichsjahr gestrichelt). Ist eines der Jahre das laufende, wird das andere bis zum gleichen Kalendertag gezählt.

![Vergleich](handbuch/bilder/statistik-vergleich.png)

### Auswertung

* **Statistik nach Sportart:** Touren, Kilometer, Aufstieg, mittlere Strecke und Bewegungszeit je Sportart.
* **Leistung über die Jahre:** für Sportarten mit mindestens 2 Touren je Jahr das mittlere Tempo und den Aufstieg je Stunde.
* **Neuland:** der Anteil der Strecke, der auf keiner früheren Tour lag (Raster von rund 200 m); **Berechnen** startet die Rechnung.
* **Wetter:** Temperatur und Niederschlag am Tourtag (aus Open-Meteo, braucht Internet; wird einmal geladen, Knopf **Wetter holen**).

![Auswertung](handbuch/bilder/statistik-auswertung.png)

![Auswertung, weiter unten](handbuch/bilder/statistik-auswertung2.png)

### Übersicht: Ziele

Im Abschnitt **Ziele** (auch über „Ziele ändern“ auf Start) legst du mit **Ziel hinzufügen** **Jahresziele** und **Wochenziele** fest: Messgröße (Strecke, Meter Aufstieg, Stunden oder Touren), Zielwert, Zeitraum und Sportart (oder „Alle Sportarten“). Der Balken zeigt den Stand, ein Strich zeigt, wo du heute stehen müsstest („Im Soll“, „Knapp“, „Ziel erreicht“); die Prognose zum Jahresende gibt es ab dem 14. Tag des Jahres. Ein Ziel gilt für die gewählte Sportart – nicht für ähnliche. Die Ziele erscheinen auch auf **Start**.

![Ziele](handbuch/bilder/statistik-ziele.png)

### Auswertung: Fitness-Einordnung

Am Ende der **Auswertung** steht die **Fitness-Einordnung**; sie vergleicht deine letzten 12 Wochen mit dem, was für dein Alter üblich und empfohlen ist (**Umfang**, **Regelmäßigkeit**, **Intensität**, zusammen „51 von 100“, mit Trend). Dafür braucht die App dein **Geburtsjahr** (nur das Jahr; es bleibt auf dem Handy und kommt in keine Diashow und keinen Export) und für die Intensität deinen **Maximalpuls**. **So wird gerechnet** klappt die Erklärung auf. Es ist eine Orientierung, **keine medizinische Aussage**. Auf Start erscheint sie nur, wenn du sie unter **Persönliches und Startseite** einschaltest.

![Fitness](handbuch/bilder/statistik-fitness.png)

### Kalender

Ein Jahreskalender: Jeder Tag mit Tour ist eingefärbt – je dunkler, desto weiter. Ein Tipp auf einen Tag zeigt die Touren.

![Kalender](handbuch/bilder/statistik-kalender.png)

### Statistik-Gruppen und Favoriten-Sportarten

Jede Sportart steht in der Statistik für sich. Unter **Einstellungen → Sportarten → Statistik-Gruppen** fasst du Sportarten selbst zusammen (zum Beispiel „Wandern (gesamt)“ aus Wandern, Bergsteigen und Schneeschuhwandern); die Touren behalten ihre Sportart ([Kapitel 17](#k17)).

### Jahresrückblick

**Mehr → Statistik → Übersicht → Jahresrückblick** (im Dezember und Januar auch groß auf Start, die Adresse `#/jahr` bleibt) zeigt dein Tourenjahr: Strecke, Touren, Aufstieg, Dauer und aktive Tage, den Vergleich **Gegenüber** dem Vorjahr, den Anteil je Sportart, **Höhepunkte** (längste Tour, höchster Punkt, längste Serie, aktivster Monat, schönste Tour nach deinen Sternen), **Monate im Vergleich** und die Fotos des Jahres. Oben wählst du das Jahr. Unten kannst du das Jahr **Als Bild teilen** (ohne Tournamen und Orte) oder **Als PDF exportieren** ([Kapitel 15](#k15)).

![Jahresrückblick](handbuch/bilder/jahr.png)

![Höhepunkte und Monate](handbuch/bilder/jahr2.png)

![Fotos und Teilen](handbuch/bilder/jahr3.png)

<a id="k15"></a>

## 15. Teilen und Exportieren

Alle Wege, Daten aus der App herauszubringen, sind **ausdrücklich** und **ohne Konto**: Es wird nichts automatisch irgendwohin gesendet.

| Was | Wo | Ergebnis |
| --- | --- | --- |
| **Tour als PDF** | Tour → Teilen & Export → **Als PDF exportieren** | A4-Seite mit Titel, Kennzahlen, Karte, Höhenprofil, Notiz, Sternen und bis zu 9 Fotos (bei viel Text oder vielen Fotos zwei Seiten); gespeichert in Download/Tourentagebuch, dann **Teilen …** oder **Fertig** |
| **Tour als Bild** | Tour → Teilen & Export → **Als Bild teilen …** | Bildkarte mit Karte, Profil und bis zu drei Fotos; **Hochformat** (1080 × 1350) oder **Quadrat** (1080 × 1080), **Fotos einbeziehen**; **Teilen …** und – ab Android 10 – **In Galerie speichern** (Pictures/Tourentagebuch) |
| **Zusammenfassung** | Tour → Teilen & Export → **Zusammenfassung teilen** | Name, Datum, Strecke, Aufstieg und Dauer als Text |
| **GPX-Datei** | Tour → Teilen & Export → **Als GPX exportieren** (auch in der Planung) | Strecke als GPX-Datei |
| **Komoot-Paket** | Tour → Teilen & Export → **Komoot-Paket …** | ZIP-Datei zum Selbst-Hochladen bei Komoot (Strecke mit Pins, auf Wunsch **Notiz** und ausgewählte **Fotos**, Anleitung); „Alle ohne Personen wählen“ und „Person markieren“ / „Keine Person“ je Foto, **Ort im Foto behalten** (Vorgabe aus), höchstens 60 Fotos. Es wird nichts an Komoot gesendet. Zu den Rechten: Nimm nur Fotos, die du selbst gemacht hast |
| **Jahr als Bild** | Jahresrückblick → **Als Bild teilen** | Karte mit den wichtigsten Zahlen, ohne Tournamen und Orte |
| **Jahr als PDF** | Jahresrückblick → **Als PDF exportieren** | Deckblatt mit den Zahlen, dann eine Zeile je Tour; mit **Mit Foto je Tour** (Vorgabe aus) ein kleines Bild je Tour |
| **Wanderführer** | Wanderführer → **Wanderführer exportieren** | Datei mit Büchern und Buchtouren ([Kapitel 9](#k9)) |
| **3D-Strecke als Video** | 3D-Strecke → **Video erzeugen** | MP4 in Movies/Tourentagebuch ([Kapitel 11](#k11)) |
| **Sicherung** | Einstellungen → Sicherung | ([Kapitel 16](#k16)) |

![Tour als Bild teilen](handbuch/bilder/tour-bild.png)

![PDF exportiert](handbuch/bilder/tour-pdf.png)

![Komoot-Paket](handbuch/bilder/komoot-paket.png)

Die **Karte im PDF und im Bild** kommt zuerst aus gespeicherten Offline-Kacheln, sonst von OpenStreetMap (mit Quellenangabe im Bild). Ohne Netz steht die Strecke auf ruhigem Grund. Der Schalter **Karte im PDF (braucht Internet)** unter **Einstellungen → Karte und Planung** schaltet das ab; dann steht eine Streckenskizze im PDF.

Für **Kartenausschnitte** gilt wie überall die Quellenangabe: © OpenStreetMap-Mitwirkende; Wanderkarte: © OpenStreetMap-Mitwirkende, SRTM | © OpenTopoMap (CC-BY-SA).

<a id="k16"></a>

## 16. Sicherung und Wiederherstellung

Alle deine Daten liegen **nur auf dem Handy**. Geht es verloren oder wird die App deinstalliert, sind sie weg – wenn du keine **Sicherung** hast. Es gibt zwei getrennte Sicherungen:

| Sicherung | Inhalt | Datei |
| --- | --- | --- |
| **Touren und Einstellungen** | Touren, Strecken, Einträge der Fotos und Videos (Zeit, Ort, Tour, Kommentare), Notizen, Pins, Ziele, Planungen mit Notizen und Links, Ordner, Wanderführer (Bücher, Strecken, Titelbilder), Statistik-Gruppen, Favoriten-Sportarten, Namen von Reisen und Einstellungen wie Geburtsjahr und Startseite | eine Datei `.mtl` |
| **Fotos und Videos** | die Foto- und Videodateien selbst mit Vorschaubildern | eine oder mehrere ZIP-Dateien |

**Nicht** in der Sicherung sind: Zugangsdaten und Anmeldungen (Komoot, Strava, Zepp, Meine Touren, SMB, WebDAV), **Offline-Karten**, Zwischenspeicher und Einstellungen, die zu diesem Handy gehören (automatische Sicherung, Zusammenarbeit mit Meine Touren, Qualität der 3D-Strecke, Tempo, Kamera und Karte der Flug-Seite).

**Wo?** **Mehr → Einstellungen → Sicherung.**

![Einstellungen: Sicherung](handbuch/bilder/einstellungen-sicherung.png)

### Touren und Einstellungen sichern

1. **Sicherung speichern:** Die App schreibt die `.mtl`-Datei in den Ordner **Download/Tourentagebuch** (die Meldung nennt den Speicherort). Kopiere sie anschließend **außerhalb des Handys** (Computer, Speicherkarte, Cloud deiner Wahl).
2. **Erinnerung:** Unter „Erinnern, wenn die letzte Sicherung älter ist als“ stellst du **7 Tage**, **14 Tage** (Vorgabe), **30 Tage** oder **Aus** ein. Der Hinweis auf **Start** („Sicherung fällig“, „Letzte Sicherung vor 20 Tagen“) kommt ruhig, ohne Benachrichtigung, und zeigt höchstens eine Zeile; **Später** gibt sieben Tage Ruhe.
3. **Automatisch in Ordner sichern** (Schalter, Vorgabe aus): Beim Öffnen der App legt sie höchstens einmal am Tag eine neue `.mtl` im gewählten Sicherungsordner ab. Die letzten 5 bleiben, ältere automatische Sicherungen löscht die App; andere Dateien im Ordner fasst sie nicht an. Fotos und Videos werden nie automatisch gesichert.

### Sicherung wiederherstellen

**Sicherung wiederherstellen** (bis 2.58.1 „Sicherung einspielen“) wählt eine `.mtl`-Datei. Die App nennt vorher, wie viele Touren und Foto-Einträge hinzukommen („Sicherung wiederherstellen?“, Hauptaktion **Wiederherstellen**, danach „Sicherung wiederhergestellt“), und fügt sie **hinzu**: **Vorhandene Daten bleiben erhalten.** Ältere Sicherungen aus früheren Versionen lassen sich weiter wiederherstellen. Danach prüft die App, ob dabei mögliche doppelte Touren entstanden sind.

### Fotos und Videos sichern

![Fotos und Videos sichern](handbuch/bilder/einstellungen-sicherung2.png)

1. Beim ersten **Sichern** wählst du einmal einen **Ordner** (am besten Speicherkarte, USB-Stick oder einen Ordner, den du danach auf den Computer kopierst). Die App merkt sich das; neue Berechtigungen braucht sie nicht. **Ordner ändern** wählt einen anderen.
2. Die App schreibt eine normale **ZIP-Datei** „Medien_<Datum>.zip“. Jeder Entpacker öffnet sie.
3. **Nur Neues:** Beim nächsten Mal kommt nur, was neu oder geändert ist, in eine **weitere** Datei („Medien_<Datum>.zip“). **Bewahre alle Dateien auf.**
4. Wird eine Sicherung größer als 1,5 GB, teilt die App sie in Teile („…_Teil1.zip“, „…_Teil2.zip“); jeder Teil ist für sich vollständig.
5. Ein Fenster zeigt den Fortschritt („Teil 1 von 2 · 300 MB von 1,2 GB · 25 %“); die Arbeit läuft mit einer Benachrichtigung im Hintergrund und lässt sich **abbrechen** (fertige Teile bleiben gültig).

Darüber steht, wie viele Dateien es gibt und wie viele neu sind („15 Dateien · 38 MB · 4 neue Dateien seit der letzten Medien-Sicherung“), und wann zuletzt gesichert wurde.

### Auf einem neuen Handy

1. App installieren ([Kapitel 2](#k2)).
2. **Sicherung wiederherstellen** (die `.mtl`-Datei).
3. **Wiederherstellen** bei „Fotos und Videos sichern“: eine oder **mehrere** Medien-Dateien wählen. Fotos und Videos, die es schon gibt, bleiben unverändert; fehlende Vorschaubilder entstehen neu. (Die umgekehrte Reihenfolge geht auch.)
4. Anmeldungen (Komoot, Zepp, Meine Touren …) richtest du neu ein, die **Offline-Karten** lädst du neu.

> **Tipp:** Sichere vor jedem **Update** und bevor du die App deinstallierst. Beim Deinstallieren gehen alle Daten der App verloren.

> **Was geprüft ist:** Die Sicherung der Fotos und Videos in ZIP-Dateien (Teilung, Abbruch, Wiederherstellen) ist laut Versionsnotizen im Test mit echten Dateien und im Browser-Test geprüft, aber bisher **nicht auf jedem Handy**. Wie gut ein Cloud-Ordner als Sicherungsordner funktioniert, hängt vom Anbieter ab; am sichersten sind interner Speicher, Speicherkarte oder USB-Stick.

### Alle Daten löschen

**Mehr → Einstellungen → Sicherung → Alle Daten löschen** (die letzte Karte der Seite; bis 2.61 unter „Über die App“) entfernt Touren, Strecken und Foto-Einträge unwiderruflich von diesem Handy. Mach vorher eine Sicherung.

<a id="k17"></a>

## 17. Einstellungen im Überblick

**Mehr → Einstellungen** hat sieben Bereiche. Die Zurück-Taste führt immer genau eine Ebene hoch.

![Einstellungen](handbuch/bilder/einstellungen.png)

| Bereich | Inhalt |
| --- | --- |
| **Zusammenarbeit** | Schalter **Mit Meine Touren zusammenarbeiten** ([Kapitel 10](#k10)) |
| **Sportarten** | **Katalog**, **Favoriten-Sportarten**, **Statistik-Gruppen** |
| **Karte und Planung** | Streckenfarbe, Kartenquelle, Offline-Karten, Karte im Tour-PDF, 3D-Strecke, Routing |
| **Aufzeichnung, Fotos und Videos** | Akku, Foto-Zeitfenster, Videos |
| **Persönliches und Startseite** | Heimatort, Puls und Fitness, Bausteine der Startseite |
| **Sicherung** | Sichern, Wiederherstellen, Alle Daten löschen ([Kapitel 16](#k16)) |
| **Über die App** | Updates, Version und Lizenzen, Protokoll, Entwicklermodus |

### Sportarten

Die App kennt **29 Sportarten in 5 Kategorien** (Zu Fuß, Rad, Winter, Wasser, Outdoor und Sonstige), jede mit Symbol und Kartenfarbe. Jede Tour hat genau eine Sportart.

![Katalog](handbuch/bilder/einstellungen-katalog.png)

* **Favoriten-Sportarten:** Welche Sportarten bei **Aufzeichnen** als Knöpfe stehen, in welcher Reihenfolge (höchstens 12). Mit den Pfeilen verschiebst du, mit ✕ nimmst du heraus; **Sportarten auswählen** fügt hinzu; **Standard wiederherstellen** setzt zurück (Wandern, Laufen, Radtour, Skitour, Mountainbike).
* **Statistik-Gruppen:** Jede Sportart steht in der Statistik für sich. Hier fasst du Sportarten zu einer Gruppe zusammen (**Statistik-Gruppe hinzufügen**) oder nimmst einen Vorschlag („Wandern (gesamt)“, „Alle Rad-Arten“, „Alle Ski-Arten“). Die Touren behalten ihre Sportart; nur die Statistik, die Ziele und die Chips zeigen die Gruppe.

![Favoriten-Sportarten](handbuch/bilder/einstellungen-favoriten.png)

![Statistik-Gruppen](handbuch/bilder/einstellungen-gruppen.png)

### Karte und Planung

* **Streckenfarbe:** **Nach Sportart** (Vorgabe) oder eine feste Farbe (Rot, Orange, Gelb, Grün, Blau, Violett, Pink, Schwarz).
* **Kartenquelle:** Straßenkarte (OpenStreetMap), Wanderkarte (OpenTopoMap) oder **Eigener Kartenserver** (Kachel-Adresse und, falls nötig, Schlüssel).
* **Offline-Karten** ([Kapitel 11](#k11)).
* **Karte im Tour-PDF:** Schalter **Karte im PDF (braucht Internet)**.
* **3D-Strecke → Qualität:** **Flüssig (empfohlen)**, **Normal**, **Schön (braucht ein starkes Handy)**.
* **Routing:** **Routing-Server (BRouter)** (Vorgabe `https://brouter.de/brouter`) und **Profil überschreiben (optional)** für „Wegen folgen“ in der Planung.

![Karte](handbuch/bilder/einstellungen-karte.png)

![Karte im PDF, 3D-Strecke, Routing](handbuch/bilder/einstellungen-karte2.png)

### Aufzeichnung, Fotos und Videos

* **Aufzeichnung:** Erklärung zur Akku-Einschränkung und **Akku-Einstellungen öffnen** ([Kapitel 5](#k5)).
* **Fotos:** **Zeitfenster um die Tour** (wie weit Fotos vor und nach einer Tour noch dazugehören) und **Alle Fotos neu zuordnen**.
* **Videos:** **Längste Video-Aufnahme** (zum Beispiel 2 Minuten), **Aufgenommene Videos auch in der Galerie speichern**, **Vorhandene Videos in die Galerie kopieren**, **HEVC-Videos beim Aufnehmen automatisch umwandeln**.

![Aufzeichnung, Fotos und Videos](handbuch/bilder/einstellungen-aufzeichnung.png)

![Fotos und Videos](handbuch/bilder/einstellungen-aufzeichnung2.png)

### Persönliches und Startseite

* **Heimatort:** Gib einen Ort ein und tippe **Suchen** (Internet nötig); er dient als Kartenmitte der Planung, für Wetter und Vorschläge und als Zuhause für die Erkennung von Reisen. ✕ entfernt ihn.
* **Puls und Fitness:** **Maximalpuls (bpm)** – danach richten sich die fünf Pulszonen; ohne Angabe rechnet die App mit 190 bpm, und Pulswerte aus den importierten Dateien oder von Zepp gelten selbst. **Geburtsjahr** für die Fitness-Einordnung (nur das Jahr). Beides bleibt auf dem Handy und kommt in keine Diashow und keinen Export.
* **Startseite:** Schalter für **Dieses Jahr und Ziele**, **Wochen-Serie**, **Fitness-Einordnung**, **Letzter Skitag** (seit 2.58.0), **Letzte Touren**, **Jahresrückblick**, **Wanderführer**, **An diesem Tag** ([Kapitel 4](#k4)).

![Persönliches](handbuch/bilder/einstellungen-persoenlich.png)

![Startseite](handbuch/bilder/einstellungen-persoenlich2.png)

### Über die App

* **Updates:** Schalter **Auf neue Version prüfen** und **Jetzt prüfen** ([Kapitel 2](#k2)).
* **Version und Lizenzen:** Versionsnummer und die verwendeten Bibliotheken (Leaflet, fflate, OkHttp, smbj, MapLibre GL, Google ML Kit). **Protokoll** zeigt das Fehlerprotokoll der App; es bleibt auf dem Handy. **Gesichtserkennung testen …** prüft ein Foto und zeigt, was die Erkennung findet ([Kapitel 12](#k12)).
* **Entwicklermodus:** Schalter **Entwicklermodus einschalten** (Vorgabe aus). Eingeschaltet erscheint **Gerätecheck öffnen**; die Seite **Gerätecheck** zeigt unter **Messung** eine Messung von 3D-Grafik (WebGL), Bildrate, Gerät, Fehlern, Speicher und Verbindung mit Android-Angaben (Gerät, Android, WebView, Schriftgröße). **Ergebnis kopieren** gibt einen Text ohne Namen, Orte, Tournamen oder Adressen.

![Über die App](handbuch/bilder/einstellungen-app.png)

![Entwicklermodus eingeschaltet](handbuch/bilder/geraetecheck-einstellung.png)

![Gerätecheck mit Ergebnis (erfundene Messwerte)](handbuch/bilder/geraetecheck-ergebnis.png)

<a id="k18"></a>

## 18. Datenschutz und Berechtigungen

**Deine Daten gehören dir und bleiben auf deinem Handy.** Die App hat keine Werbung, keine Analyse- und keine Absturzmeldedienste, kein Konto und keinen eigenen Server, an den Daten gehen. Auch die automatische Sicherung durch Android (in die Google-Cloud) ist für die App ausgeschaltet.

### Berechtigungen

| Berechtigung | Wofür | Wann gefragt |
| --- | --- | --- |
| **Standort** (genau und ungefähr) | Aufzeichnung, „Mein Standort“ auf der Karte | beim ersten Aufzeichnen |
| **Vordergrunddienst** (Standort und Datenabgleich), **Wach halten** | die Aufzeichnung bei ausgeschaltetem Bildschirm; Hintergrundarbeiten wie Sicherung der Fotos, Offline-Karten, 3D-Strecke als Video | ohne Nachfrage (Teil der Funktion) |
| **Benachrichtigungen** | die Meldung „Aufzeichnung läuft“ und Fortschritt langer Arbeiten | auf neueren Android-Versionen bei der ersten Aufzeichnung |
| **Fotos** und **Aufnahmeort der Fotos** | Fotos aus der Galerie lesen und Touren zuordnen, Ort aus dem Foto | beim ersten Foto-Import |
| **Internet**, **Netzwerkstatus**, **WLAN-Status** | Karten, Routing, Importe, Update-Prüfung; „Nur über WLAN laden“ | – |

Ordner (Sicherungsordner, überwachter Ordner, Foto-Ordner) wählst du über die Ordnerauswahl von Android; die App bekommt nur Zugriff auf den gewählten Ordner. Die Kamera-App für Fotos und Videos beim Aufzeichnen ist die Kamera deines Handys.

### Sicherheit und Wartung in einfachen Worten

* **Fremde Dateien:** GPX-, TCX-, KML- und Wanderführer-Dateien liest die App strenger als früher. Kaputte oder sehr große Dateien werden abgelehnt, statt die App einzufrieren. Ein Link, den eine andere App an das Tagebuch schickt, wird erst nach Rückfrage geladen.
* **Verbindungen:** Die App vertraut nur den Zertifikaten, die zum Handy gehören, nicht selbst installierten. Server im Heimnetz mit „http“ (zum Beispiel dein Meine-Touren-Server) bleiben erreichbar.
* **Nur eigene Seiten:** Die App steuert sich nur über ihre eigenen Seiten. Wechselt das Fenster auf eine fremde Adresse, werden die Verbindungen zu Handy-Funktionen abgeschaltet.
* **Namen und Texte** aus deinen Daten (Tournamen, Orte, Pistennamen) werden immer als Text gezeigt, nie als Befehl.
* **Android 16:** Die App folgt den neuen Regeln des Systems (siehe [Kapitel 2](#k2)). Lange Hintergrundarbeiten wie Import, Senden oder Video erzeugen darf Android seit Version 15 nur etwa sechs Stunden je Tag laufen lassen; danach pausiert die Arbeit, bis du die App wieder öffnest. Die **Aufzeichnung** ist davon nicht betroffen.
* **Wartung:** Die Entwicklung prüft Bibliotheken und Bauanleitung regelmäßig auf Neues. Für dich heißt das nur: Updates von Zeit zu Zeit installieren, vorher eine **Sicherung** machen.

### Wohin etwas geht – und wann

Die App nimmt nur Kontakt auf, wenn du eine Funktion benutzt, die ihn braucht:

| Dienst | Wann | Was übertragen wird |
| --- | --- | --- |
| OpenStreetMap-Kartenserver (`tile.openstreetmap.org`) | Karte, Vorschaubilder, 3D-Strecke, Flug-Seite (Karte), PDF und Bild mit Karte | Kachelnummern, also ungefähr der Ort, den du ansiehst |
| OpenTopoMap (`tile.opentopomap.org`) | Wanderkarte, Offline-Karten | dasselbe |
| Esri und Geländekacheln (Amazon S3) | 3D-Strecke und Flug-Seite (Satellitenkarte, Gelände); **Höhe korrigieren** (Geländemodell) | Kachelnummern |
| BRouter (`brouter.de`, einstellbar) | **Wegen folgen** in der Planung | die Punkte deiner Route |
| Overpass (OpenStreetMap) | Wegkreuzungen für die Ansagen; Namensvorschläge (Gipfel) | ein Ausschnitt um die Route bzw. den Punkt |
| Nominatim (OpenStreetMap) | **Suchen** des Heimatorts; Orts- und Regionsnamen in Reisen und Erzählung | Suchtext bzw. Koordinaten |
| Open-Meteo | **Wetter holen** in der Auswertung | gerundeter Ort und Datum der Tour |
| GitHub (`github.com`, `api.github.com`) | Prüfung auf neue Version, höchstens alle 12 Stunden | nur die Anfrage; keine Daten von dir |
| Komoot, Strava, Zepp/Amazfit, Bosch, Meine Touren | nur, wenn du sie verbindest und **Touren holen** wählst (Meine Touren auch beim Senden) | deine Zugangsdaten an den jeweiligen Dienst und die geholten Touren; das Komoot-Passwort wird nicht gespeichert |
| deine Server (SMB, Nextcloud/WebDAV) | beim Foto-Import | Zugriff auf deine Freigabe |
| Rechner im WLAN | **Vom Rechner im WLAN** | im eigenen WLAN, unverschlüsselt |

Gespeicherte Zugangsdaten und Anmeldungen bleiben auf dem Handy und sind **nicht** Teil der Sicherung. Ohne Zusammenarbeit mit Meine Touren geht kein Netzaufruf dorthin.

### Auf dem Handy

* **Touren, Strecken, Foto-Einträge und Einstellungen** liegen in der App-Datenbank, **Fotos, Videos und Vorschaubilder** im privaten Speicher der App; deine Originale in Galerie und Ordnern bleiben unverändert.
* **Letzte Aufzeichnungen** (Rettungskopien der letzten zehn) und das **Protokoll** liegen ebenfalls im privaten Speicher der App.
* **Puls, Maximalpuls und Geburtsjahr** bleiben auf dem Handy und kommen in keine Diashow und keinen Export. Das **Jahres-Bild** nennt keine Tournamen und Orte.
* **Fotos in Komoot-Paketen:** Standardmäßig wird der **Ort aus dem Foto entfernt** (Schalter „Ort im Foto behalten“). Rechte an Fotos: Nimm nur Fotos, die du selbst gemacht hast; sind Personen erkennbar, brauchst du für eine Veröffentlichung in der Regel ihre Einwilligung.
* **Fernseher:** Beim Streamen einer Diashow (Google Cast) holt der Fernseher die Fotos im Heimnetz direkt vom Handy; es geht nichts ins Internet. Der kleine Server der App läuft nur während des Streamens, nimmt nur Verbindungen aus dem Heimnetz an und gibt nur die freigegebenen Fotos heraus.
* **Gesichtserkennung:** Die Suche nach Gesichtern (Fotos, Komoot-Paket) läuft nur auf dem Handy (Google ML Kit mit Modell in der App, ohne Netz); Fotos und Ergebnisse verlassen es nicht.
* **Alle Daten löschen** (Einstellungen → Sicherung) und das Deinstallieren der App entfernen alle Daten.

<a id="k19"></a>

## 19. Fehlerbehebung und häufige Fragen

### Aufzeichnen

**Die Aufzeichnung startet nicht, oben steht „Für die Aufzeichnung braucht die App den Standort“.** Tippe auf **Standort erlauben** und erlaube den Standort („Genau“, am besten „Beim Verwenden der App“ oder „Immer“). Steht dort „GPS ist ausgeschaltet“, schalte GPS im Android-Schnellmenü ein.

**Die Aufzeichnung ist unterwegs abgebrochen oder hat Lücken.** Manche Handys beenden Apps im Hintergrund, um Akku zu sparen. Stelle die Akkunutzung der App auf **Nicht eingeschränkt** (Aufzeichnen → Außerdem → **Akku-Einstellungen**; [Kapitel 5](#k5)). Beim nächsten Öffnen bietet die App **Fortsetzen**, **Als Tour speichern** und **Verwerfen** an; bis zu den letzten Punkten ist alles gesichert.

**Ein langer Import, das Senden oder ein Video hört auf einmal auf (Android 16).** Android lässt solche Hintergrundarbeiten nur etwa sechs Stunden je Tag laufen. Öffne die App wieder (das setzt die Zeit zurück) und prüfe, ob die Arbeit fertig ist; sonst starte sie noch einmal.

**Ich habe versehentlich verworfen.** Unter **Aufzeichnen → Außerdem → Letzte Aufzeichnungen** liegen die letzten zehn Aufzeichnungen; **Wiederherstellen** holt eine zurück.

**Die Sprachansagen sind stumm.** Prüfe mit **Ansage testen**, ob Android eine **deutsche Sprachausgabe** installiert hat und die Lautstärke an ist; **Wege ansagen** muss eingeschaltet sein. Die Ansagen kommen nur mit gewählter **Route**.

**Pause oder Beenden lösen nicht aus.** Beides ist absichtlich nicht mit einem Tipp zu erreichen: Pause **gedrückt halten** (der Balken füllt sich), Beenden den Griff bis fast ans Ende **schieben**.

### Touren und Import

**Die Tour wurde beim Import übersprungen.** Sieh unter **Mehr → Aufräumen → Beim Import übersprungen** nach: Dort steht der Grund („schon vorhanden als …“ oder „früher gelöscht“). Eine Tour, die du gelöscht hast, holt die App aus Komoot, Strava, Zepp und Meine Touren nicht wieder; sie lässt sich nur aus einer Sicherung zurückholen oder als **Datei** importieren.

**Dieselbe Strecke steht mehrfach in der Liste (oder gar nicht gebündelt).** Gleiche Strecken (mindestens 90 % Deckung in beide Richtungen) bündelt die Liste zu einer Zeile; schalte es unter **Filter → Wiederholungen bündeln** ein oder aus. Steht „(1 weitere nicht in der Liste)“ dabei, verbirgt eine Suche oder ein Filter eine Tour dieser Strecke – **Suche und Filter zurücksetzen** zeigt sie. Ein Teilstück oder eine deutlich längere Tour zählt nicht als dieselbe Strecke ([Kapitel 6](#strecken)). Mehrfach gemachte Touren sind keine „möglichen doppelten Touren“; die sind dieselbe Tour mehrfach vorhanden.

**Die Erkennung findet nicht alle Personen auf meinen Fotos.** Sie findet Gesichter von vorn und leicht von der Seite; Wanderer von hinten, mit Hut oder ganz klein im Bild erkennt sie oft nicht. Markiere solche Fotos mit **Person markieren** und sieh die Fotos vor dem Teilen selbst an. **Einstellungen → Über die App → Gesichtserkennung testen …** zeigt, was bei einem Foto gefunden wird ([Kapitel 12](#k12)).

**Ein Wanderführer steht doppelt da.** Auf der Seite **Wanderführer** weist ein Hinweis darauf; **Bücher zusammenführen …** zeigt vorher, was passiert, und lässt sich mit **Rückgängig** zurücknehmen ([Kapitel 9](#k9)).

**Eine Tour liegt doppelt vor.** **Mehr → Aufräumen → Doppelte Touren prüfen** ([Kapitel 8](#k8)).

**Der Aufstieg ist anders als bei Komoot oder auf der Uhr.** Die App rechnet den Aufstieg selbst. **Tour → Bearbeiten → Höhe korrigieren …** (Geländemodell oder Uhr) oder **Kennzahlen neu berechnen** helfen; bei Zusammenarbeit mit Meine Touren hält der Schalter **Zahlen aus Meine Touren übernehmen** beide Apps gleich.

**Die Karte zeigt nichts.** Ohne Netz zeigt die App nur gespeicherte Kacheln. Lade vor der Tour eine **Offline-Karte** ([Kapitel 11](#k11)); die Straßenkarte gibt es offline nur als gemerkte, angesehene Kacheln.

**Die Zepp-Anmeldung klappt nicht.** Nimm **Mit Token** und folge der Anleitung im Fenster (Token von Hand holen). Bei Konten mit Google-, Apple- oder Mi-Anmeldung gibt es kein Passwort.

**Das Tour-PDF hat keine Karte.** Prüfe **Karte im PDF (braucht Internet)** unter Karte und Planung und ob Netz da ist; sonst steht eine Streckenskizze im PDF.

### Fotos und Videos

**Ein Foto wurde keiner Tour zugeordnet.** Es liegt unter **Fotos → Ohne Tour**. Ordne es dort zu, vergrößere das **Zeitfenster um die Tour** (Einstellungen) oder nutze **Orte der Fotos aus der Tour ergänzen …** mit **Uhrzeit-Verschiebung**, wenn die Kamera-Uhr falsch ging.

**Ein Video lässt sich nicht abspielen.** Es ist vermutlich HEVC. Wähle **In Video-App öffnen** oder **Umwandeln (HEVC → H.264)**.

**Fotos sind doppelt.** **Mehr → Aufräumen → Doppelte Fotos prüfen** ([Kapitel 12](#k12)).

### Sicherung und Updates

**Die Installation eines Updates scheitert.** Eine selbst gebaute oder Test-APK hat eine andere Signatur als die veröffentlichte Version; Android erlaubt kein Überinstallieren. Sichere deine Daten, deinstalliere die andere Version und installiere neu ([Kapitel 2](#k2)).

**Wo ist meine Sicherung?** Im Ordner **Download/Tourentagebuch** auf dem Handy (die Meldung nennt den Speicherort) oder in dem Ordner, den du für die automatische Sicherung gewählt hast.

### Häufige Fragen

**Brauche ich ein Konto?** Nein.

**Funktioniert die App ohne Netz?** Ja: Aufzeichnen, Ansehen, Statistik, Sicherung. Karten brauchen gespeicherte Kacheln; Routing, Importe und Update-Prüfung brauchen Netz.

**Gibt es die App im Play Store, auf iPhone oder im Web?** Nein; sie wird als APK über GitHub verteilt und läuft nur auf Android.

**Warum steht auf den Reitern „Fotos“ und nicht „Karte“?** Die Karte aller Touren erreichst du über **Touren → Karte** und **Mehr → Karte**.

**Kann ich Touren auf mehrere Handys verteilen?** Es gibt keinen automatischen Abgleich zwischen Handys. Mit einer **Sicherung** (und der Sicherung der Fotos) ziehst du auf ein anderes Handy um; mit **Meine Touren** kannst du Touren über deinen eigenen Server austauschen.

**Wer sieht meine Daten?** Niemand außer dir; siehe [Kapitel 18](#k18).

<a id="glossar"></a>

## 20. Glossar

| Begriff | Bedeutung |
| --- | --- |
| **Abdruck** | Kennzeichen einer Strecke oder Datei (Punktzahl, Anfang, Ende, Zwischenpunkte, Startzeit bzw. Größe und Prüfwerte); damit erkennt die App dieselbe Tour oder dasselbe Foto auf anderen Wegen |
| **Abgleichen** | Vorhandenes vergleichen und angleichen; nur mit Meine Touren und Komoot |
| **Album** | alle Touren mit demselben Schlagwort |
| **Aktive Tage** | Tage, an denen mindestens eine Tour stattfand |
| **Aufstieg**, **Abstieg** | Summe der Meter bergauf bzw. bergab |
| **Aufzeichnen** | eine Tour per GPS mitschreiben (nicht „aufnehmen“) |
| **Bestwerte** | die besten Werte, zum Beispiel längste Strecke |
| **Bewegungszeit** | Dauer ohne Pausen |
| **Blick folgt / Blick frei** | Wahl in der 3D-Strecke: Die Kamera folgt der Strecke oder du drehst selbst („Kamera“ gehört der Flug-Ansicht) |
| **Blatt** | Fenster, das von unten hochfährt (Menü oder Eingabe) |
| **Buchtour** | eine GPX-Datei eines Wanderführer-Buches |
| **Dauer** | Zeit von Start bis Ziel |
| **Doppeltes Buch** | zwei Bücher mit demselben Namen oder fast gleichen Buchtouren; lässt sich zusammenführen |
| **Exportieren** | eine Datei erzeugen (PDF, GPX, Wanderführer, Komoot-Paket) |
| **Favoriten-Sportarten** | die Sportarten, die bei Aufzeichnen als Knöpfe stehen |
| **Geplante Tour** | Tour, die noch bevorsteht (Planung, Route aus Komoot, Datei ohne Zeit, Buchtour als Planung) |
| **Gesehene Kacheln** | Kartenteile, die du angesehen hast und die die App merkt |
| **Holen** | Daten vom Dienst oder von der Uhr abrufen („Touren holen“) |
| **Importieren** | Touren aus einer Datei oder einem Dienst übernehmen |
| **Lieblingsstrecke** | eine der am häufigsten gemachten Strecken (Statistik → Bestwerte); nicht die Lieblingstour |
| **Lieblingstour** | mit dem Stern markierte Tour |
| **Mögliche doppelte Tour** | dieselbe Tour mehrfach, von der App nicht sicher als gleich erkannt; du entscheidest |
| **MTL** | Dateiendung der Sicherung (`.mtl`) |
| **Mehrfach gelaufen** | die Strecke hast du mindestens zweimal gemacht (Kennzeichen „3×“, Chip in der Tourenliste) |
| **Ø Tempo** | Durchschnittsgeschwindigkeit: Strecke geteilt durch die Bewegungszeit |
| **Neuland** | Anteil der Strecke, der auf keiner früheren Tour lag |
| **Offline-Karte** | vor der Tour geladener Kartenausschnitt |
| **Person (auf Fotos)** | ein Foto, auf dem die App ein Gesicht erkannt hat oder das du selbst als „Person“ markiert hast; immer nur ein Vorschlag |
| **Pin** | beim Aufzeichnen gesetzter Ort mit Kommentar |
| **Planung** | Funktion „Tour planen“ und die daraus entstandene geplante Tour |
| **Pulszonen** | fünf Bereiche des Pulses (ruhig bis maximal), berechnet aus dem Maximalpuls |
| **Qualität** | Leistungsstufe der 3D-Ansichten: Flüssig, Normal oder Schön |
| **Rettungskopie** | Kopie einer Aufzeichnung, die die App beim Beenden anlegt; die letzten zehn stehen unter „Letzte Aufzeichnungen“ |
| **Reise** | Touren mehr als 60 km von Zuhause an mindestens vier Tagen |
| **Route** | Strecke, der du mit Ansagen folgst |
| **Schon gelaufen** | Hinweis bei einer geplanten Tour, dass du ihrer Strecke schon gefolgt bist |
| **Schlagwort** | Stichwort an einer Tour („Schlagwörter & Alben“) |
| **Sicherung** | Kopie aller Daten (sichern, wiederherstellen) |
| **Sportart** | Art der Tour (Wandern, Radtour, Skitour …) |
| **Statistik-Gruppe** | Zusammenfassung mehrerer Sportarten in der Statistik |
| **Strecke** | zurückgelegte Entfernung einer Tour; auch die Linie auf der Karte. „Dieselbe Strecke“: zwei Touren, die sich in beide Richtungen zu mindestens 90 % decken |
| **Tourseite** | die Seite einer einzelnen Tour |
| **Wiederholungen bündeln** | Touren derselben Strecke stehen in der Tourenliste als eine aufklappbare Zeile |
| **Wanderführer** | Buch mit GPX-Touren, zum Abhaken |
| **Wochen-Serie** | Wochen in Folge mit mindestens einer Tour |
| **Zusammenarbeit** | optionale Verbindung zur Server-App „Meine Touren“ |

<a id="k21"></a>

## 21. Versionsübersicht

Die Tabelle nennt je Version, was neu ist. Ausführliche Beschreibungen mit Ehrlichkeitshinweisen („auf dem Gerät noch nicht geprüft“) stehen in [docs/versionen](versionen/) (eine Datei je Version).

| Version | Neu |
| --- | --- |
| **1.3.0** | Puls |
| **1.3.1** | Zepp / Amazfit mit Token |
| **1.3.2** | Zepp-Anmeldung direkt in der App |
| **1.3.3** | Puls auch bei schon importierten Zepp-Touren |
| **1.3.4** | Puls auch bei Komoot- und Datei-Touren |
| **1.3.5** | Lesbarkeit |
| **1.4.0** | Aufstieg wie bei Komoot |
| **1.4.1** | Neue Startseite |
| **1.5.0** | Reisen und Alben |
| **1.6.0** | Tour verbessern |
| **1.6.1** | Reisen bleiben zusammen und haben aussagekräftige Namen |
| **1.6.2** | Namensvorschläge für Touren |
| **1.7.0** | Diashow und Streckenfarbe |
| **1.7.1** | 3D-Flug |
| **1.7.2** | Mehrtagestouren in „Reisen & Alben“ |
| **1.7.3** | Mehrtagestouren: Tag und Etappe |
| **1.7.4** | Etappen-Kennzeichnung auch in der Tourenliste |
| **1.7.5** | Reisen in der unteren Leiste |
| **1.7.6** | Fotos vom Rechner im WLAN empfangen |
| **1.7.7** | Neuer, geheimer Signierschlüssel |
| **1.7.8** | Reisen wie in „Meine Touren“ erkannt (Heimatgebiet, 60-km-Regel) |
| **1.7.9** | Reisen heißen nach Regionen und Jahreszeit |
| **1.7.10** | 3D-Flug: Foto unter der Titelleiste |
| **1.8.0** | Reiseflug; Video-Aufnahme im 3D-Flug |
| **1.8.1** | 3D-Flug-Video: Kacheln vorladen (nicht ausgeliefert, in 1.8.3 enthalten) |
| **1.8.2** | nicht ausgeliefert, in 1.8.3 enthalten |
| **1.8.3** | 3D-Flug-Video verbessert, Kartenfehler behoben |
| **1.8.4** | Anzeige „Karte wird geladen“ im Video |
| **1.8.5** | Version unter „Über“ korrekt (nicht ausgeliefert) |
| **1.8.6** | Version unter „Über“ korrekt |
| **1.8.8** | Doppelte Aufzeichnung verhindert, gesicherte Aufzeichnungen (heute „Letzte Aufzeichnungen“), Pins |
| **1.8.9** | 3D-Flug: Bedienelemente blenden sich aus |
| **1.8.10** | 3D-Flug: Foto verdeckt die Anzeige nicht mehr |
| **1.8.11** | Aufräumen; doppelte Startseite behoben |
| **1.8.12** | Empfang vom Rechner im WLAN: Fehler behoben |
| **1.8.13** | WLAN-Empfang zuverlässiger, Ordner-Upload, auch bei ausgeschaltetem Bildschirm |
| **1.8.14** | WLAN-Empfang: Fotos werden vor dem Senden verkleinert |
| **1.8.15** | Diashow im Vollbild, Tourenkacheln, Karte, Fotozuordnung, Jahresziele |
| **1.8.16** | Höhe aus der Uhr (Zepp) übernehmen |
| **1.8.17** | Höhe für alle Touren aus der Uhr abgleichen |
| **1.8.18** | Diashow: Vollbild wieder zuverlässig |
| **2.0.0** | Neue Oberfläche, neue Funktionen |
| **2.0.1** | Aufstieg wie in „Meine Touren“ |
| **2.0.2** | FIT-Dateien westlich von Greenwich |
| **2.0.3** | Zurück an dieselbe Stelle |
| **2.0.4** | Namen von Komoot |
| **2.1.0** | Aus „Meine Touren“ holen, Uhr-Höhen automatisch, doppelte Touren finden |
| **2.2.0** | Wintersportarten, eigene Sterne, „Alles abgleichen“ |
| **2.3.0** | Jahresrückblick |
| **2.3.1** | Fehler behoben: Fotos fehlten manchmal in den Tourenkacheln |
| **2.4.0** | Wanderführer |
| **2.5.0** | Als PDF und an Meine Touren senden |
| **2.5.1** | PDF per WhatsApp teilen |
| **2.6.0** | Karte im Tour-PDF |
| **2.6.1** | Ziele auf der Startseite passen zur Sportart |
| **2.6.2** | Von außen geöffnete Strecke: gemacht oder geplant? |
| **2.6.3** | Ziele nennen ihre Sportart |
| **2.6.4** | Video in der Tour: Rückfall auf die Video-App |
| **2.7.0** | Aufzeichnen: Beenden durch Schieben, Pause durch Halten, Abstieg, Route bleibt gemerkt |
| **2.7.1** | Videos: HEVC wird in H.264 umgewandelt |
| **2.7.2** | Video-Fehlersuche: technische Angaben |
| **2.7.3** | Video spielt in der Tour ab (Rückfall über die ganze Datei) |
| **2.8.0** | Panoramafotos während der Aufzeichnung |
| **2.8.1** | Die Karte zeigt alle Touren, auch auf der Weltkarte |
| **2.9.0** | Videos: eigener Player, bessere Vorschau, Video-Aufnahme einstellbar |
| **2.9.1** | Video-Player: Hochformat und Vollbild |
| **2.10.0** | Fotos und Videos sichern, Erinnerung, automatische Sicherung |
| **2.11.0** | Offline-Karten |
| **2.12.0** | Aufzeichnung absichern, Orte für Fotos, Videos zuschneiden |
| **2.13.0** | Tour als Bild, Jahresvergleich, Wanderführer als Datei |
| **2.14.0** | Doppelte Fotos |
| **2.15.0** | Mein Tourentagebuch auch ganz ohne Meine Touren |
| **2.16.0** | 3D-Flug flüssiger, Notizen ganz sichtbar |
| **2.17.0** | 3D-Flug als Video (Bild für Bild, hohe Auflösung) |
| **2.18.0** | Notizen und Fotos mit Meine Touren abgleichen, Komoot-Paket |
| **2.18.1** | Abgleich mit Meine Touren läuft bei gesperrtem Bildschirm weiter |
| **2.19.0** | Jede Sportart für sich: Sportarten-Katalog, eigene Statistik-Gruppen, Favoriten-Sportarten |
| **2.19.1** | Statistik-Gruppen eindeutig, Sportart-Chips auf der Karte, Begriff „Sportart“ |
| **2.20.0** | Pflegedurchgang: einheitliche Begriffe und Bedienlogik |
| **2.20.1** | Statistik-Gruppen nur mit Namen, Zahl und Einheit nie getrennt |
| **2.20.2** | Statistik-Gruppen mit kurzem Namen |
| **2.21.0** | Hinweis auf neue Version |
| **2.21.1** | Update-Prüfung funktioniert auf dem Handy |
| **2.22.0** | Einstellungen aufgeräumt: Übersicht und Unterseiten |
| **2.23.0** | Hinweis auf mögliche doppelte Touren nach Importen, Gruppen, Stand unter „Aufräumen“ |
| **2.24.0** | Prüfdurchgang: Fehler behoben, Bedienung vereinheitlicht |
| **2.24.1** | Geplante Touren löschen, doppelte Importe verhindern |
| **2.24.2** | Karten sicher abbauen (sporadischer Seitenfehler) |
| **2.24.3** | Geplante Touren: doppelter Import und Löschen |
| **2.25.0** | Geplante Touren: Ordner und Umbenennen |
| **2.26.0** | Wanderführer: Bild in der ZIP-Datei wird das Titelbild |
| **2.27.0** | Tournamen an den Wanderführer angleichen |
| **2.27.1** | Fehler behoben: „null“ auf „Geplante Touren“, „1 Touren“ |
| **2.27.2** | Fehler behoben: Geburtsjahr in den Einstellungen |
| **2.28.0** | „Schon gelaufen?“ für geplante Touren |
| **2.28.1** | Personen auf Fotos: gründlichere Erkennung, Korrektur von Hand, Gesichtserkennung testen |
| **2.29.0** | Wie oft gemacht? Hinweis auf der Tourseite, Kennzeichen „3×“, „Mehrfach gelaufen“, Lieblingsstrecken |
| **2.30.0** | Wanderführer: Bücher inhaltlich zuordnen, doppelte Bücher zusammenführen |
| **2.31.0** | Wiederholungen in der Tourenliste bündeln |
| **2.32.0** | Bündel und Zeilen nennen Touren, die durch Suche oder Filter nicht in der Liste stehen („weitere nicht in der Liste“) |
| **2.33.0** | Kennzahlen-Kacheln laufen bei großen Zahlen nicht mehr über |
| **2.34.0** | Tournamen angleichen: Teiltouren bekommen „(gekürzt)“ |
| **2.35.0** | Symbole in Schaltflächen sitzen mittig (gezeichnet statt Text-Zeichen), Bedienknöpfe der Diashow einheitlich und schlicht |
| **2.35.1** | Nur Veröffentlichung nachgeholt (Inhalt wie 2.35.0) |
| **2.35.2** | Nur Messtest robuster (App unverändert) |
| **2.36.0** | Diashow auf einen Chromecast oder Fernseher streamen („Auf Fernseher streamen“) |
| **2.36.1** | Streamen auch bei Diashows mit Tausenden Fotos (die App gibt nur ein Fenster um das gezeigte Foto frei) |
| **2.36.2** | Streamen nur auf Geräte mit Bildschirm (keine Lautsprecher in der Auswahl) |
| **2.36.3** | Streamen: kein „Telefon“ mehr in der Geräteauswahl (nur echte Fernseher) |
| **2.37.0** | Wanderführer importieren: Vorschau „Mögliche Doppelte“ mit Überspringen, Zusammenführen oder Trotzdem neu anlegen |
| **2.38.0** | Wanderführer: Karte „Buchtouren auf der Karte“ je Buch (gewandert gefüllt grün, offen Umriss grau, mit Legende und Zähler) |
| **2.39.0** | Gesichtssuche mit Google ML Kit statt des alten Android-Gesichtsfinders: weniger Falschtreffer in Landschaft, mehr kleine und seitliche Gesichter; ältere Ergebnisse werden einmal neu gesucht |
| **2.40.0** | Aufzeichnen: Karte groß stellen (Knopf „Karte groß“, kompakte Leiste mit Dauer, Strecke, Pause und Beenden) und Karte für unterwegs ohne Netz vorladen |
| **2.41.0** | Kommentar zum Foto: ein Kommentar je Foto (bis 500 Zeichen) in der Vollbild-Ansicht und der Erzählung, speichert beim Weiterblättern und Schließen, Löschen mit Rückfrage; alte Kommentar-Listen werden übernommen |
| **2.42.0** | Kommentare zu Fotos mit Meine Touren abgleichen; bei eingeschalteter Zusammenarbeit werden Fotos von selbst in beide Richtungen abgeglichen |
| **2.43.0** | Oberfläche aufgeräumt (Paket 1): Startseite mit höchstens einem Hinweiskasten und ohne doppelte Jahreszahlen, „Aufzeichnung starten“ nur im Willkommen; Tourseite mit den drei Wegen Ansehen, Bearbeiten, Teilen & Export statt des Menüs „⋮“, Sterne und Notiz kompakt; Aufzeichnen vor dem Start mit zwei Zeilen „Route: …“ und „Karte vorladen“ |
| **2.44.0** | Oberfläche aufgeräumt (Paket 2): eine Seite **Planen** (Knopf „Neue Tour planen“ und die Liste der geplanten Touren) statt zwei; Statistik mit vier Reitern (Übersicht mit Vergleich und Ziele, Bestwerte, Auswertung mit Fitness, Kalender), Jahresrückblick als Knopf in der Übersicht; eine Seite **Aufräumen** (Mehr → Daten) für doppelte Touren und Fotos, beim Import Übersprungenes und Videos umwandeln |
| **2.44.1** | Tourseite: Zeile „Diese Strecke wurde nur einmal gefunden. Ähnliche Touren: … zählt nicht: …“ (Grund je Tour); Strecken-Rechnung merkt Ladefehler und versucht sie später erneut |
| **2.44.2** | Strecke mehrfach gemacht, zwei Lockerungen: Start und Ziel müssen nur für die kürzere Tour auf der längeren liegen (Anfahrt oder Abkürzung von 200 bis 400 m ist dieselbe Strecke), und Touren ohne Zeitstempel mit Datum (z. B. aus Meine Touren) zählen mit; derselbe Kalendertag ist ein Lauf |
| **2.45.0** | Planen: Ordner lassen sich ein- und ausklappen (Knopf mit Pfeil, Tastatur, Zustand bleibt; Trefferzahl am Kopf bei aktivem Filter) |
| **2.46.0** | Wanderführer: Bücher in Ordnern (wie in Meine Touren) |
| **2.46.1** | Nur Test stabilisiert (Inhalt wie 2.46.0, Wanderführer: Bücher in Ordnern) |
| **2.47.0** | Wanderführer: Beschreibung und bis zu 6 Bilder je Buchtour (offline, Abschnitte, Vergrößerung), Buchtext, Suche findet Texte, ZIP-Import mit Beschreibung.txt, Austausch mit Meine Touren 3.101.0 (nur leere Felder werden gefüllt) |
| **2.48.0** | Eigener Wanderführer: aus den besten Touren einer Region und Sportart ein Buch (Eckdaten und Notiz als Beschreibung, Bilder aus Tourfotos, „Neue Touren hinzufügen“), Bilder ziehbar, Austausch mit Meine Touren 3.102.0 (Feld `auswahl`) |
| **2.49.0** | Wanderführer: eigene Bewertung und Notiz je Buchtour, Buch und deine Tour im Vergleich, Einkehr-Liste, Austausch mit Meine Touren 3.103.0 (`meineSterne`, `meineNotiz`) |
| **2.50.0** | Wanderführer: Vorschläge („Drei Touren für Samstag“, wie Meine Touren 3.104.0), Tour-PDF mit der Beschreibung der Buchtour (Quellen immer, Titelbild höchstens 400 px); Austauschformat unverändert |
| **2.51.0** | Gleitschirm: Seite **Flug** (Kennzahlen, 3D-Flug mit Gelände und Pilotensicht, Höhenprofil, Thermiken, Streckenwertung und Wind, Tempo 1× bis 480×) wie in Meine Touren 3.105; „3D-Flug“ heißt jetzt „3D-Strecke“; der Standardname folgt „Sportart ändern“ |
| **2.51.1** | Gleitschirm: Standardname „Gleitschirmflug am Mittag · …“; die Flug-Seite nutzt die Originalhöhen der Aufzeichnung; „Höhe korrigieren“ bietet bei Gleitschirm kein Geländemodell an |
| **2.52.0** | Wanderführer aufgeräumt: Kopfzeile mit Suche und Menü ⋯, Reiter Bücher / Entdecken / Ordner, Karte „Als Nächstes“, schlanke Bücher, je Buchtour nur „Planen“ und das Menü ⋮, „Alle Buchtouren auf der Karte“ (neu) |
| **2.52.1** | Sicherheitskorrekturen: Namen in der Flug-Kopfzeile und auf Kartenmarkern werden als Text gezeigt, Release-Bau, gerundete Koordinaten bei der Ortssuche, WLAN-Empfang mit längerem Kennwort, nur im Heimnetz und mit Sperre nach Fehlversuchen, Grenzen für sehr große Importdateien, Content-Security-Policy |
| **2.53.0** | 3D-Flug der Seite Flug wie in der App Flugbuch: größere Landschaft (feines Netz und gröbere Umgebung), schärferer Boden nahe am Piloten, Kamera Umkreisen / Verfolger / Pilotensicht / **Kino** (mit gezeichnetem Gleitschirm), **Vollbild** ohne Systemleisten mit Bedienung über dem Bild (Tipp blendet sie ein und aus), Höher / Flach. |
| **2.54.0** | Ski-Ansicht für Skitage (Sportart Ski alpin, wie Meine Touren 3.108.0): Karte „Ski“ mit „Abfahrten ansehen ›“, Seite mit Kennzahlen, Karte mit Einfärbung nach Gefälle / Geschwindigkeit / Abfahrt, Liste der Abfahrten, 3D-Abfahrten (Umkreisen / Verfolger / Skifahrer-Sicht / Kino mit Skifahrer, Vollbild), Höhenprofil, Tagesbilanz und Lifte |
| **2.54.1** | Ski-Ansicht am Boden: Winterlook (Schnee mit Schattierung, steile Flanken als Fels, Himmel und Dunst; Auswahl „Gelände“: Schnee, Karte, Satellit), Kamera nie im oder hinter dem Gelände (Umkreisen, Verfolger, Skifahrer-Sicht, Kino, Vollbild), Skifahrer fährt auf dem Gelände (Hocke bei Tempo, Kurvenlage, im Lift am Seil), keine Flugwörter; die Flug-Ansicht bleibt unverändert |
| **2.54.2** | Lifte in der Ski-Ansicht: Seil und Masten werden gegen das Gelände geprüft und verschwinden hinter Geländekanten (nichts schimmert mehr durch den Berg), das Seil liegt auf der ganzen Strecke mindestens 6 m über dem Gelände, die Masten stehen auf dem Gelände und ragen bis zum Seil (höchstens 18 m); bei grober Aufzeichnung (z. B. alle 14 s) liegen Spur und Figur sauber auf dem Gelände bzw. am Seil. |
| **2.55.0** | Ski: Tagesübersicht und Tagesfilm (wie Meine Touren 3.109.0). Die Seite „Ski“ hat drei Reiter: **Tagesübersicht** (Standard: der ganze Tag im Schneegelände, Abfahrten nach Geschwindigkeit gefärbt mit Legende, Lifte dünn gestrichelt, Antippen einer Abfahrt hebt sie hervor und zeigt Geschwindigkeit, Höhe, Gefälle, Strecke und Dauer, frei drehbar, Doppeltipp setzt zurück), **Tagesfilm** (45 bis 60 s: Titelkarte, vier bis fünf Highlights im Zeitraffer, Lift-Schwenks, Schluss-Bilanz; feste Einblendung mit Geschwindigkeit, Höhe, Gefälle und Mini-Profil; Abspielen/Pause, Vor/Zurück, Zeitleiste, Vollbild) und **Einzelne Abfahrt** (die bisherige Echtzeit-Ansicht). Ohne WebGL: einfache Übersicht, Film nicht verfügbar. Siehe docs/versionen/2.55.0.md. |
| **2.56.0** | Ski: nur noch die Tagesübersicht (wie Meine Touren 3.110.0). **Tagesfilm** und **Einzelne Abfahrt** (Skifahrer, Sessel, Kabine, Kameras) sind entfernt. Die Übersicht zeigt oben sechs Kennzahlen und das Gelände im Winterlook (weiche Schattierung, Fels nach Steilheit, Waldhauch, Höhenlinien), die Startansicht passt alle Abfahrten und Lifte ein; Spuren mit Schatten, Start- und Zielnummern, Lifte L1, L2 …, verdeckte Teile dunkler. **Färben nach** Geschwindigkeit, Gefälle oder Tageszeit mit Legende (wird gemerkt). Abfahrtsliste mit Geschwindigkeits-Balken (Antippen hebt hervor, die Kamera fliegt hin), Wertekarte mit Höhenprofil, Tagesbilanz, Lifte. Gefälle nur über Stücke ab 100 m, Werte über 80 % zählen nicht. |
| **2.56.1** | Ski: Ein Finger dreht und neigt die Tagesübersicht wieder; Schalter „Färben nach“ und Kennzahlen passen auch bei großer Schrift (Text läuft nicht mehr aus dem Knopf, kein Umbruch mitten im Wort). |
| **2.57.0** | Ski: Pistennamen und Pistenfarben aus OpenStreetMap (Schalter, Speicher je Tour, offline nutzbar), Zeitverteilung, Bild und Video der Tagesübersicht (wie Meine Touren 3.111.0). Neue **Tagesübersicht** für Wandern, Rad und andere Touren mit Spur (3.112.0). **Gerätecheck** im Entwicklermodus (Einstellungen › Über die App). |
| **2.57.1** | Ski: Pistennamen aus OpenStreetMap kommen zuverlässiger (vier Overpass-Server, Wiederholung bei Überlastung, Abbruchmeldungen als Fehler erkannt); bei Störung steht die Ursache unter der Meldung, „Neu laden“ versucht es sofort noch einmal. |
| **2.57.2** | Sicherheit (Prüfung 2026-12): Fremddateien (GPX, TCX, KML, Wanderführer-Datei) werden strenger gelesen (keine ungültigen Koordinaten, Höhen und Zeiten, kein Einfrieren bei defekten Dateien), ein über „Teilen“ geschickter Link wird erst nach Rückfrage geladen, die App gibt vom Zwischenspeicher nur noch ihre Import-Ordner heraus, der Cast-Server hat eine feste Frist für Anfragen. |
| **2.57.3** | Sicherheit: Die App vertraut nur noch den Zertifikaten des Systems, nicht mehr selbst installierten (Benutzer-)Zertifikaten. Heimnetz-Server mit http bleiben erreichbar. |
| **2.57.4** | Pistennamen: leichtere Abfrage, zwei weitere Server, bei Störung steht der Anfang der Serverantwort in der Ursache. |
| **2.58.0** | Startseite: Karte **Letzter Skitag** (Abfahrten, Abstieg, Höchste Geschwindigkeit, Dauer und Leiste der Zeitverteilung; nur wenn die jüngste Ski-alpin-Tour höchstens 12 Monate alt ist und Skidaten hat; Antippen öffnet die Seite Ski; unter Einstellungen › Startseite ein- und ausschaltbar). |
| **2.58.1** | Sicherheit: Die Brücke zwischen App-Seiten und Handy-Funktionen gilt nur für die eigenen Seiten der App, strengere Prüfung von Dateinamen und Adressen (Versionsnotiz 2.58.1). |
| **2.58.2** | Bedienkonzept-Prüfung: „Sicherung einspielen“ heißt jetzt **Sicherung wiederherstellen**, Wegangaben mit „→“, Symbole der Tour-Blätter, Wanderführer-Hinweise nicht mehr gelb, „Einstellungen“ als eigene Zeile unter Mehr. |
| **2.59.0 / 2.61.0** | Android 16 (Zielniveau 36): Rand-zu-Rand mit freigehaltenen Rändern für Leisten, Kamera-Ausschnitt und Tastatur, Zurück-Geste, Zeitgrenze für lange Hintergrundarbeiten (Import, Senden, Video); auf einem Xiaomi (Android 17) mit 2.61.0 getestet: Fotos aufnehmen, Querformat, Aufzeichnung bei gesperrtem Bildschirm, Leisten ohne Streifen. |
| **2.60.0** | Tourseite: eine einheitliche Zeile **Flug ansehen** / **Ski: Abfahrten ansehen** / **Tagesübersicht ansehen** (auch als erster Punkt im Blatt **Ansehen**; den Knopf „3D-Strecke“ neben den Sonderansichten gibt es nicht mehr). **Ø Tempo** (Strecke durch Bewegungszeit) und **Höchster Punkt** als einheitliche Wörter; die Köpfe von Ski und Tagesübersicht zeigen nur je drei Kennzahlen. |
| **2.62.0** | Bedienkonzept, zweiter Teil: Startseite mit drei gleich großen Knöpfen (**Tour planen**, **Importieren**, **Touren holen**); **Qualität** (Flüssig / Normal / Schön) statt „Darstellung“ und **Blick folgt / frei** in der 3D-Strecke; Gelb nur für die Hauptaktion; **Schließen** statt „Fertig“; **Letzte Aufzeichnungen** statt „Gesicherte Aufzeichnungen“; **Alle Daten löschen** unter Einstellungen → Sicherung; eigenes Symbol für Offline-Karten; Gerätecheck mit Abschnitt **Messung** und Schalter **Entwicklermodus einschalten**. |
| **2.62.1** | Bedienkonzept, dritter Teil: Reiter mit Unterstrich auch in **Fotos** (Alle / Ohne Tour / Karte), **Reisen & Alben** und **Wanderführer** (der Pillen-Umschalter bleibt für Auswahlen); acht feste Schriftstufen; Gelände-Auswahl in Ski und Tagesübersicht **Schnee / Kartenbild** bzw. **Sommer / Winter / Kartenbild**; 3D-Strecke mit benannten Feldern („Flughöhe: mittel“, „Neigung: automatisch“, „Karte: Straßenkarte“), **Abspielen** statt „Weiter“, Gelb nur für **Video erzeugen**. |
| **2.63.0** | Wanderführer: die **Ordner** stehen im Reiter **Bücher** (der Reiter Ordner entfällt; Köpfe einklappbar, **Ohne Ordner** am Ende); **Nach Region ordnen …** mit Vorschau, Rückgängig und **Ordnung nach Region zurücknehmen …**; das **Titelbild bleibt immer erhalten** (kein „Titelbild entfernen“ mehr). |
| **2.64.0** | **Fotos an Meine Touren senden …**: gezielt einzelne Fotos senden, an der Tour (Teilen & Export) oder auf der Fotos-Seite (**Auswählen**); nur bei eingeschalteter Zusammenarbeit; Foto ohne Tour nicht möglich, Tour auf Wunsch mitsenden; **Senden** (nur die gewählten Fotos, eine Richtung) ist etwas anderes als **Abgleichen** (beide Richtungen). |
