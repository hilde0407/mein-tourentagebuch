import de.tourentagebuch.app.FacePlan;
import java.util.ArrayList;
import java.util.List;

/** 2.28.1: Planung der Gesichtssuche (Größen, Ausschnitte, Annahme, Zusammenfassen) ohne Gerät prüfen. */
public class FacePlanCheck {
    static void check(boolean ok, String msg) {
        if (!ok) { System.err.println("FEHLER: " + msg); System.exit(1); }
    }

    public static void main(String[] a) {
        int[] f = FacePlan.fit(4000, 3000, 1600);
        check(f[0] == 1600 && f[1] == 1200, "fit 4:3 " + f[0] + "x" + f[1]);
        f = FacePlan.fit(2400, 1800, 960);
        check(f[0] == 960 && f[1] == 720, "fit 960");
        f = FacePlan.fit(480, 360, 1600);
        check(f[0] == 480 && f[1] == 360, "nie vergrößern");
        f = FacePlan.fit(1001, 667, 1000);
        check(f[0] % 2 == 0, "gerade Breite " + f[0]);
        f = FacePlan.fit(0, 5, 100);
        check(f[0] == 0 && f[1] == 0, "ohne Größe");

        // Ausschnitte: 1600x1200 -> 3 x 3 (x: 0, 480, 960; y: 0, 480, 560)
        int[][] t = FacePlan.tiles(1600, 1200);
        check(t.length == 9, "1600x1200 -> 9 Ausschnitte, ist " + t.length);
        checkCover(t, 1600, 1200);
        t = FacePlan.tiles(1200, 1600);
        check(t.length == 9, "Hochformat 9, ist " + t.length);
        checkCover(t, 1200, 1600);
        t = FacePlan.tiles(480, 360);
        check(t.length == 1 && t[0][2] == 480 && t[0][3] == 360, "kleines Bild ein Ausschnitt");
        t = FacePlan.tiles(640, 640);
        check(t.length == 1, "genau ein Ausschnitt");
        t = FacePlan.tiles(1601, 1200);      // ungerade Breite: Ausschnittbreiten bleiben gerade und decken alles
        for (int[] r : t) check(r[2] % 2 == 0, "gerade Breite im Ausschnitt");
        checkCover(t, 1601, 1200);
        t = FacePlan.tiles(4096, 1024);      // Panorama
        check(t.length <= FacePlan.MAX_TILES && t.length >= 6, "Panorama begrenzt: " + t.length);
        check(t[0][0] == 0 && t[t.length - 1][0] + t[t.length - 1][2] == 4096, "Panorama: beide Ränder dabei");
        t = FacePlan.tiles(20000, 20000);
        check(t.length <= FacePlan.MAX_TILES, "nie mehr als MAX_TILES: " + t.length);
        check(FacePlan.tiles(0, 10).length == 0, "ohne Größe keine Ausschnitte");

        // Annahme: strenger im Ausschnitt, Mindest-Augenabstand
        check(FacePlan.accept(0.42f, 20, false) && !FacePlan.accept(0.42f, 20, true), "Schwellen ganz/Ausschnitt");
        check(FacePlan.accept(0.6f, 20, true) && !FacePlan.accept(0.9f, 5, true) && !FacePlan.accept(0.9f, 5, false), "Augenabstand");
        check(!FacePlan.accept(Float.NaN, 20, false) && !FacePlan.accept(0.9f, Float.NaN, false), "NaN");

        // Zusammenfassen: dasselbe Gesicht in zwei Durchgängen = eines
        List<float[]> h = new ArrayList<>();
        h.add(new float[]{0.50f, 0.40f, 0.02f});
        h.add(new float[]{0.505f, 0.41f, 0.021f});
        h.add(new float[]{0.80f, 0.30f, 0.02f});
        h.add(new float[]{0.20f, 0.70f, 0.03f});
        List<Integer> k = FacePlan.distinct(h);
        check(k.size() == 3 && k.get(0) == 0 && k.get(1) == 2 && k.get(2) == 3, "zusammengefasst: " + k);
        check(FacePlan.distinct(new ArrayList<float[]>()).isEmpty(), "leer");
        check(FacePlan.report(0) == 0 && FacePlan.report(7) == 4 && FacePlan.report(2) == 2, "Meldung 0..4");
        System.out.println("FacePlanCheck: alles in Ordnung");
    }

    /** Jeder Bildpunkt (im Raster 40 px, dazu die letzte Zeile und Spalte) liegt in mindestens einem Ausschnitt, kein Ausschnitt ragt hinaus. */
    static void checkCover(int[][] t, int w, int h) {
        for (int[] r : t) check(r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= w && r[1] + r[3] <= h, "Ausschnitt ragt hinaus");
        for (int x = 0; x < w; x += (x + 40 >= w && x < w - 1 ? w - 1 - x : 40))
            for (int y = 0; y < h; y += (y + 40 >= h && y < h - 1 ? h - 1 - y : 40)) {
                boolean in = false;
                for (int[] r : t) if (x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]) in = true;
                check(in, "Lücke bei " + x + "," + y);
            }
    }
}
