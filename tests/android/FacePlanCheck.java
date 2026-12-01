import de.tourentagebuch.app.FacePlan;
import java.util.ArrayList;
import java.util.List;

/** 2.28.1/2.39.0: Planung der Gesichtssuche (Größen, Ausschnitte, Plausibilitätsfilter, Zusammenführen) ohne Gerät und ohne ML Kit prüfen. */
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

        // Ausschnitte (TILE 1024, STEP 768): 2400x1800 -> x: 0, 768, 1376; y: 0, 768 -> 6
        int[][] t = FacePlan.tiles(2400, 1800);
        check(t.length == 6, "2400x1800 -> 6 Ausschnitte, ist " + t.length);
        checkCover(t, 2400, 1800);
        t = FacePlan.tiles(1800, 2400);
        check(t.length == 6, "Hochformat 6, ist " + t.length);
        checkCover(t, 1800, 2400);
        t = FacePlan.tiles(1600, 1200);
        check(t.length == 4, "1600x1200 -> 4 Ausschnitte, ist " + t.length);
        checkCover(t, 1600, 1200);
        for (int[] r : t) check(r[2] <= FacePlan.TILE && r[3] <= FacePlan.TILE, "Ausschnitt nie größer als TILE");
        t = FacePlan.tiles(480, 360);
        check(t.length == 1 && t[0][2] == 480 && t[0][3] == 360, "kleines Bild ein Ausschnitt");
        t = FacePlan.tiles(1024, 1024);
        check(t.length == 1, "genau ein Ausschnitt");
        t = FacePlan.tiles(2401, 1800);      // ungerade Breite: Ausschnittbreiten bleiben gerade und decken alles
        for (int[] r : t) check(r[2] % 2 == 0, "gerade Breite im Ausschnitt");
        checkCover(t, 2401, 1800);
        t = FacePlan.tiles(2400, 600);       // Panorama (4096x1024 wird auf 2400 Pixel verkleinert)
        check(t.length == 3 && t[0][0] == 0 && t[t.length - 1][0] + t[t.length - 1][2] == 2400, "Panorama: 3 Ausschnitte, beide Ränder dabei: " + t.length);
        checkCover(t, 2400, 600);
        // Überlappung: benachbarte Ausschnitte überlappen um mindestens TILE - STEP (Kopf an der Naht)
        t = FacePlan.tiles(2400, 1024);
        check(t[1][0] - t[0][0] <= FacePlan.STEP && t[0][0] + t[0][2] - t[1][0] >= FacePlan.TILE - FacePlan.STEP, "Überlappung ≥ 256 px");
        t = FacePlan.tiles(20000, 20000);
        check(t.length <= FacePlan.MAX_TILES, "nie mehr als MAX_TILES: " + t.length);
        check(FacePlan.tiles(0, 10).length == 0, "ohne Größe keine Ausschnitte");

        // Plausibilitätsfilter
        check(FacePlan.VERSION == 3 && FacePlan.SRC_LONG == 2400, "Stand 3");
        check(FacePlan.MIN_FACE_WHOLE >= 0.05f && FacePlan.MIN_FACE_WHOLE <= 0.08f && FacePlan.MIN_FACE_TILE >= 0.05f && FacePlan.MIN_FACE_TILE <= 0.08f, "minFaceSize 0,05 bis 0,08");
        int W = 2400, H = 1800;
        check(FacePlan.reject(face(), W, H, 2400) == null, "gutes Gesicht angenommen");
        FacePlan.Cand c = face(); c.right = c.left + 20; c.bottom = c.top + 20;
        check("klein_px".equals(FacePlan.reject(c, W, H, 2400)), "zu klein in Pixeln");
        c = face(); c.right = c.left + 27; c.bottom = c.top + 27;
        check("klein_px".equals(FacePlan.reject(c, W, H, 2400)), "27 px zu klein");
        c = face(); c.right = c.left + 36; c.bottom = c.top + 36; c.eyeDist = 14f;
        check(FacePlan.reject(c, 1024, 1024, 2400) == null, "36 px (1,5 % von 2400) gerade genug");
        c = face(); c.right = c.left + 30; c.bottom = c.top + 30;
        check("klein_rel".equals(FacePlan.reject(c, 1024, 1024, 4096)), "zu klein im Verhältnis zum ganzen Bild (4096 breit): " + FacePlan.reject(c, 1024, 1024, 4096));
        c = face(); c.right = c.left + 200; c.bottom = c.top + 100;
        check("format".equals(FacePlan.reject(c, W, H, 2400)), "Seitenverhältnis 2,0");
        c = face(); c.right = c.left + 80; c.bottom = c.top + 200;
        check("format".equals(FacePlan.reject(c, W, H, 2400)), "Seitenverhältnis 0,4");
        c = face(); c.right = c.left + 72; c.bottom = c.top + 120;     // 0,6 gerade noch
        check(FacePlan.reject(c, W, H, 2400) == null, "Seitenverhältnis 0,6 gilt noch");
        c = face(); c.right = c.left + 140; c.bottom = c.top + 100;    // 1,4 gerade noch
        check(FacePlan.reject(c, W, H, 2400) == null, "Seitenverhältnis 1,4 gilt noch");
        c = face(); c.yaw = 61;
        check("winkel".equals(FacePlan.reject(c, W, H, 2400)), "Yaw 61");
        c = face(); c.yaw = -60; c.eyes = 1;
        check(FacePlan.reject(c, W, H, 2400) == null, "Yaw -60 mit einem Auge (Profil) gilt noch");
        c = face(); c.roll = 46;
        check("winkel".equals(FacePlan.reject(c, W, H, 2400)), "Roll 46");
        c = face(); c.roll = -45;
        check(FacePlan.reject(c, W, H, 2400) == null, "Roll -45 gilt noch");
        c = face(); c.eyes = 1;
        check("landmarken".equals(FacePlan.reject(c, W, H, 2400)), "von vorn mit nur einem Auge");
        c = face(); c.eyes = 1; c.yaw = 36;
        check(FacePlan.reject(c, W, H, 2400) == null, "ab 35 Grad genügt ein Auge");
        c = face(); c.eyes = 0;
        check("landmarken".equals(FacePlan.reject(c, W, H, 2400)), "ohne Augen");
        c = face(); c.noseOrMouth = false;
        check("landmarken".equals(FacePlan.reject(c, W, H, 2400)), "ohne Nase und Mund");
        c = face(); c.eyeDist = 0.05f * c.width();
        check("augenabstand".equals(FacePlan.reject(c, W, H, 2400)), "Augen viel zu eng");
        c = face(); c.eyeDist = 0.9f * c.width();
        check("augenabstand".equals(FacePlan.reject(c, W, H, 2400)), "Augen viel zu weit");
        c = face(); c.landmarksInBox = false;
        check("landmarken_ausserhalb".equals(FacePlan.reject(c, W, H, 2400)), "Landmarken außerhalb der Box");
        // Fläche > 90 % ohne Landmarken (Struktur über das ganze Bild)
        c = face(); c.left = 0; c.top = 0; c.right = 1024; c.bottom = 1024; c.eyes = 0; c.noseOrMouth = false;
        check("flaeche".equals(FacePlan.reject(c, 1024, 1024, 2400)), "füllt das Bild, ohne Landmarken");
        c = face(); c.left = 0; c.top = 0; c.right = 1024; c.bottom = 1024; c.eyeDist = 400f;     // Nahaufnahme mit Landmarken: erlaubt
        check(FacePlan.reject(c, 1024, 1024, 2400) == null, "Nahaufnahme mit Landmarken");
        c = face(); c.yaw = Float.NaN;
        check("ungueltig".equals(FacePlan.reject(c, W, H, 2400)) && "ungueltig".equals(FacePlan.reject(null, W, H, 2400)) && "ungueltig".equals(FacePlan.reject(face(), 0, H, 2400)), "ungültig");
        c = face(); c.right = c.left; check("ungueltig".equals(FacePlan.reject(c, W, H, 2400)), "Breite 0");

        // Zusammenführen (NMS): dasselbe Gesicht in zwei Durchgängen = eines, das größere bleibt
        List<float[]> h = new ArrayList<>();
        h.add(new float[]{500, 400, 600, 500});          // ganz
        h.add(new float[]{505, 395, 612, 506});          // Ausschnitt, fast gleich, etwas größer
        h.add(new float[]{800, 300, 900, 400});          // anderes Gesicht
        h.add(new float[]{210, 700, 310, 800});          // anderes Gesicht
        h.add(new float[]{810, 310, 850, 360});          // klein, liegt in Nr. 2 (abgeschnitten/Teil)
        List<Integer> k = FacePlan.nms(h);
        check(k.size() == 3 && k.contains(1) && !k.contains(0) && k.contains(2) && k.contains(3) && !k.contains(4), "NMS: " + k);
        // Nachbarn berühren sich nur: beide bleiben
        h = new ArrayList<>();
        h.add(new float[]{0, 0, 100, 100}); h.add(new float[]{100, 0, 200, 100});
        k = FacePlan.nms(h);
        check(k.size() == 2 && k.contains(0) && k.contains(1), "NMS: berührende Gesichter bleiben getrennt: " + k);
        // Überlappung knapp unter der Schwelle (IOU 0,25): zwei Gesichter
        h = new ArrayList<>();
        h.add(new float[]{0, 0, 100, 100}); h.add(new float[]{60, 0, 160, 100});
        check(FacePlan.nms(h).size() == 2, "IOU 0,25 = zwei Gesichter");
        h.set(1, new float[]{40, 0, 140, 100});          // IOU 0,43
        check(FacePlan.nms(h).size() == 1, "IOU 0,43 = ein Gesicht");
        check(FacePlan.nms(new ArrayList<float[]>()).isEmpty(), "leer");
        h = new ArrayList<>(); h.add(new float[]{5, 5, 5, 5}); h.add(new float[]{5, 5, 5, 5});
        check(FacePlan.nms(h).size() >= 1, "leere Boxen stürzen nicht ab");
        check(FacePlan.report(0) == 0 && FacePlan.report(7) == 4 && FacePlan.report(2) == 2, "Meldung 0..4");

        // EXIF-Drehung
        check(FacePlan.exifDegrees(1) == 0 && FacePlan.exifDegrees(6) == 90 && FacePlan.exifDegrees(3) == 180 && FacePlan.exifDegrees(8) == 270 && FacePlan.exifDegrees(0) == 0 && FacePlan.exifDegrees(99) == 0, "EXIF-Drehung");
        System.out.println("FacePlanCheck: alles in Ordnung");
    }

    /** Ein gutes, frontales Gesicht 100 x 100 px mit beiden Augen (Abstand 40 px), Nase und Mund, in der Bildmitte. */
    static FacePlan.Cand face() {
        FacePlan.Cand c = new FacePlan.Cand();
        c.left = 1000; c.top = 700; c.right = 1100; c.bottom = 800;
        c.yaw = 5; c.roll = -3; c.eyes = 2; c.noseOrMouth = true; c.eyeDist = 40f; c.landmarksInBox = true;
        return c;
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
