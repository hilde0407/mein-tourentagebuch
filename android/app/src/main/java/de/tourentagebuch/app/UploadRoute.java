package de.tourentagebuch.app;

/**
 * Reine Entscheidungslogik des WLAN-Empfangs (siehe UploadServer): aus Methode, angefragtem Pfad und dem
 * aktuell gültigen Kennwort wird entschieden, was zu tun ist. Ohne jeden Android-Bezug, damit sich das
 * Verhalten – insbesondere die Weiterleitung einer Adresse ohne abschließenden Schrägstrich – mit einem
 * einfachen Test prüfen lässt (tests/android/UploadServerCheck.java), ohne das Android-SDK zu brauchen.
 */
public final class UploadRoute {
    private UploadRoute() { }

    // ---------------------------------------------------------------- Kennwort (2.52.1: 10 statt 5 Zeichen, ≈ 2^49)

    public static final String KENNWORT_ZEICHEN = "abcdefghjkmnpqrstuvwxyz23456789";      // 31 Zeichen ohne i, l, o, 0, 1
    public static final int KENNWORT_LAENGE = 10;

    /** Neues zufälliges Kennwort. Bytes ab 248 werden verworfen (248 = 8 × 31), damit jedes Zeichen gleich wahrscheinlich ist. */
    public static String neuesKennwort(java.util.Random r) {
        StringBuilder sb = new StringBuilder();
        byte[] b = new byte[1];
        while (sb.length() < KENNWORT_LAENGE) {
            r.nextBytes(b);
            int v = b[0] & 0xff;
            if (v < 248) sb.append(KENNWORT_ZEICHEN.charAt(v % 31));
        }
        return sb.toString();
    }

    // ---------------------------------------------------------------- Absender (2.52.1: nur Heimnetz, wie CastServer)

    /** Nur private Absender (10/8, 172.16/12, 192.168/16) werden bedient; öffentliche, Loopback-, VPN- und link-lokale Adressen nicht. */
    public static boolean istPrivat(String ip) { return CastRegeln.istPrivat(ip); }

    // ---------------------------------------------------------------- Sperre nach Fehlversuchen (2.52.1)

    /**
     * Zählt je Absenderadresse falsche Pfade/Kennwörter. Nach {@link #MAX_FEHLER} Fehlversuchen ist die Adresse {@link #SPERRE_MS} lang gesperrt
     * (der Server schließt dann ohne Antwort). Fehlversuche, die länger als {@link #VERGESSEN_MS} zurückliegen, zählen nicht mehr;
     * ein gültiger Aufruf setzt den Zähler zurück. Die Tabelle bleibt klein (abgelaufene Einträge werden entfernt, höchstens {@link #MAX_EINTRAEGE}).
     */
    public static final class Sperre {
        public static final int MAX_FEHLER = 10;
        public static final long SPERRE_MS = 60_000L, VERGESSEN_MS = 10 * 60_000L;
        static final int MAX_EINTRAEGE = 512;
        private final java.util.HashMap<String, long[]> t = new java.util.HashMap<>();      // ip → {Fehler, letzter Fehler, gesperrt bis}

        public synchronized boolean gesperrt(String ip, long jetzt) {
            long[] e = t.get(ip);
            return e != null && jetzt < e[2];
        }

        public synchronized void fehler(String ip, long jetzt) {
            if (t.size() >= MAX_EINTRAEGE && !t.containsKey(ip)) aufraeumen(jetzt);
            if (t.size() >= MAX_EINTRAEGE && !t.containsKey(ip)) return;      // Tabelle voll: nichts Neues merken (kein Speicherwachstum)
            long[] e = t.get(ip);
            if (e == null) { e = new long[3]; t.put(ip, e); }
            if (jetzt < e[2]) return;                                          // ist schon gesperrt
            if (e[0] > 0 && jetzt - e[1] > VERGESSEN_MS) e[0] = 0;
            e[0]++; e[1] = jetzt;
            if (e[0] >= MAX_FEHLER) { e[2] = jetzt + SPERRE_MS; e[0] = 0; }
        }

        public synchronized void ok(String ip) {
            long[] e = t.get(ip);
            if (e != null && e[2] <= e[1]) t.remove(ip);                       // nur entsperrte Adressen zurücksetzen
        }

        public synchronized int groesse() { return t.size(); }

        private void aufraeumen(long jetzt) {
            java.util.Iterator<java.util.Map.Entry<String, long[]>> it = t.entrySet().iterator();
            while (it.hasNext()) { long[] e = it.next().getValue(); if (jetzt >= e[2] && jetzt - e[1] > VERGESSEN_MS) it.remove(); }
        }
    }

    public static final int NOT_FOUND = 0, REDIRECT = 1, PAGE = 2, UPLOAD = 3;

    public static int decide(String method, String path, String tok) {
        String bare = "/" + tok, base = bare + "/";
        // Browser lassen den abschließenden Schrägstrich beim Anzeigen oder Kopieren der Adresse gerne weg;
        // ohne diese Weiterleitung kam dafür bisher sofort „Nicht gefunden“.
        if ("GET".equals(method) && path.equals(bare)) return REDIRECT;
        if (!path.startsWith(base)) return NOT_FOUND;
        String rest = path.substring(base.length());
        if ("GET".equals(method) && rest.isEmpty()) return PAGE;
        if ("POST".equals(method) && rest.equals("up")) return UPLOAD;
        return NOT_FOUND;
    }
}
