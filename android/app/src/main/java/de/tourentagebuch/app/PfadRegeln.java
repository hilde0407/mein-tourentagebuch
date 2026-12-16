package de.tourentagebuch.app;

import java.io.File;
import java.io.IOException;
import java.util.Locale;

/**
 * 2.57.2 (Sicherheitsprüfung 2026-12, TD-02/TD-03): Pfad- und Adressregeln ohne Android-Klassen, geprüft mit tests/android/PfadRegelnCheck.java.
 *  - {@link #innerhalb}: Pfadprüfung MIT Trennzeichen (ein Präfix wie „cache“ passt sonst auch auf „cache2“ oder „cache-alt“),
 *  - {@link #cacheRelOk}: was der virtuelle Server unter /cache/ ausliefert (nur die Unterordner, die die App selbst für die Oberfläche anlegt),
 *  - {@link #dateiNameOk}: Dateiname für den PhotoProvider (kein Pfad),
 *  - {@link #schemaContent}: Teilen-/Öffnen-Adressen nur mit content:.
 */
final class PfadRegeln {
    private PfadRegeln() { }

    /** Unterordner des Cache-Ordners, die unter https://app.local/cache/ erreichbar sind: imp (Importe, Downloads), rec (Aufnahmen, Bilder/Videos zum Senden), frames (Einzelbilder des Flug-Videos). */
    static final String[] CACHE_ORDNER = {"imp", "rec", "frames"};

    /** Liegt datei (nach Auflösen von „..“ und Verknüpfungen) echt unterhalb von ordner? Der Ordner selbst zählt nicht; bei jedem Fehler false. */
    static boolean innerhalb(File ordner, File datei) {
        if (ordner == null || datei == null) return false;
        try {
            String o = ordner.getCanonicalPath(), d = datei.getCanonicalPath();
            if (!o.endsWith(File.separator)) o += File.separator;
            return d.length() > o.length() && d.startsWith(o);
        } catch (IOException e) {
            return false;
        }
    }

    /** Ist der Ordnername einer der freigegebenen Cache-Unterordner (genau, ohne Groß-/Kleinschreibung zu ändern)? */
    static boolean cacheOrdnerOk(String name) {
        if (name == null) return false;
        for (String o : CACHE_ORDNER) if (o.equals(name)) return true;
        return false;
    }

    /** Pfad hinter „/cache/“ (z. B. „imp/x.gpx“): erster Abschnitt muss ein freigegebener Unterordner sein, danach mindestens ein Name. */
    static boolean cacheRelOk(String rel) {
        if (rel == null) return false;
        int i = rel.indexOf('/');
        if (i <= 0 || i >= rel.length() - 1) return false;
        return cacheOrdnerOk(rel.substring(0, i));
    }

    /** Dateiname ohne Pfadanteile (für den PhotoProvider): nicht leer, höchstens 255 Zeichen, kein „/“, „\“, NUL, nicht „.“ und kein „..“ irgendwo. */
    static boolean dateiNameOk(String n) {
        if (n == null || n.isEmpty() || n.length() > 255 || n.equals(".")) return false;
        if (n.contains("..")) return false;
        for (int i = 0; i < n.length(); i++) {
            char c = n.charAt(i);
            if (c == '/' || c == '\\' || c == 0) return false;
        }
        return true;
    }

    /** Nur das Schema „content“ (Groß-/Kleinschreibung egal) wird als Quelle zum Teilen/Öffnen/Importieren angenommen – nie file: oder anderes. */
    static boolean schemaContent(String schema) {
        return schema != null && schema.toLowerCase(Locale.ROOT).equals("content");
    }

    /** Nur https-Seiten der App selbst (Schema https, Host genau der virtuelle Host) dürfen im WebView bleiben; alles andere öffnet extern. */
    static boolean eigeneSeite(String schema, String host, String erwartet) {
        return schema != null && schema.equalsIgnoreCase("https") && host != null && host.equals(erwartet);
    }

    /** 2.58.1: Name einer Datei im Zwischenspeicher (cache/rec) aus der Oberfläche: ohne Pfadanteile, nur [A-Za-z0-9._-], nie leer, „.“ oder „..“ (sonst null). */
    static String cacheDateiName(String roh) {
        if (roh == null) return null;
        String n = new File(roh).getName().replaceAll("[^A-Za-z0-9._-]", "_");
        if (n.isEmpty() || n.length() > 200 || n.replace(".", "").isEmpty()) return null;
        return n;
    }

    /** 2.58.1: Adressen, die die Oberfläche der Hülle zum Lesen gibt (Ordner-Suche, Sicherungs-Dateien): nur content:. */
    static boolean quellAdresseOk(String s) {
        if (s == null) return false;
        int i = s.indexOf(':');
        return i > 0 && schemaContent(s.substring(0, i));
    }
}
