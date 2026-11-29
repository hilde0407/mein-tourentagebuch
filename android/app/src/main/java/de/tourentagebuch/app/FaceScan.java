package de.tourentagebuch.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.PointF;
import android.media.FaceDetector;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/**
 * 2.28.1: Gesichtssuche auf dem Gerät mit dem eingebauten android.media.FaceDetector (keine Netzverbindung, keine Zusatzbibliothek).
 * Anders als vorher wird nicht nur das 480-Pixel-Vorschaubild geprüft, sondern die gespeicherte Kopie (bis 2400 Pixel): ganzes Bild in zwei
 * Größen und überlappende Ausschnitte in voller Auflösung (FacePlan). Die gespeicherten Kopien sind beim Import schon nach EXIF gedreht.
 * Grenze der Plattform: nur Gesichter von vorn, keine Rückenansichten, keine Ganzkörper-Erkennung („Person“).
 */
final class FaceScan {
    private FaceScan() {}

    /** Für die Oberfläche: Zahl 0..4 (bei frühem Abbruch „mindestens“), „-1“ bei jedem Fehler. */
    static String count(Context c, String id) {
        JSONObject o = scan(c, id, true);
        return o == null ? "-1" : String.valueOf(o.optInt("n", -1));
    }

    /** Für die Diagnose: vollständiger Durchlauf mit Treffern (Bruchteile der Bildgröße), Zeit und Durchgängen als JSON. */
    static String info(Context c, String id) {
        JSONObject o = scan(c, id, false);
        try { return (o != null ? o : new JSONObject().put("n", -1).put("fehler", "Foto nicht lesbar")).toString(); } catch (Exception e) { return "{\"n\":-1}"; }
    }

    private static File source(Context c, String id) {
        if (id == null || id.isEmpty() || id.contains("/") || id.contains("\\") || id.contains("..")) return null;
        File f = new File(Photos.dir(c), id + ".jpg");
        if (f.isFile()) return f;
        f = new File(Photos.thumbDir(c), id + ".jpg");
        return f.isFile() ? f : null;
    }

    private static Bitmap to565(Bitmap b) {
        if (b == null || b.getConfig() == Bitmap.Config.RGB_565) return b;
        Bitmap n = b.copy(Bitmap.Config.RGB_565, false);
        b.recycle();
        return n;
    }

    private static Bitmap scaled(Bitmap src, int maxLong) {
        int[] s = FacePlan.fit(src.getWidth(), src.getHeight(), maxLong);
        if (s[0] <= 0 || (s[0] == src.getWidth() && s[1] == src.getHeight())) return src;
        return to565(Bitmap.createScaledBitmap(src, s[0], s[1], true));
    }

    /** Ein Durchgang über ein Bild; ox/oy = Lage des Ausschnitts im Bezugsbild (bw x bh), auf das sich die Bruchteile beziehen. */
    private static void run(Bitmap bm, int ox, int oy, int bw, int bh, boolean tile, String stufe, List<float[]> hits, List<String> st, List<float[]> raw) {
        if (bm == null || bm.getWidth() < 2 || bm.getWidth() % 2 != 0 || bm.getHeight() < 2) return;
        FaceDetector.Face[] fs = new FaceDetector.Face[4];
        int n = new FaceDetector(bm.getWidth(), bm.getHeight(), 4).findFaces(bm, fs);
        float lng = Math.max(bw, bh);
        for (int i = 0; i < n && i < fs.length; i++) {
            FaceDetector.Face f = fs[i];
            if (f == null) continue;
            PointF mid = new PointF();
            f.getMidPoint(mid);
            float eyes = f.eyesDistance(), conf = f.confidence();
            if (!FacePlan.accept(conf, eyes, tile)) continue;
            hits.add(new float[]{(ox + mid.x) / bw, (oy + mid.y) / bh, eyes / lng});
            raw.add(new float[]{conf});
            st.add(stufe);
        }
    }

    /** Höchstens eine Suche zugleich (Speicher: je Foto bis zu etwa 10 MB Bitmap). */
    private static final Object LOCK = new Object();

    private static JSONObject scan(Context c, String id, boolean early) {
        synchronized (LOCK) { return scan0(c, id, early); }
    }

    private static JSONObject scan0(Context c, String id, boolean early) {
        long t0 = SystemClock.elapsedRealtime();
        Bitmap src = null, big = null, part = null;
        try {
            File f = source(c, id);
            if (f == null) return null;
            BitmapFactory.Options bo = new BitmapFactory.Options();
            bo.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(f.getAbsolutePath(), bo);
            if (bo.outWidth <= 0 || bo.outHeight <= 0) return null;
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inPreferredConfig = Bitmap.Config.RGB_565;      // der FaceDetector verlangt RGB_565
            o.inSampleSize = ImagePlan.sampleSize(bo.outWidth, bo.outHeight, FacePlan.TILE_SRC, ImagePlan.MAX_DECODE_PIXELS);
            try { src = to565(BitmapFactory.decodeFile(f.getAbsolutePath(), o)); }
            catch (OutOfMemoryError oom) { o.inSampleSize *= 2; src = to565(BitmapFactory.decodeFile(f.getAbsolutePath(), o)); }
            if (src == null) return null;
            big = scaled(src, FacePlan.TILE_SRC);
            if (big != src) src.recycle();
            src = null;
            List<float[]> hits = new ArrayList<>(), raw = new ArrayList<>();
            List<String> stufen = new ArrayList<>();
            int passes = 0;
            boolean cut = false;
            int bw = big.getWidth(), bh = big.getHeight();
            int[] sizes = {FacePlan.WHOLE_SMALL, FacePlan.WHOLE_BIG};
            for (int sz : sizes) {
                if (early && !hits.isEmpty()) break;
                if (SystemClock.elapsedRealtime() - t0 > FacePlan.BUDGET_MS) { cut = true; break; }
                Bitmap w = scaled(big, sz);
                try { run(w, 0, 0, w.getWidth(), w.getHeight(), false, "ganz " + sz, hits, stufen, raw); passes++; }
                finally { if (w != big && !w.isRecycled()) w.recycle(); }
            }
            if (!(early && !hits.isEmpty())) {
                for (int[] t : FacePlan.tiles(bw, bh)) {
                    if (early && !hits.isEmpty()) break;
                    if (SystemClock.elapsedRealtime() - t0 > FacePlan.BUDGET_MS) { cut = true; break; }
                    part = to565(Bitmap.createBitmap(big, t[0], t[1], t[2], t[3]));
                    try { run(part, t[0], t[1], bw, bh, true, "Ausschnitt", hits, stufen, raw); passes++; }
                    finally { if (part != null && part != big && !part.isRecycled()) part.recycle(); part = null; }
                }
            }
            List<Integer> keep = FacePlan.distinct(hits);
            JSONArray arr = new JSONArray();
            for (int k : keep) {
                float[] h = hits.get(k);
                arr.put(new JSONObject().put("x", Math.round(h[0] * 1000) / 1000.0).put("y", Math.round(h[1] * 1000) / 1000.0)
                        .put("r", Math.round(h[2] * 1000) / 1000.0).put("c", Math.round(raw.get(k)[0] * 100) / 100.0).put("stufe", stufen.get(k)));
            }
            return new JSONObject().put("n", FacePlan.report(keep.size())).put("v", FacePlan.VERSION).put("w", bo.outWidth).put("h", bo.outHeight)
                    .put("geprueft", bw + "x" + bh).put("durchgaenge", passes).put("ms", SystemClock.elapsedRealtime() - t0).put("abgebrochen", cut)
                    .put("frueh", early).put("treffer", arr);
        } catch (Throwable e) {
            AppLog.log("Gesichtssuche: " + e);
            return null;
        } finally {
            for (Bitmap b : new Bitmap[]{src, big, part}) if (b != null && !b.isRecycled()) b.recycle();
        }
    }
}
