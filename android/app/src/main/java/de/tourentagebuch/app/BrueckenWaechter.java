package de.tourentagebuch.app;

import java.util.Locale;
import java.util.Map;

/**
 * 2.58.1 (Sicherheitsbericht 2026-12, Härtung zu MT-06/TD-05): Die JavaScript-Brücken (MTApp, MTCast) gehören nur eigenen Seiten.
 * Reines Java ohne Android-Klassen, geprüft mit tests/android/BrueckenWaechterCheck.java.
 *  - {@link #beurteile}: ist die oberste Seite eine eigene (https://app.local), eine fremde oder neutral (about:blank)?
 *  - Zustand je WebView: {@link #gestartet}/{@link #fertig} entscheiden beim Seitenwechsel, ob die Brücken entfernt, wieder angebracht
 *    und die Seite einmal neu geladen werden müssen; {@link #fremd} sperrt in der Zwischenzeit jede Brückenmethode.
 *  - {@link #fremdesDokument}: Dokument-Anfrage eines Unterframes (iframe) an einen fremden Ursprung wird nicht geladen.
 *  - {@link #externOk}/{@link #openUrlOk}: nur diese Schemata dürfen an andere Apps gehen (nie file:, content:, intent: …).
 */
final class BrueckenWaechter {
    /** Muss mit MainActivity.HOST übereinstimmen (Test prüft das). */
    static final String HOST = "app.local";

    enum Seite { EIGEN, FREMD, NEUTRAL }

    enum Aktion { KEINE, ENTFERNEN, ANBRINGEN }

    private volatile boolean bruecke = true;
    private boolean nachladen;

    /** Eigene Seite: https://app.local (Schema und Host genau, keine Zugangsdaten in der Adresse, kein Backslash); about:blank ist neutral, alles andere fremd. */
    static Seite beurteile(String url) {
        if (url == null || url.isEmpty() || url.equals("about:blank")) return Seite.NEUTRAL;
        try {
            if (url.indexOf('\\') >= 0) return Seite.FREMD;
            java.net.URI u = new java.net.URI(url);
            if (u.getRawUserInfo() == null && PfadRegeln.eigeneSeite(u.getScheme(), u.getHost(), HOST)) return Seite.EIGEN;
        } catch (Exception e) { /* nicht lesbar = fremd */ }
        return Seite.FREMD;
    }

    /** Eine oberste Seite beginnt zu laden. ENTFERNEN: Brücken abnehmen; ANBRINGEN: wieder anbringen (danach in fertig() einmal neu laden). */
    Aktion gestartet(String url) {
        Seite s = beurteile(url);
        if (s == Seite.FREMD && bruecke) { bruecke = false; return Aktion.ENTFERNEN; }
        if (s == Seite.EIGEN && !bruecke) { bruecke = true; nachladen = true; return Aktion.ANBRINGEN; }
        return Aktion.KEINE;
    }

    /** Eine oberste Seite ist fertig geladen: true = einmal neu laden (die Brücken waren beim Laden nicht angebracht). */
    boolean fertig(String url) {
        if (nachladen && beurteile(url) == Seite.EIGEN) { nachladen = false; return true; }
        return false;
    }

    /** Läuft gerade eine fremde oberste Seite? Dann liefert jede Brückenmethode nichts und tut nichts. */
    boolean fremd() { return !bruecke; }

    /**
     * Dokument-Anfrage eines Unterframes (nicht der obersten Seite) an einen fremden http(s)-Ursprung: nicht laden.
     * Ein iframe schickt „Accept: text/html …“, Bilder, Skripte, Kacheln und Abrufe nicht; im Zweifel (kein Accept) wird geladen.
     */
    static boolean fremdesDokument(boolean hauptframe, Map<String, String> kopf, String url) {
        if (hauptframe || url == null || kopf == null) return false;
        String accept = null;
        for (Map.Entry<String, String> e : kopf.entrySet()) if (e.getKey() != null && e.getKey().equalsIgnoreCase("Accept")) accept = e.getValue();
        if (accept == null || !accept.toLowerCase(Locale.ROOT).contains("text/html")) return false;
        String l = url.toLowerCase(Locale.ROOT);
        if (!l.startsWith("http://") && !l.startsWith("https://")) return false;
        return beurteile(url) == Seite.FREMD;
    }

    private static String schema(String u) {
        if (u == null) return "";
        int i = u.indexOf(':');
        if (i <= 0) return "";
        String s = u.substring(0, i);
        if (!s.matches("[A-Za-z][A-Za-z0-9+.\\-]*")) return "";
        return s.toLowerCase(Locale.ROOT);
    }

    private static boolean sauber(String u) {
        if (u == null || u.length() == 0 || u.length() > 4096) return false;
        for (int i = 0; i < u.length(); i++) if (u.charAt(i) <= 0x20 || u.charAt(i) == 0x7f) return false;
        return true;
    }

    private static boolean webAdresse(String u) {
        return u.matches("(?i)https?://[^/\\s\\\\?#@]+.*") || u.matches("(?i)https?://[^/\\s\\\\?#@]*@[^/\\s\\\\?#@]+.*");
    }

    /** Links der Seite an andere Apps: nur Web-Adressen, mailto, tel, geo, sms. */
    static boolean externOk(String u) {
        if (!sauber(u)) return false;
        String s = schema(u);
        if (s.equals("http") || s.equals("https")) return webAdresse(u);
        return s.equals("mailto") || s.equals("tel") || s.equals("geo") || s.equals("sms");
    }

    /** MTApp.openUrl: wie externOk, dazu ntfy:// (Push-Dienst). */
    static boolean openUrlOk(String u) {
        if (!sauber(u)) return false;
        return externOk(u) || schema(u).equals("ntfy");
    }
}
