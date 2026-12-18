package de.tourentagebuch.app;

import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * 2.69.0: Tempo-Wache der Aufzeichnung. Wer am Ende der Wanderung vergisst, die Aufzeichnung zu beenden, zeichnet im Auto weiter.
 * Reine Logik ohne Android-Importe (Test: tests/android/TempoWacheCheck.java), gespeist nur aus den ohnehin eintreffenden Ortungen
 * (keine zusätzliche Abfrage, kein Takt).
 *
 * Regeln:
 * – Tempo = Weg über die letzten 20 s geteilt durch die Zeit (glättet einzelne Ausreißer).
 * – Frage, wenn das Tempo mehr als 2 Minuten ohne Unterbrechung über der Grenze der Sportart liegt. Grenze je Sportart (Dauertempo):
 *   Wandern, Gehen, Bergsteigen, Klettern, Nordic Walking, Schneeschuhwandern 12 km/h; Laufen, Trailrunning 25 km/h.
 *   Alle anderen Sportarten (Rad, Ski, Wasser, Skateboard, Inline, Reiten, Gleitschirm, Sonstiges, unbekannte) sind ausgenommen: ihr normales Tempo
 *   liegt im Bereich einer Autofahrt.
 * – Höchstens eine Frage je Fahrt. Eine neue Fahrt zählt erst, wenn das Tempo danach mindestens 3 Minuten ohne Unterbrechung unter der Grenze lag.
 * – „Weiter aufzeichnen“: bei dieser Fahrt nicht mehr fragen. „Später“: frühestens in 30 Minuten wieder (nur wenn dann noch schnell).
 * – Ein Loch von über 60 s zwischen zwei Ortungen (Pause, kein Empfang) unterbricht die Zählung.
 * – Wird das Tempo für eine Minute wieder langsam, ist die Frage erledigt (die Fahrt ist zu Ende, kein Grund mehr zu fragen).
 */
public final class TempoWache {
    public static final long MIN_MS = 120000L, RUHE_MS = 180000L, SPAETER_MS = 30L * 60000L, FENSTER_MS = 20000L, LUECKE_MS = 60000L, ERLEDIGT_MS = 60000L;
    public static final float MAX_UNGENAU_M = 50f;
    /** Schlüssel wie im Katalog der Sportarten (js/parse.js); dieselben Listen stehen in js/calc-trackfahrt.js (Test prüft sie). */
    public static final String FUSS = "hike,walk,mountaineering,climbing,nordicwalking,snowshoe";
    public static final String LAUF = "run,trailrun";
    public static final double FUSS_KMH = 12, LAUF_KMH = 25;

    /** Grenze in km/h für die Sportart; 0 = ausgenommen (nie fragen). */
    public static double grenzeKmh(String sport) {
        if (sport == null) return 0;
        Set<String> f = new HashSet<String>(Arrays.asList(FUSS.split(","))), l = new HashSet<String>(Arrays.asList(LAUF.split(",")));
        if (f.contains(sport)) return FUSS_KMH;
        if (l.contains(sport)) return LAUF_KMH;
        return 0;
    }

    private double grenze = 0;
    private boolean ein = true;
    private final ArrayDeque<double[]> fenster = new ArrayDeque<double[]>();      // { t, lat, lon }
    private long letzte = 0, schnellAb = 0, langsamAb = 0, spaeterBis = 0;
    private boolean gefragt = false, offen = false;
    private double tempo = 0;

    /** Neue Aufzeichnung (oder Neustart des Prozesses): alles zurück, Grenze für diese Sportart. */
    public synchronized void starte(String sport) {
        grenze = grenzeKmh(sport);
        fenster.clear();
        letzte = 0; schnellAb = 0; langsamAb = 0; spaeterBis = 0;
        gefragt = false; offen = false; tempo = 0;
    }

    public synchronized void ein(boolean an) { ein = an; if (!an) offen = false; }

    /** Eine Ortung. Gibt true zurück, wenn jetzt (neu) gefragt werden soll. */
    public synchronized boolean fix(long t, double lat, double lon, float genauigkeit) {
        if (genauigkeit > MAX_UNGENAU_M) return false;
        if (letzte != 0 && t <= letzte) return false;
        if (letzte != 0 && t - letzte > LUECKE_MS) { fenster.clear(); schnellAb = 0; langsamAb = 0; }
        letzte = t;
        fenster.addLast(new double[]{t, lat, lon});
        while (fenster.size() > 2 && t - fenster.peekFirst()[0] > FENSTER_MS) fenster.removeFirst();
        if (grenze <= 0 || fenster.size() < 2) return false;
        double[] a = fenster.peekFirst();
        double m = 0, px = a[1], py = a[2];
        for (double[] p : fenster) { m += dist(px, py, p[1], p[2]); px = p[1]; py = p[2]; }
        double s = (t - a[0]) / 1000.0;
        if (s < 4) return false;
        tempo = m / s * 3.6;
        if (tempo > grenze) {
            langsamAb = 0;
            if (schnellAb == 0) schnellAb = t;
            if (!gefragt && !offen && ein && t - schnellAb >= MIN_MS && t >= spaeterBis) { offen = true; gefragt = true; return true; }
        } else {
            schnellAb = 0;
            if (langsamAb == 0) langsamAb = t;
            if (offen && t - langsamAb >= ERLEDIGT_MS) offen = false;
            if (t - langsamAb >= RUHE_MS) gefragt = false;
        }
        return false;
    }

    /** Wartet eine Frage auf Antwort? */
    public synchronized boolean frage() { return offen && ein; }
    /** Aktuelles geglättetes Tempo in km/h (0 vor der ersten Auswertung). */
    public synchronized double tempoKmh() { return tempo; }
    public synchronized double grenze() { return grenze; }

    /** „Weiter aufzeichnen“: bei dieser Fahrt nicht noch einmal fragen. */
    public synchronized void weiter() { offen = false; gefragt = true; }
    /** „In 30 Minuten wieder fragen“. now = Zeit wie bei den Ortungen (Millisekunden). */
    public synchronized void spaeter(long now) { offen = false; gefragt = false; spaeterBis = now + SPAETER_MS; }
    /** Die Aufzeichnung wird beendet: nichts mehr offen. */
    public synchronized void ende() { offen = false; }

    /** Entfernung in Metern (Haversine). */
    static double dist(double la1, double lo1, double la2, double lo2) {
        double r = 6371000, p1 = Math.toRadians(la1), p2 = Math.toRadians(la2), dp = p2 - p1, dl = Math.toRadians(lo2 - lo1);
        double h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
        return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
    }
}
