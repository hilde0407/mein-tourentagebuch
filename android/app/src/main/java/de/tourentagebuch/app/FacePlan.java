package de.tourentagebuch.app;

import java.util.ArrayList;
import java.util.List;

/**
 * 2.28.1: Planung der Gesichtssuche (reine Rechenlogik, ohne Android-Klassen, damit sie ohne Gerät prüfbar ist).
 * Der eingebaute android.media.FaceDetector findet nur Gesichter von vorn und eher groß im Bild (grob ab einem Augenabstand von etwa 8 Pixeln).
 * Früher wurde nur das 480-Pixel-Vorschaubild geprüft; ein Wanderer als kleine Gestalt im Gelände hat darin ein Gesicht von wenigen Pixeln.
 * Jetzt: das ganze Bild in zwei Größen und dazu überlappende Ausschnitte (Kacheln) aus der gespeicherten Kopie, jeder Ausschnitt in voller Auflösung.
 */
public final class FacePlan {
    private FacePlan() {}

    /** Stand der Erkennung; wird am Foto gemerkt (fv), damit ältere Ergebnisse (1 = nur Vorschaubild) einmal neu geprüft werden. */
    public static final int VERSION = 2;
    /** Ganzes Bild in diesen langen Seiten (kleiner Schritt = wie bisher, größerer fängt mittlere Gesichter). */
    public static final int WHOLE_SMALL = 480, WHOLE_BIG = 960;
    /** Ausschnitte: Bild auf höchstens TILE_SRC lange Seite, Kantenlänge TILE, Schrittweite STEP (Überlappung 160 px), höchstens MAX_TILES. */
    public static final int TILE_SRC = 1600, TILE = 640, STEP = 480, MAX_TILES = 12;
    /** Mindest-Sicherheit des FaceDetectors: ganzes Bild / Ausschnitt (Ausschnitte strenger, weil mehr Stellen geprüft werden, z. B. Felsen). */
    public static final float CONF_WHOLE = 0.40f, CONF_TILE = 0.45f;
    /** Kleinster Augenabstand in Pixeln des geprüften Bildes. */
    public static final float MIN_EYES = 8f;
    /** Zeitbudget je Foto; danach wird mit dem bisherigen Stand abgeschlossen. */
    public static final long BUDGET_MS = 6000;

    /** Größe mit langer Seite höchstens maxLong, nie vergrößert, Breite gerade (FaceDetector verlangt das). */
    public static int[] fit(int w, int h, int maxLong) {
        if (w <= 0 || h <= 0) return new int[]{0, 0};
        double s = Math.min(1.0, (double) maxLong / Math.max(w, h));
        int nw = Math.max(2, (int) Math.round(w * s)), nh = Math.max(1, (int) Math.round(h * s));
        if (nw % 2 != 0) nw--;
        return new int[]{Math.max(2, nw), nh};
    }

    private static List<Integer> starts(int len, int tile, int step) {
        List<Integer> r = new ArrayList<>();
        if (len <= tile) { r.add(0); return r; }
        int p = 0;
        while (p + tile < len) { r.add(p); p += step; }
        r.add(len - tile);      // letzter Ausschnitt schließt bündig am Rand ab
        return r;
    }

    /** Ausschnitte {x, y, w, h} (w gerade) über ein Bild der Größe w x h; ist das Bild kleiner als ein Ausschnitt, ein einziger über alles. */
    public static int[][] tiles(int w, int h) {
        if (w <= 0 || h <= 0) return new int[0][];
        List<Integer> xs = starts(w, TILE, STEP), ys = starts(h, TILE, STEP);
        List<int[]> r = new ArrayList<>();
        for (int y : ys) for (int x : xs) {
            int tw = Math.min(TILE, w - x), th = Math.min(TILE, h - y);
            if (tw % 2 != 0) { if (x + tw < w) tw++; else tw--; }
            if (tw >= 2 && th >= 1) r.add(new int[]{x, y, tw, th});
        }
        // zu viele (sehr große Panoramen): am weitesten von der Mitte entfernte zuerst weglassen, erster und letzter bleiben
        while (r.size() > MAX_TILES) {
            int drop = -1; double best = -1;
            for (int i = 1; i < r.size() - 1; i++) {
                double pos = Math.abs((double) i / (r.size() - 1) - 0.5);
                if (pos > best) { drop = i; best = pos; }
            }
            if (drop < 0) break;
            r.remove(drop);
        }
        return r.toArray(new int[0][]);
    }

    /** Wird ein Treffer des FaceDetectors angenommen? eyes in Pixeln des geprüften Bildes. */
    public static boolean accept(float confidence, float eyes, boolean tile) {
        if (Float.isNaN(confidence) || Float.isNaN(eyes)) return false;
        return confidence >= (tile ? CONF_TILE : CONF_WHOLE) && eyes >= MIN_EYES;
    }

    /**
     * Gleiche Gesichter aus verschiedenen Durchgängen zusammenfassen. Eingabe je Treffer {x, y, r} in Bruchteilen der langen Bildseite
     * (Mitte und Augenabstand, bezogen auf das ganze Bild); zwei Treffer sind dasselbe Gesicht, wenn der Abstand der Mitten kleiner ist als
     * das Doppelte des größeren Augenabstands. Gibt je Gesicht den Index des ersten Treffers zurück.
     */
    public static List<Integer> distinct(List<float[]> hits) {
        List<Integer> keep = new ArrayList<>();
        for (int i = 0; i < hits.size(); i++) {
            float[] a = hits.get(i);
            boolean dup = false;
            for (int k : keep) {
                float[] b = hits.get(k);
                float dx = a[0] - b[0], dy = a[1] - b[1], lim = 2f * Math.max(a[2], b[2]);
                if (dx * dx + dy * dy < lim * lim) { dup = true; break; }
            }
            if (!dup) keep.add(i);
        }
        return keep;
    }

    /** Zahl, die an die Oberfläche geht: 0..4 (mindestens so viele Gesichter); „-1“ gibt es nur bei einem Fehler. */
    public static int report(int distinct) { return Math.max(0, Math.min(4, distinct)); }
}
