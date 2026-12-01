package de.tourentagebuch.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.graphics.PointF;
import android.graphics.Rect;
import android.media.ExifInterface;
import android.os.SystemClock;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.Face;
import com.google.mlkit.vision.face.FaceDetection;
import com.google.mlkit.vision.face.FaceDetector;
import com.google.mlkit.vision.face.FaceDetectorOptions;
import com.google.mlkit.vision.face.FaceLandmark;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * 2.39.0: Gesichtssuche auf dem Gerät mit Google ML Kit Face Detection (gebündeltes Modell: com.google.mlkit:face-detection, keine Netzverbindung,
 * kein Download über Google Play Services). Ablauf: gespeicherte Kopie (lange Seite höchstens FacePlan.SRC_LONG) als ARGB_8888 laden, nach EXIF aufrichten,
 * ganzes Bild prüfen, dann überlappende Ausschnitte für weit entfernte Gesichter; jeder Treffer läuft durch FacePlan.reject (Plausibilitätsfilter),
 * gleiche Gesichter werden mit FacePlan.nms zusammengeführt. Läuft im Hintergrundthread der Brücke; Tasks.await wartet dort auf ML Kit.
 * Kein Rückfall auf den alten android.media.FaceDetector: er war die Quelle der Falschtreffer, und ein Ergebnis von ihm dürfte nicht als „Stand 3“ gelten.
 * Läuft ML Kit nicht, gibt die Suche „nicht möglich“ zurück (die Oberfläche merkt dann nichts am Foto und versucht es später wieder).
 */
final class FaceScan {
    private FaceScan() {}

    static final String NICHT_MOEGLICH = "Gesichtssuche auf diesem Gerät nicht möglich";
    private static final long AWAIT_S = 30;

    private static volatile FaceDetector whole, tiles;
    /** Gesetzt, wenn ML Kit selbst nicht startet (Klasse oder native Bibliothek fehlt, Modell nicht ladbar); gilt bis zum nächsten Start der App. */
    private static volatile String unavailable;

    /** Für die Oberfläche: Zahl 0..4 (bei frühem Abbruch „mindestens“), „-1“ bei jedem Fehler. */
    static String count(Context c, String id) {
        JSONObject o = scan(c, id, true);
        return o == null ? "-1" : String.valueOf(o.optInt("n", -1));
    }

    /** Für die Diagnose: vollständiger Durchlauf mit Treffern (Bruchteile der Bildgröße), verworfenen Treffern, Zeit und Durchgängen als JSON. */
    static String info(Context c, String id) {
        JSONObject o = scan(c, id, false);
        try {
            if (o != null) return o.toString();
            return new JSONObject().put("n", -1).put("fehler", unavailable != null ? NICHT_MOEGLICH : "Foto nicht lesbar").toString();
        } catch (Exception e) { return "{\"n\":-1}"; }
    }

    private static File source(Context c, String id) {
        if (id == null || id.isEmpty() || id.contains("/") || id.contains("\\") || id.contains("..")) return null;
        File f = new File(Photos.dir(c), id + ".jpg");
        if (f.isFile()) return f;
        f = new File(Photos.thumbDir(c), id + ".jpg");
        return f.isFile() ? f : null;
    }

    private static FaceDetector detector(boolean tile) {
        FaceDetector d = tile ? tiles : whole;
        if (d != null) return d;
        synchronized (LOCK) {
            d = tile ? tiles : whole;
            if (d == null) {
                // ACCURATE: genauer als FAST, besonders bei kleinen und leicht gedrehten Gesichtern. Landmarken ALL: für den Plausibilitätsfilter
                // (Augen, Nase, Mund). Keine Klassifikation, keine Konturen, kein Tracking (Einzelbilder).
                d = FaceDetection.getClient(new FaceDetectorOptions.Builder()
                        .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                        .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
                        .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_NONE)
                        .setContourMode(FaceDetectorOptions.CONTOUR_MODE_NONE)
                        .setMinFaceSize(tile ? FacePlan.MIN_FACE_TILE : FacePlan.MIN_FACE_WHOLE)
                        .build());
                if (tile) tiles = d; else whole = d;
            }
            return d;
        }
    }

    private static Bitmap upright(Bitmap b, int degrees) {
        if (b == null || degrees == 0) return b;
        Matrix m = new Matrix();
        m.postRotate(degrees);
        Bitmap r = Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
        if (r != b) b.recycle();
        return r;
    }

    private static Bitmap scaled(Bitmap src, int maxLong) {
        int[] s = FacePlan.fit(src.getWidth(), src.getHeight(), maxLong);
        if (s[0] <= 0 || (s[0] == src.getWidth() && s[1] == src.getHeight())) return src;
        Bitmap n = Bitmap.createScaledBitmap(src, s[0], s[1], true);
        if (n != src) src.recycle();
        return n;
    }

    private static PointF pos(Face f, int type) {
        FaceLandmark l = f.getLandmark(type);
        return l == null ? null : l.getPosition();
    }

    private static boolean inBox(PointF p, Rect r) {
        if (p == null) return true;
        float sx = r.width() * FacePlan.LANDMARK_SLACK, sy = r.height() * FacePlan.LANDMARK_SLACK;
        return p.x >= r.left - sx && p.x <= r.right + sx && p.y >= r.top - sy && p.y <= r.bottom + sy;
    }

    private static FacePlan.Cand cand(Face f) {
        Rect r = f.getBoundingBox();
        FacePlan.Cand c = new FacePlan.Cand();
        c.left = r.left; c.top = r.top; c.right = r.right; c.bottom = r.bottom;
        c.yaw = f.getHeadEulerAngleY();
        c.roll = f.getHeadEulerAngleZ();
        PointF le = pos(f, FaceLandmark.LEFT_EYE), re = pos(f, FaceLandmark.RIGHT_EYE);
        PointF nose = pos(f, FaceLandmark.NOSE_BASE), mb = pos(f, FaceLandmark.MOUTH_BOTTOM), ml = pos(f, FaceLandmark.MOUTH_LEFT), mr = pos(f, FaceLandmark.MOUTH_RIGHT);
        c.eyes = (le != null ? 1 : 0) + (re != null ? 1 : 0);
        c.noseOrMouth = nose != null || mb != null || ml != null || mr != null;
        if (le != null && re != null) c.eyeDist = (float) Math.hypot(le.x - re.x, le.y - re.y);
        c.landmarksInBox = inBox(le, r) && inBox(re, r) && inBox(nose, r) && inBox(mb, r) && inBox(ml, r) && inBox(mr, r);
        return c;
    }

    /**
     * Ein Durchgang über ein Bild; ox/oy = Lage des Ausschnitts im Gesamtbild (bw x bh), auf das sich Boxen und Bruchteile beziehen.
     * Treffer: boxes {l,t,r,b} in Pixeln des Gesamtbildes, hits {x, y, r, b, yaw} (Mitte und Augenabstand/Boxbreite als Bruchteil der langen Seite).
     */
    private static void run(Bitmap bm, int ox, int oy, int bw, int bh, boolean tile, List<float[]> boxes, List<float[]> hits, List<String> st, Map<String, Integer> rej) throws Exception {
        List<Face> fs = Tasks.await(detector(tile).process(InputImage.fromBitmap(bm, 0)), AWAIT_S, TimeUnit.SECONDS);
        float lng = Math.max(bw, bh);
        for (Face f : fs) {
            FacePlan.Cand c = cand(f);
            String why = FacePlan.reject(c, bm.getWidth(), bm.getHeight(), (int) lng);
            if (why != null) { Integer n = rej.get(why); rej.put(why, n == null ? 1 : n + 1); continue; }
            float w = c.width();
            float eyes = Float.isNaN(c.eyeDist) ? 0.4f * w : c.eyeDist;      // ein Auge (Profil): grob 0,4 der Boxbreite
            boxes.add(new float[]{ox + c.left, oy + c.top, ox + c.right, oy + c.bottom});
            hits.add(new float[]{(ox + (c.left + c.right) / 2f) / bw, (oy + (c.top + c.bottom) / 2f) / bh, eyes / lng, w / lng, c.yaw});
            st.add(tile ? "Ausschnitt" : "ganz");
        }
    }

    /** Höchstens eine Suche zugleich (Speicher: je Foto bis zu etwa 20 MB Bitmap, ML Kit hält zudem eigene Puffer). */
    private static final Object LOCK = new Object();

    private static JSONObject scan(Context c, String id, boolean early) {
        if (unavailable != null) return null;
        synchronized (LOCK) { return scan0(c, id, early); }
    }

    private static JSONObject scan0(Context c, String id, boolean early) {
        long t0 = SystemClock.elapsedRealtime();
        Bitmap big = null, part = null;
        try {
            File f = source(c, id);
            if (f == null) return null;
            BitmapFactory.Options bo = new BitmapFactory.Options();
            bo.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(f.getAbsolutePath(), bo);
            if (bo.outWidth <= 0 || bo.outHeight <= 0) return null;
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inPreferredConfig = Bitmap.Config.ARGB_8888;      // ML Kit verlangt ARGB_8888
            o.inSampleSize = ImagePlan.sampleSize(bo.outWidth, bo.outHeight, FacePlan.SRC_LONG, ImagePlan.MAX_DECODE_PIXELS);
            try { big = BitmapFactory.decodeFile(f.getAbsolutePath(), o); }
            catch (OutOfMemoryError oom) { o.inSampleSize *= 2; big = BitmapFactory.decodeFile(f.getAbsolutePath(), o); }
            if (big == null) return null;
            // Gespeicherte Kopien sind schon aufrecht (beim Import nach EXIF gedreht, ohne EXIF gespeichert); steht doch ein Wert drin, richten wir auf.
            // Wir drehen das Bild selbst und geben ML Kit 0 Grad: so liegen alle Boxen eindeutig im aufrechten Bild.
            int rot = 0;
            try { rot = FacePlan.exifDegrees(new ExifInterface(f.getAbsolutePath()).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)); }
            catch (Exception ignore) { /* ohne EXIF: aufrecht */ }
            big = upright(scaled(big, FacePlan.SRC_LONG), rot);
            List<float[]> boxes = new ArrayList<>(), hits = new ArrayList<>();
            List<String> stufen = new ArrayList<>();
            Map<String, Integer> rej = new LinkedHashMap<>();
            int passes = 0;
            boolean cut = false;
            int bw = big.getWidth(), bh = big.getHeight();
            run(big, 0, 0, bw, bh, false, boxes, hits, stufen, rej);
            passes++;
            if (!(early && !hits.isEmpty())) {
                for (int[] t : FacePlan.tiles(bw, bh)) {
                    if (early && !hits.isEmpty()) break;
                    if (SystemClock.elapsedRealtime() - t0 > FacePlan.BUDGET_MS) { cut = true; break; }
                    part = Bitmap.createBitmap(big, t[0], t[1], t[2], t[3]);
                    try { run(part, t[0], t[1], bw, bh, true, boxes, hits, stufen, rej); passes++; }
                    finally { if (part != null && part != big && !part.isRecycled()) part.recycle(); part = null; }
                }
            }
            List<Integer> keep = FacePlan.nms(boxes);
            JSONArray arr = new JSONArray();
            for (int k : keep) {
                float[] h = hits.get(k);
                arr.put(new JSONObject().put("x", Math.round(h[0] * 1000) / 1000.0).put("y", Math.round(h[1] * 1000) / 1000.0)
                        .put("r", Math.round(h[2] * 1000) / 1000.0).put("b", Math.round(h[3] * 1000) / 1000.0)
                        .put("yaw", Math.round(h[4])).put("stufe", stufen.get(k)));
            }
            JSONObject verw = new JSONObject();
            for (Map.Entry<String, Integer> e : rej.entrySet()) verw.put(e.getKey(), e.getValue());
            return new JSONObject().put("n", FacePlan.report(keep.size())).put("v", FacePlan.VERSION).put("w", bo.outWidth).put("h", bo.outHeight)
                    .put("geprueft", bw + "x" + bh).put("durchgaenge", passes).put("ms", SystemClock.elapsedRealtime() - t0).put("abgebrochen", cut)
                    .put("frueh", early).put("treffer", arr).put("verworfen", verw);
        } catch (Throwable e) {
            // ML Kit selbst nicht startbar (fehlende Klasse oder native Bibliothek, Modell nicht ladbar): nicht jedes Foto neu versuchen, einmal protokollieren
            Throwable root = e;
            while (root.getCause() != null && root.getCause() != root) root = root.getCause();
            if (e instanceof LinkageError || root instanceof LinkageError || e instanceof com.google.mlkit.common.MlKitException || root instanceof com.google.mlkit.common.MlKitException) {
                unavailable = NICHT_MOEGLICH;
                AppLog.log("Gesichtssuche: " + NICHT_MOEGLICH + " (" + root + ")");
            } else {
                AppLog.log("Gesichtssuche: " + e);
            }
            return null;
        } finally {
            for (Bitmap b : new Bitmap[]{big, part}) if (b != null && !b.isRecycled()) b.recycle();
        }
    }
}
