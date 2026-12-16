package de.tourentagebuch.app;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;

/** 2.57.2 (Sicherheitsprüfung TD-02/03/04): Pfad-, Adress- und Kopfzeilenregeln ohne Android. Aufruf: java -cp <out> de.tourentagebuch.app.PfadRegelnCheck */
public class PfadRegelnCheck {
    static void check(boolean ok, String msg) { if (!ok) { System.out.println("FEHLER: " + msg); System.exit(1); } }

    /** Strom, der nur ein Byte je Aufruf liefert und dabei schläft (Angreifer, der Kopfzeilen tröpfelt). */
    static final class Troepfler extends InputStream {
        int n = 0; final int schlaf;
        Troepfler(int schlaf) { this.schlaf = schlaf; }
        @Override public int read() throws IOException {
            try { Thread.sleep(schlaf); } catch (InterruptedException e) { throw new IOException(e); }
            return n++ % 40 == 39 ? '\n' : 'a';
        }
    }

    public static void main(String[] a) throws Exception {
        Path t = Files.createTempDirectory("pfadregeln");
        File cache = new File(t.toFile(), "cache"), nachbar = new File(t.toFile(), "cache-alt"), imp = new File(cache, "imp");
        imp.mkdirs(); nachbar.mkdirs();
        File ok = new File(imp, "a.gpx"); Files.write(ok.toPath(), new byte[]{1});
        File fremd = new File(nachbar, "geheim.txt"); Files.write(fremd.toPath(), new byte[]{1});

        // ---- innerhalb: mit Trennzeichen
        check(PfadRegeln.innerhalb(imp, ok), "Datei im Ordner");
        check(!PfadRegeln.innerhalb(imp, imp), "der Ordner selbst zählt nicht");
        check(!PfadRegeln.innerhalb(cache, fremd), "Nachbarordner mit gleichem Anfang (cache-alt) ist nicht innerhalb von cache");
        check(!PfadRegeln.innerhalb(imp, new File(imp, "../../cache-alt/geheim.txt")), "über .. hinaus");
        check(!PfadRegeln.innerhalb(imp, new File(imp, "../a.gpx")) && !PfadRegeln.innerhalb(imp, new File(cache, "x")), "Geschwister von imp");
        check(PfadRegeln.innerhalb(cache, new File(imp, "../imp/a.gpx")), ".. innerhalb bleibt innerhalb");
        check(!PfadRegeln.innerhalb(null, ok) && !PfadRegeln.innerhalb(imp, null), "null");
        try {   // Verknüpfung aus dem Ordner heraus: wird aufgelöst und abgelehnt
            Path link = new File(imp, "link").toPath();
            Files.createSymbolicLink(link, fremd.toPath());
            check(!PfadRegeln.innerhalb(imp, link.toFile()), "Symlink nach außen");
        } catch (UnsupportedOperationException | IOException e) { System.out.println("(Symlink-Test übersprungen)"); }
        // Ordner mit Trennzeichen am Ende der Eingabe
        check(PfadRegeln.innerhalb(new File(imp.getPath() + File.separator), ok), "Ordner mit Trennzeichen am Ende");

        // ---- /cache/: nur freigegebene Unterordner
        for (String r : new String[]{"imp/a.gpx", "rec/video.mp4", "frames/f1.jpg", "imp/sub/x.jpg"}) check(PfadRegeln.cacheRelOk(r), "frei: " + r);
        for (String r : new String[]{"cam/vid_1.mp4", "medien-tmp/x.zip", "mts123.jpg", "imp", "imp/", "/imp/a", "IMP/a.gpx", "imp2/a", "../imp/a", "", null, "frames", "x/imp/a"})
            check(!PfadRegeln.cacheRelOk(r), "gesperrt: " + r);
        check(PfadRegeln.cacheOrdnerOk("imp") && PfadRegeln.cacheOrdnerOk("rec") && PfadRegeln.cacheOrdnerOk("frames") && !PfadRegeln.cacheOrdnerOk("cam") && !PfadRegeln.cacheOrdnerOk(null), "Ordnerliste");

        // ---- Dateiname für den PhotoProvider
        for (String n : new String[]{"cam_123.jpg", "vid_1.mp4", "Bericht 1.pdf", "a.b.c", ".versteckt"}) check(PfadRegeln.dateiNameOk(n), "Name ok: " + n);
        for (String n : new String[]{null, "", ".", "..", "../x", "a/b", "a\\b", "a..b", "x\0y", "/etc/passwd", new String(new char[300]).replace('\0', 'a')}) check(!PfadRegeln.dateiNameOk(n), "Name abgelehnt: " + n);

        // ---- Teilen/Öffnen: nur content:
        check(PfadRegeln.schemaContent("content") && PfadRegeln.schemaContent("CONTENT") && PfadRegeln.schemaContent("Content"), "content");
        for (String s : new String[]{"file", "FILE", "http", "https", "intent", "javascript", "android.resource", "", null, "content2", " content"}) check(!PfadRegeln.schemaContent(s), "kein content: " + s);

        // ---- eigene Seite
        check(PfadRegeln.eigeneSeite("https", "app.local", "app.local") && PfadRegeln.eigeneSeite("HTTPS", "app.local", "app.local"), "eigene Seite");
        check(!PfadRegeln.eigeneSeite("http", "app.local", "app.local") && !PfadRegeln.eigeneSeite("https", "app.local.evil.net", "app.local") && !PfadRegeln.eigeneSeite("https", "evil.net", "app.local")
                && !PfadRegeln.eigeneSeite("file", "app.local", "app.local") && !PfadRegeln.eigeneSeite(null, "app.local", "app.local") && !PfadRegeln.eigeneSeite("https", null, "app.local")
                && !PfadRegeln.eigeneSeite("https", "xapp.local", "app.local"), "fremde Seite");

        // ---- Cast-Server: Zeile mit Gesamtfrist (TD-04)
        check("GET /cast/x.jpg HTTP/1.1".equals(CastRegeln.zeile(new ByteArrayInputStream("GET /cast/x.jpg HTTP/1.1\r\nHost: x\r\n\r\n".getBytes("ISO-8859-1")), System.currentTimeMillis() + 5000)), "Zeile lesen");
        check(CastRegeln.zeile(new ByteArrayInputStream(new byte[0]), System.currentTimeMillis() + 5000) == null, "Ende ohne Zeichen = null");
        check("".equals(CastRegeln.zeile(new ByteArrayInputStream("\r\n".getBytes()), System.currentTimeMillis() + 5000)), "leere Zeile");
        try { CastRegeln.zeile(new ByteArrayInputStream(new byte[5000]), System.currentTimeMillis() + 5000); check(false, "zu lange Zeile"); } catch (IOException e) { /* erwartet */ }
        long t0 = System.currentTimeMillis();
        try { CastRegeln.zeile(new Troepfler(5), t0 + 150); check(false, "tröpfelnde Kopfzeile muss abbrechen"); } catch (IOException e) { check(e.getMessage().contains("langsam"), "Grund: Frist (" + e.getMessage() + ")"); }
        long dt = System.currentTimeMillis() - t0;
        check(dt < 2000, "bricht nach der Frist ab, nicht erst nach vielen Zeilen (" + dt + " ms)");
        check(CastRegeln.KOPF_MS == 10_000L && CastRegeln.MAX_KOPFZEILEN == 60, "Grenzen");
        // 2.58.1: Name im Zwischenspeicher und Quelladressen aus der Oberfläche
        check("a_b.mp4".equals(PfadRegeln.cacheDateiName("a b.mp4")) && "x.gpx".equals(PfadRegeln.cacheDateiName("../../x.gpx")), "Dateiname ohne Pfad");
        check(PfadRegeln.cacheDateiName("..") == null && PfadRegeln.cacheDateiName(".") == null && PfadRegeln.cacheDateiName("") == null && PfadRegeln.cacheDateiName(null) == null && PfadRegeln.cacheDateiName("a/..") == null && PfadRegeln.cacheDateiName("...") == null, "Punkte/leer abgelehnt");
        check(PfadRegeln.quellAdresseOk("content://com.android.externalstorage.documents/tree/x") && PfadRegeln.quellAdresseOk("CONTENT://x/y"), "content ok");
        check(!PfadRegeln.quellAdresseOk("file:///data/data/x") && !PfadRegeln.quellAdresseOk("https://x") && !PfadRegeln.quellAdresseOk("/data/x") && !PfadRegeln.quellAdresseOk(null) && !PfadRegeln.quellAdresseOk(""), "file/http/Pfad abgelehnt");
        System.out.println("OK");
    }
}
