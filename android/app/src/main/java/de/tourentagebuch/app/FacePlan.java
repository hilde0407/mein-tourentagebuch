package de.tourentagebuch.app;

import java.util.ArrayList;
import java.util.List;

/**
 * 2.39.0: Planung und Plausibilitätsprüfung der Gesichtssuche (reine Rechenlogik, ohne Android- und ML-Kit-Klassen, damit sie ohne Gerät prüfbar ist).
 * Der Detektor ist seit 2.39.0 Google ML Kit Face Detection (gebündeltes Modell, ohne Netz). Bis 2.38.0 war es der alte android.media.FaceDetector
 * (nur von vorn, nur große Gesichter, keine Sicherheit, viele Falschtreffer in Fels, Wolken und Laub).
 * Ablauf (FaceScan): das ganze Bild in guter Auflösung, dazu überlappende Ausschnitte (Kacheln) für weit entfernte Gesichter; jeder Treffer muss
 * den Plausibilitätsfilter {@link #reject} bestehen; gleiche Gesichter aus verschiedenen Durchgängen werden mit {@link #nms} zusammengeführt.
 */
public final class FacePlan {
    private FacePlan() {}

    /** Stand der Erkennung; wird am Foto gemerkt (fv). 1 = nur Vorschaubild, 2 = alter FaceDetector mit Ausschnitten, 3 = ML Kit mit Plausibilitätsfilter (2.39.0). */
    public static final int VERSION = 3;
    /** Das Bild wird auf diese lange Seite gebracht (gespeicherte Kopien sind höchstens 2.400 Pixel, Panoramen bis 4.096 werden verkleinert); nie vergrößert. */
    public static final int SRC_LONG = 2400;
    /** Ausschnitte: Kantenlänge TILE, Schrittweite STEP (Überlappung 256 px, genug für einen Kopf an der Naht), höchstens MAX_TILES. */
    public static final int TILE = 1024, STEP = 768, MAX_TILES = 12;
    /**
     * Kleinste Gesichtsgröße für ML Kit (Verhältnis Kopfbreite zu Bildbreite). Ganzes Bild 5 %: bei 2.400 Pixeln etwa 120 Pixel; kleinere Werte machen ML Kit
     * langsamer und liefern am ganzen Bild mehr Rauschen. Ausschnitt 5 % von 1.024 Pixeln = etwa 51 Pixel (2 % des ganzen Bildes): so kommen auch Gesichter
     * in Gruppenfotos und von Wanderern in einiger Entfernung. Kleiner geht nicht sinnvoll: Google empfiehlt für sichere Treffer etwa 100 Pixel je Gesicht.
     */
    public static final float MIN_FACE_WHOLE = 0.05f, MIN_FACE_TILE = 0.05f;
    /** Zeitbudget je Foto; danach wird mit dem bisherigen Stand abgeschlossen. */
    public static final long BUDGET_MS = 8000;

    // ---- Plausibilitätsfilter (je Schwelle ein Grund, siehe reject) ----
    /** Kleinste Gesichtsbreite in Pixeln des geprüften Bildes (nach der Skalierung) und im Verhältnis zur langen Seite des ganzen Bildes. */
    public static final int MIN_BOX_PX = 28;
    public static final float MIN_BOX_REL = 0.015f;
    /** Seitenverhältnis Breite / Höhe der Box: echte Köpfe liegen eng darum; Streifen und Spalten im Fels nicht. */
    public static final float MIN_ASPECT = 0.6f, MAX_ASPECT = 1.4f;
    /** Kopfdrehung in Grad: Euler-Winkel Y (seitlich) und Z (Neigung). Bei mehr ist das Gesicht kaum noch zu sehen und die Treffer sind meist Zufall. */
    public static final float MAX_YAW = 60f, MAX_ROLL = 45f;
    /** Ab dieser Seitendrehung genügt ein sichtbares Auge (Profil), davor müssen beide Augen gefunden sein. */
    public static final float YAW_TWO_EYES = 35f;
    /** Ein Gesicht, das mehr als 90 % des Bildes füllt, gilt nur mit Augen und Nase oder Mund als Gesicht (sonst Struktur über das ganze Bild). */
    public static final float MAX_AREA = 0.90f;
    /** Augenabstand im Verhältnis zur Boxbreite (bei beiden Augen): bei echten Gesichtern etwa 0,3 bis 0,5. */
    public static final float MIN_EYE_RATIO = 0.15f, MAX_EYE_RATIO = 0.75f;
    /** Landmarken dürfen höchstens so weit (Anteil der Boxgröße) außerhalb der Box liegen. */
    public static final float LANDMARK_SLACK = 0.10f;
    /** Zusammenführen (nms): gleiche Fläche ab IOU, oder ein kleiner Treffer liegt zu CONTAIN in einem größeren (am Ausschnittsrand abgeschnitten). */
    public static final float NMS_IOU = 0.35f, NMS_CONTAIN = 0.70f;

    /** Ein Treffer des Detektors in Pixeln des geprüften Bildes (Ausschnitt oder ganzes Bild), unabhängig von ML-Kit-Klassen. */
    public static final class Cand {
        public float left, top, right, bottom;
        public float yaw, roll;
        /** Zahl gefundener Augen (0..2) und ob Nase oder Mund gefunden wurden. */
        public int eyes;
        public boolean noseOrMouth;
        /** Abstand der Augen in Pixeln (nur bei zwei Augen, sonst NaN). */
        public float eyeDist = Float.NaN;
        /** Liegen alle gefundenen Landmarken innerhalb der Box (mit Toleranz LANDMARK_SLACK)? */
        public boolean landmarksInBox = true;
        public float width() { return right - left; }
        public float height() { return bottom - top; }
    }

    /**
     * Plausibilitätsfilter. Gibt null zurück, wenn der Treffer angenommen wird, sonst den Grund: ungueltig, klein_px, klein_rel, format, winkel, flaeche,
     * landmarken, augenabstand, landmarken_ausserhalb. imgW/imgH = Größe des geprüften Bildes (Ausschnitt oder ganzes Bild), fullLong = lange Seite des ganzen Bildes.
     */
    public static String reject(Cand f, int imgW, int imgH, int fullLong) {
        if (f == null || imgW <= 0 || imgH <= 0 || fullLong <= 0) return "ungueltig";
        float w = f.width(), h = f.height();
        if (Float.isNaN(w) || Float.isNaN(h) || Float.isNaN(f.yaw) || Float.isNaN(f.roll) || w <= 0 || h <= 0) return "ungueltig";
        if (w < MIN_BOX_PX || h < MIN_BOX_PX) return "klein_px";
        if (w < MIN_BOX_REL * fullLong) return "klein_rel";
        float asp = w / h;
        if (asp < MIN_ASPECT || asp > MAX_ASPECT) return "format";
        if (Math.abs(f.yaw) > MAX_YAW || Math.abs(f.roll) > MAX_ROLL) return "winkel";
        boolean lm = f.eyes >= 1 && f.noseOrMouth;
        if ((double) w * h / ((double) imgW * imgH) > MAX_AREA && !lm) return "flaeche";
        int needEyes = Math.abs(f.yaw) <= YAW_TWO_EYES ? 2 : 1;
        if (f.eyes < needEyes || !f.noseOrMouth) return "landmarken";
        if (f.eyes >= 2 && !Float.isNaN(f.eyeDist)) {
            float r = f.eyeDist / w;
            if (r < MIN_EYE_RATIO || r > MAX_EYE_RATIO) return "augenabstand";
        }
        if (!f.landmarksInBox) return "landmarken_ausserhalb";
        return null;
    }

    /** Gleiche Gesichter aus verschiedenen Durchgängen zusammenführen. Boxen {links, oben, rechts, unten} im selben Bezugsbild; Rückgabe: Indizes der behaltenen, größere Boxen zuerst. */
    public static List<Integer> nms(List<float[]> boxes) {
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < boxes.size(); i++) order.add(i);
        final List<float[]> b = boxes;
        order.sort((x, y) -> {
            int c = Float.compare(area(b.get(y)), area(b.get(x)));
            return c != 0 ? c : Integer.compare(x, y);
        });
        List<Integer> keep = new ArrayList<>();
        for (int i : order) {
            boolean dup = false;
            for (int k : keep) {
                float inter = inter(b.get(i), b.get(k));
                float ai = area(b.get(i)), ak = area(b.get(k));
                float union = ai + ak - inter;
                if (union > 0 && inter / union >= NMS_IOU) { dup = true; break; }
                if (ai > 0 && inter / Math.min(ai, ak) >= NMS_CONTAIN) { dup = true; break; }
            }
            if (!dup) keep.add(i);
        }
        return keep;
    }

    private static float area(float[] r) { return Math.max(0f, r[2] - r[0]) * Math.max(0f, r[3] - r[1]); }

    private static float inter(float[] a, float[] c) {
        float w = Math.min(a[2], c[2]) - Math.max(a[0], c[0]), h = Math.min(a[3], c[3]) - Math.max(a[1], c[1]);
        return w > 0 && h > 0 ? w * h : 0f;
    }

    /** Drehung in Grad (im Uhrzeigersinn), mit der ein Bild nach seinem EXIF-Wert aufrecht steht (Werte von ExifInterface.TAG_ORIENTATION; Spiegelung bleibt unberücksichtigt). */
    public static int exifDegrees(int orientation) {
        switch (orientation) {
            case 3: case 4: return 180;
            case 6: case 7: return 90;
            case 8: case 5: return 270;
            default: return 0;
        }
    }

    /** Größe mit langer Seite höchstens maxLong, nie vergrößert, Breite gerade. */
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
        int last = len - tile;      // letzter Ausschnitt schließt bündig am Rand ab
        // liegt der vorletzte fast an derselben Stelle (höchstens (TILE-STEP)/2 davor), entfällt er: gleicher Ausschnitt zweimal kostet nur Zeit, die Überlappung bleibt ≥ 128 px
        if (r.size() >= 2 && last - r.get(r.size() - 1) <= (tile - step) / 2) r.remove(r.size() - 1);
        r.add(last);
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

    /** Zahl, die an die Oberfläche geht: 0..4 (mindestens so viele Gesichter); „-1“ gibt es nur bei einem Fehler. */
    public static int report(int distinct) { return Math.max(0, Math.min(4, distinct)); }
}
