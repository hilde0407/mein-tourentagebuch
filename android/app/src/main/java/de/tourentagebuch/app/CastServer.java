package de.tourentagebuch.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 2.36.0 Kleiner HTTP-Server für „Diashow auf den Fernseher streamen“ (nur Java, ServerSocket, keine zusätzliche Bibliothek).
 * Der Chromecast lädt die Fotos selbst per HTTP aus dem Heimnetz; die Fotos liegen aber nur auf dem Handy. Darum:
 *  - läuft nur während einer Cast-Sitzung (CastBridge startet und beendet ihn) und lauscht NUR auf der privaten WLAN-Adresse des Handys (10/8, 172.16/12, 192.168/16),
 *  - liefert ausschließlich „/cast/&lt;Token&gt;.jpg“ für Fotos, die die Diashow freigegeben hat (Zufalls-Token je Foto und Sitzung, siehe CastRegeln.Tabelle); alles andere 404,
 *    es gibt keinen Pfad, der in ein Dateisystem führt,
 *  - nimmt nur Verbindungen aus privaten Adressen an,
 *  - verkleinert vor dem Ausliefern (lange Seite höchstens 2000 px, JPEG 85 %) und schreibt dabei neu, sodass keine EXIF-/GPS-Angaben mitgehen,
 *  - antwortet für den Empfänger mit CORS (Access-Control-Allow-Origin *), OPTIONS (204), HEAD und Range (206).
 * Die WebView der App lädt die Fotos nie über diesen Server (sie nutzt https://app.local), nur der Fernseher.
 */
final class CastServer {
    static final int MAX_LANG = 2000, QUALITAET = 85;
    private static final int CACHE_MAX = 6;

    private final Context ctx;
    private final CastRegeln.Tabelle tabelle;
    private ServerSocket server;
    private ExecutorService pool;
    private String ip = "";
    private final Map<String, byte[]> cache = new LinkedHashMap<String, byte[]>(16, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, byte[]> e) { return size() > CACHE_MAX; }
    };

    CastServer(Context c, CastRegeln.Tabelle t) {
        this.ctx = c.getApplicationContext();
        this.tabelle = t;
    }

    synchronized boolean laeuft() { return server != null && !server.isClosed(); }

    synchronized String ip() { return ip; }

    /** Startet den Server auf dieser privaten Adresse (läuft er schon dort, gilt der laufende) und gibt den Port zurück. */
    synchronized int start(String adresse) throws IOException {
        if (!CastRegeln.istPrivat(adresse)) throw new IOException("keine private Adresse");
        if (laeuft() && adresse.equals(ip)) return server.getLocalPort();
        stop();
        final ServerSocket s = new ServerSocket(0, 20, InetAddress.getByName(adresse));
        server = s;
        ip = adresse;
        pool = Executors.newFixedThreadPool(4);
        final ExecutorService p = pool;
        Thread t = new Thread(new Runnable() {
            @Override public void run() {
                while (!s.isClosed()) {
                    try {
                        final Socket k = s.accept();
                        p.execute(new Runnable() { @Override public void run() { bedienen(k); } });
                    } catch (Exception e) {
                        if (!s.isClosed()) AppLog.log("Cast-Server: " + CastRegeln.fehlerText(e));
                    }
                }
            }
        }, "cast-server");
        t.setDaemon(true);
        t.start();
        AppLog.log("Cast-Server: läuft auf " + adresse + ":" + s.getLocalPort());
        return s.getLocalPort();
    }

    /** 2.36.1: Zwischenspeicher der Fotos, deren Freigabe verworfen wurde, freigeben. */
    void vergessen(java.util.List<String> ids) {
        if (ids == null || ids.isEmpty()) return;
        synchronized (cache) { for (String id : ids) cache.remove(id); }
    }

    /** Beendet den Server und vergisst die verkleinerten Fotos. */
    synchronized void stop() {
        boolean war = server != null;
        try { if (server != null) server.close(); } catch (Exception e) { /* egal */ }
        server = null;
        ip = "";
        if (pool != null) { pool.shutdownNow(); pool = null; }
        synchronized (cache) { cache.clear(); }
        if (war) AppLog.log("Cast-Server: beendet");
    }

    // ---------------------------------------------------------------- Anfragen

    private static String zeile(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) >= 0) {
            if (c == '\n') break;
            if (c != '\r') b.write(c);
            if (b.size() > 2048) throw new IOException("Zeile zu lang");
        }
        if (c < 0 && b.size() == 0) return null;
        return new String(b.toByteArray(), StandardCharsets.ISO_8859_1);
    }

    private void bedienen(Socket k) {
        try {
            try {
                if (!(k.getRemoteSocketAddress() instanceof InetSocketAddress) || !CastRegeln.istPrivat(((InetSocketAddress) k.getRemoteSocketAddress()).getAddress().getHostAddress())) {
                    return;          // nur Geräte im Heimnetz, sonst nicht einmal eine Antwort
                }
                k.setSoTimeout(15000);
                InputStream in = k.getInputStream();
                OutputStream out = k.getOutputStream();
                String l1 = zeile(in);
                String[] rq = CastRegeln.anfrage(l1);
                String range = null;
                for (int n = 0; n < 60; n++) {
                    String h = zeile(in);
                    if (h == null || h.isEmpty()) break;
                    if (h.regionMatches(true, 0, "range:", 0, 6)) range = h.substring(6).trim();
                }
                if (rq == null) { senden(out, 400, "text/plain", new byte[0], false, 0, 0, 0); return; }
                String m = rq[0];
                if (m.equals("OPTIONS")) { senden(out, 204, "text/plain", new byte[0], false, 0, 0, 0); return; }
                if (!m.equals("GET") && !m.equals("HEAD")) { senden(out, 405, "text/plain", new byte[0], false, 0, 0, 0); return; }
                boolean mitInhalt = m.equals("GET");
                String id = tabelle.foto(CastRegeln.tokenAusPfad(rq[1]));
                if (id == null) { senden(out, 404, "text/plain", new byte[0], false, 0, 0, 0); return; }
                byte[] jpg = verkleinert(id);
                if (jpg == null) { senden(out, 404, "text/plain", new byte[0], false, 0, 0, 0); return; }
                long[] r = CastRegeln.bereich(range, jpg.length);
                if (r == null) senden(out, 200, "image/jpeg", jpg, mitInhalt, 0, jpg.length - 1, jpg.length);
                else if (r[0] < 0) senden(out, 416, "text/plain", new byte[0], false, 0, 0, jpg.length);
                else senden(out, 206, "image/jpeg", jpg, mitInhalt, r[0], r[1], jpg.length);
            } finally {
                try { k.close(); } catch (Exception e) { /* egal */ }
            }
        } catch (Exception e) {
            // Der Fernseher bricht Verbindungen ab (z. B. nächstes Foto): kein Fehler
        }
    }

    /** Antwort schreiben. Bei 200/206 ist inhalt die ganze Datei; gesendet wird bei 206 nur von..bis (einschließlich). */
    private static void senden(OutputStream out, int code, String typ, byte[] inhalt, boolean mitInhalt, long von, long bis, long gesamt) throws IOException {
        long laenge = code == 200 ? inhalt.length : code == 206 ? bis - von + 1 : 0;
        out.write(CastRegeln.kopf(code, typ, laenge, von, bis, gesamt).getBytes(StandardCharsets.ISO_8859_1));
        if (mitInhalt && laenge > 0) out.write(inhalt, code == 206 ? (int) von : 0, (int) laenge);
        out.flush();
    }

    // ---------------------------------------------------------------- Foto für den Fernseher

    /** Das Foto aus dem privaten Speicher der App, verkleinert und neu als JPEG geschrieben (ohne EXIF/GPS); null, wenn es fehlt oder nicht lesbar ist. */
    private byte[] verkleinert(String id) {
        if (!CastRegeln.streamFoto(id)) return null;
        synchronized (cache) {
            byte[] c = cache.get(id);
            if (c != null) return c;
        }
        try {
            File dir = Photos.dir(ctx);
            File f = new File(dir, id + ".jpg");
            if (!f.isFile() || !f.getCanonicalPath().startsWith(dir.getCanonicalPath() + File.separator)) return null;
            BitmapFactory.Options bo = new BitmapFactory.Options();
            bo.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(f.getAbsolutePath(), bo);
            if (bo.outWidth <= 0 || bo.outHeight <= 0) return null;
            int ss = ImagePlan.sampleSize(bo.outWidth, bo.outHeight, MAX_LANG, ImagePlan.MAX_DECODE_PIXELS);
            byte[] res = null;
            for (int versuch = 0; versuch < 2 && res == null; versuch++) {
                Bitmap bm = null, sk = null;
                try {
                    BitmapFactory.Options o = new BitmapFactory.Options();
                    o.inSampleSize = ss;
                    bm = BitmapFactory.decodeFile(f.getAbsolutePath(), o);
                    if (bm == null) return null;
                    int[] z = CastRegeln.zielGroesse(bm.getWidth(), bm.getHeight(), MAX_LANG);
                    sk = z[0] < bm.getWidth() ? Bitmap.createScaledBitmap(bm, z[0], z[1], true) : bm;
                    ByteArrayOutputStream bos = new ByteArrayOutputStream(256 * 1024);
                    sk.compress(Bitmap.CompressFormat.JPEG, QUALITAET, bos);
                    res = bos.toByteArray();
                } catch (OutOfMemoryError oom) {
                    ss *= 2;
                    res = null;
                } finally {
                    if (sk != null && sk != bm) sk.recycle();
                    if (bm != null) bm.recycle();
                }
            }
            if (res != null) synchronized (cache) { cache.put(id, res); }
            return res;
        } catch (Exception e) {
            AppLog.log("Cast-Server: Foto nicht lesbar (" + CastRegeln.klassenname(e) + ")");
            return null;
        }
    }
}
