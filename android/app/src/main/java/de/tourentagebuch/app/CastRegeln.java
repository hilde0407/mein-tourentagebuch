package de.tourentagebuch.app;

import java.security.SecureRandom;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * 2.36.0 Regeln für „Diashow auf den Fernseher streamen“ (reines Java ohne Android-Klassen, damit sie in GitHub Actions mit javac geprüft werden können:
 * tests/android/CastRegelnCheck.java).
 * Im Tagebuch liegen die Fotos auf dem Handy. Der Fernseher (Chromecast) lädt sie per HTTP aus dem Heimnetz von einem kleinen Server der App (CastServer).
 * Hier steht alles, was darüber entscheidet, WER WAS bekommt: welche Adresse taugt, welcher Pfad zu welchem Foto führt, was die Antwort enthält.
 */
final class CastRegeln {
    private CastRegeln() {}

    // ---------------------------------------------------------------- Bildschirm (2.36.2)

    /** Bit „Bildschirm vorhanden“ (CastDevice.CAPABILITY_VIDEO_OUT = 1): reine Lautsprecher (Nest, Google Home, Audio-Gruppen) haben es nicht. */
    static final int VIDEO_OUT = 1;

    /** Hat ein Gerät mit diesen Fähigkeits-Bits einen Bildschirm? */
    static boolean hatBildschirm(int faehigkeiten) { return (faehigkeiten & VIDEO_OUT) != 0; }

    /**
     * 2.36.3 Soll eine Route in der Auswahl stehen? Nie das Gerät selbst (standard: eingebaute Route „Telefon“), nie eines ohne lesbare Cast-Angaben
     * (bekannt = false) und nie eines ohne Bildschirm.
     */
    static boolean zeigeRoute(boolean standard, boolean bekannt, boolean bildschirm) { return !standard && bekannt && bildschirm; }

    /** Alte Regel (bis 2.36.2) als Rückfall: Unbekanntes bleibt, Bekanntes nur mit Bildschirm, das Gerät selbst nie. */
    static boolean zeigeGeraet(boolean standard, boolean bekannt, boolean bildschirm) { return !standard && (!bekannt || bildschirm); }

    /**
     * Welche Routen der Liste bleiben? Streng nach zeigeRoute; bliebe dabei keine übrig (z. B. weil die Cast-Angaben auf diesem Gerät nie lesbar sind),
     * gilt der Rückfall zeigeGeraet, damit immer ein Gerät wählbar ist. Das Gerät selbst bleibt auch dann draußen.
     */
    static boolean[] behalten(boolean[] standard, boolean[] bekannt, boolean[] bildschirm) {
        int n = standard.length;
        boolean[] r = new boolean[n];
        boolean irgendeine = false;
        for (int i = 0; i < n; i++) { r[i] = zeigeRoute(standard[i], bekannt[i], bildschirm[i]); irgendeine |= r[i]; }
        if (!irgendeine) for (int i = 0; i < n; i++) r[i] = zeigeGeraet(standard[i], bekannt[i], bildschirm[i]);
        return r;
    }

    // ---------------------------------------------------------------- Adresse

    /** Vierteilige IPv4-Adresse in Zahlen; null, wenn es keine ist (nur Ziffern, je Teil 0–255, kein Leerzeichen). */
    static int[] ipv4(String h) {
        if (h == null) return null;
        String[] p = h.split("\\.", -1);
        if (p.length != 4) return null;
        int[] r = new int[4];
        for (int i = 0; i < 4; i++) {
            if (p[i].isEmpty() || p[i].length() > 3) return null;
            for (int k = 0; k < p[i].length(); k++) if (p[i].charAt(k) < '0' || p[i].charAt(k) > '9') return null;
            r[i] = Integer.parseInt(p[i]);
            if (r[i] > 255) return null;
        }
        return r;
    }

    /** Heimnetz-Adresse: 10/8, 172.16/12 oder 192.168/16. Nie Tailscale/VPN (100.64/10), link-lokal (169.254/16), localhost oder öffentliche Adressen. */
    static boolean istPrivat(String ip) {
        int[] a = ipv4(ip);
        if (a == null) return false;
        return a[0] == 10 || (a[0] == 172 && a[1] >= 16 && a[1] <= 31) || (a[0] == 192 && a[1] == 168);
    }

    /** Schnittstellen, deren Adresse ein anderes Gerät im WLAN nicht erreicht (Mobilfunk, Übersetzung, eigener Hotspot, VPN). */
    static boolean schnittstelleTaugt(String name) {
        if (name == null || name.isEmpty()) return false;
        for (String s : new String[]{"rmnet", "v4-", "clat", "ap", "p2p", "tun", "ipsec", "dummy", "lo", "ccmni", "tailscale", "wg"})
            if (name.startsWith(s)) return false;
        return true;
    }

    /**
     * Beste Adresse für den Fernseher: aus {Schnittstellenname, IPv4} nur taugliche Schnittstellen mit privater Adresse; WLAN („wlan…“) vor Kabel („eth…“) vor Rest.
     * null, wenn keine da ist (dann: „Kein Heimnetz-WLAN gefunden“).
     */
    static String besteAdresse(List<String[]> kandidaten) {
        String best = null;
        int rang = 99;
        if (kandidaten == null) return null;
        for (String[] k : kandidaten) {
            if (k == null || k.length < 2 || !schnittstelleTaugt(k[0]) || !istPrivat(k[1])) continue;
            int r = k[0].startsWith("wlan") ? 0 : k[0].startsWith("eth") ? 1 : 2;
            if (r < rang) { rang = r; best = k[1]; }
        }
        return best;
    }

    // ---------------------------------------------------------------- Pfad, Token

    static final String TOKEN_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
    static final int TOKEN_LAENGE = 24;           // 36^24 ≈ 2^124: nicht zu erraten

    /** Kennung eines Fotos der App (20 Hexzeichen, Videos enden auf „v“): nur Buchstaben, Ziffern, _ und -, höchstens 64 – nie ein Pfad. */
    static boolean fotoIdOk(String id) {
        if (id == null || id.isEmpty() || id.length() > 64) return false;
        for (int i = 0; i < id.length(); i++) {
            char c = id.charAt(i);
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-';
            if (!ok) return false;
        }
        return true;
    }

    /** Ein Foto zum Streamen: Kennung gültig und kein Video. */
    static boolean streamFoto(String id) {
        return fotoIdOk(id) && !id.endsWith("v");
    }

    /** Token aus dem Pfad einer Anfrage „/cast/<Token>.jpg“ (eine Abfrage „?…“ wird ignoriert); null bei allem anderen (kein Durchlauf „..“, keine Unterordner). */
    static String tokenAusPfad(String ziel) {
        if (ziel == null || ziel.length() > 200) return null;
        int q = ziel.indexOf('?');
        String p = q >= 0 ? ziel.substring(0, q) : ziel;
        String pre = "/cast/", suf = ".jpg";
        if (!p.startsWith(pre) || !p.endsWith(suf) || p.length() != pre.length() + TOKEN_LAENGE + suf.length()) return null;
        String t = p.substring(pre.length(), p.length() - suf.length());
        for (int i = 0; i < t.length(); i++) if (TOKEN_ALPHABET.indexOf(t.charAt(i)) < 0) return null;
        return t;
    }

    /**
     * Tabelle der freigegebenen Fotos: Zufalls-Token je Foto und je Sitzung. Der Server liefert NUR, was hier steht; nach beenden() ist alles 404.
     * Das Token ersetzt jeden Dateipfad: Es gibt nie einen Pfad-Teil, der aus der Anfrage in ein Dateisystem gelangt.
     */
    static final class Tabelle {
        /** 2.36.1: Obergrenze je freigeben(liste)-Aufruf und für die Tabelle: nur ein gleitendes Fenster um das gezeigte Foto, nie die ganze Diashow (Volker: 5946 Fotos). */
        static final int MAX = 64;
        private final Random rnd;
        private final Map<String, String> tokenZuId = new HashMap<>();
        private final Map<String, String> idZuToken = new HashMap<>();
        private boolean aktiv;

        Tabelle() { this(new SecureRandom()); }
        Tabelle(Random r) { rnd = r; }

        /** Neue Sitzung: alte Token sind sofort ungültig. */
        synchronized void neu() { tokenZuId.clear(); idZuToken.clear(); aktiv = true; }

        /** Sitzung zu Ende: nichts wird mehr geliefert. */
        synchronized void beenden() { tokenZuId.clear(); idZuToken.clear(); aktiv = false; }

        synchronized boolean aktiv() { return aktiv; }

        synchronized int groesse() { return tokenZuId.size(); }

        /**
         * 2.36.1: Die Freigabe ERSETZEN: Kennungen der Liste bekommen ein Token (schon freigegebene behalten ihres), nicht mehr genannte werden samt Token verworfen
         * (ihre Adressen liefern danach 404). Ungültige Kennungen und Videos werden übersprungen, doppelte zählen einmal.
         * Rückgabe: Zahl der Freigaben nach dem Aufruf; -1 keine Sitzung, -2 zu viele Einträge (mehr als MAX; dann bleibt alles unverändert).
         * Die Kennungen der verworfenen Fotos werden an {@code verworfen} angehängt (falls nicht null), damit der Server ihren Zwischenspeicher freigeben kann.
         */
        synchronized int ersetzen(List<String> ids, List<String> verworfen) {
            if (!aktiv) return -1;
            if (ids == null) ids = java.util.Collections.emptyList();
            if (ids.size() > MAX) return -2;
            java.util.LinkedHashSet<String> neu = new java.util.LinkedHashSet<>();
            for (String id : ids) if (streamFoto(id)) neu.add(id);
            java.util.Iterator<Map.Entry<String, String>> it = idZuToken.entrySet().iterator();
            while (it.hasNext()) {
                Map.Entry<String, String> e = it.next();
                if (neu.contains(e.getKey())) continue;
                tokenZuId.remove(e.getValue());
                if (verworfen != null) verworfen.add(e.getKey());
                it.remove();
            }
            for (String id : neu) freigeben(id);
            return idZuToken.size();
        }

        /** Foto freigeben (Token anlegen oder das vorhandene nehmen). null: keine Sitzung, ungültige Kennung, Video oder Tabelle voll. */
        synchronized String freigeben(String id) {
            if (!aktiv || !streamFoto(id)) return null;
            String t = idZuToken.get(id);
            if (t != null) return t;
            if (tokenZuId.size() >= MAX) return null;
            do {
                StringBuilder b = new StringBuilder();
                for (int i = 0; i < TOKEN_LAENGE; i++) b.append(TOKEN_ALPHABET.charAt(rnd.nextInt(TOKEN_ALPHABET.length())));
                t = b.toString();
            } while (tokenZuId.containsKey(t));
            tokenZuId.put(t, id);
            idZuToken.put(id, t);
            return t;
        }

        /** Token des schon freigegebenen Fotos oder null (legt nichts an). */
        synchronized String tokenVon(String id) { return aktiv && id != null ? idZuToken.get(id) : null; }

        /** Foto zum Token oder null (unbekannt, Sitzung beendet). */
        synchronized String foto(String token) { return aktiv && token != null ? tokenZuId.get(token) : null; }
    }

    // ---------------------------------------------------------------- Anfrage und Antwort

    /** 2.57.2 (TD-04): Gesamtfrist für Anfragezeile und Kopfzeilen einer Verbindung; wer nur tröpfelt, belegt keinen der vier Arbeiter länger. */
    static final long KOPF_MS = 10_000L;
    static final int MAX_ZEILE = 2048, MAX_KOPFZEILEN = 60;

    /**
     * Liest eine Zeile (bis LF, CR wird übergangen) aus dem Strom. Fehler (IOException): Zeile länger als {@link #MAX_ZEILE} oder die Gesamtfrist (Uhrzeit in ms, System.currentTimeMillis) ist überschritten
     * – auch wenn die Gegenstelle zwischendurch Zeichen liefert (das Lese-Zeitlimit des Sockets allein fängt nur Stillstand ab). null = Strom zu Ende ohne Zeichen.
     */
    static String zeile(java.io.InputStream in, long frist) throws java.io.IOException {
        java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
        int c;
        while ((c = in.read()) >= 0) {
            if (System.currentTimeMillis() > frist) throw new java.io.IOException("Kopfzeilen zu langsam");
            if (c == '\n') break;
            if (c != '\r') b.write(c);
            if (b.size() > MAX_ZEILE) throw new java.io.IOException("Zeile zu lang");
        }
        if (c < 0 && b.size() == 0) return null;
        return new String(b.toByteArray(), java.nio.charset.StandardCharsets.ISO_8859_1);
    }

    /** {Methode, Ziel} aus „GET /cast/x.jpg HTTP/1.1“; null, wenn die Zeile keine gültige Anfrage ist. */
    static String[] anfrage(String zeile) {
        if (zeile == null || zeile.length() > 1024) return null;
        String[] p = zeile.split(" ", -1);
        if (p.length != 3 || p[0].isEmpty() || p[1].isEmpty() || !p[2].startsWith("HTTP/1.")) return null;
        for (int i = 0; i < p[0].length(); i++) if (p[0].charAt(i) < 'A' || p[0].charAt(i) > 'Z') return null;
        for (int i = 0; i < p[1].length(); i++) if (p[1].charAt(i) <= ' ' || p[1].charAt(i) > '~') return null;
        return new String[]{p[0], p[1]};
    }

    /**
     * Bereichsangabe „Range: bytes=a-b“ (einfach, auch „a-“ und „-n“) für eine Datei der Länge len. Rückgabe {von, bis} (einschließlich);
     * null = kein (oder nicht verwertbarer, auch mehrfacher) Bereich: dann die ganze Datei mit 200; {-1, -1} = nicht erfüllbar (416).
     */
    static long[] bereich(String kopf, long len) {
        if (kopf == null) return null;
        String h = kopf.trim();
        if (!h.regionMatches(true, 0, "bytes=", 0, 6)) return null;
        String s = h.substring(6).trim();
        if (s.indexOf(',') >= 0) return null;
        int d = s.indexOf('-');
        if (d < 0) return null;
        String a = s.substring(0, d).trim(), b = s.substring(d + 1).trim();
        if ((a.isEmpty() && b.isEmpty()) || a.length() > 15 || b.length() > 15) return null;
        for (String z : new String[]{a, b}) for (int i = 0; i < z.length(); i++) if (z.charAt(i) < '0' || z.charAt(i) > '9') return null;
        long von, bis;
        if (a.isEmpty()) {                      // letzte n Bytes
            long n = Long.parseLong(b);
            if (n == 0 || len == 0) return new long[]{-1, -1};
            von = Math.max(0, len - n); bis = len - 1;
        } else {
            von = Long.parseLong(a);
            bis = b.isEmpty() ? len - 1 : Math.min(Long.parseLong(b), len - 1);
            if (von >= len) return new long[]{-1, -1};
            if (bis < von) return null;         // ungültig: ignorieren
        }
        return new long[]{von, bis};
    }

    static String statusText(int code) {
        switch (code) {
            case 200: return "OK";
            case 204: return "No Content";
            case 206: return "Partial Content";
            case 400: return "Bad Request";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 405: return "Method Not Allowed";
            case 416: return "Range Not Satisfiable";
            case 500: return "Internal Server Error";
            default: return "Error";
        }
    }

    /**
     * Kopf einer Antwort mit den Köpfen, die der Chromecast-Empfänger braucht (CORS: Access-Control-Allow-Origin *, Expose-Headers; Preflight über 204).
     * von/bis/gesamt nur bei 206 (Content-Range) und 416 (gesamt); laenge = Länge des Inhalts dieser Antwort (0 bei 204/404/…).
     */
    static String kopf(int code, String typ, long laenge, long von, long bis, long gesamt) {
        StringBuilder b = new StringBuilder();
        b.append("HTTP/1.1 ").append(code).append(' ').append(statusText(code)).append("\r\n");
        b.append("Content-Type: ").append(typ == null ? "text/plain" : typ).append("\r\n");
        b.append("Content-Length: ").append(laenge).append("\r\n");
        if (code == 200 || code == 206) b.append("Accept-Ranges: bytes\r\n");
        if (code == 206) b.append("Content-Range: bytes ").append(von).append('-').append(bis).append('/').append(gesamt).append("\r\n");
        if (code == 416) b.append("Content-Range: bytes */").append(gesamt).append("\r\n");
        b.append("Access-Control-Allow-Origin: *\r\n");
        b.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\r\n");
        if (code == 204) {
            b.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n");
            b.append("Access-Control-Allow-Headers: Range, Content-Type\r\n");
            b.append("Access-Control-Max-Age: 600\r\n");
        }
        if (code == 405) b.append("Allow: GET, HEAD, OPTIONS\r\n");
        b.append("Cache-Control: no-store\r\n");
        b.append("X-Content-Type-Options: nosniff\r\n");
        b.append("Connection: close\r\n\r\n");
        return b.toString();
    }

    /** Größe für den Fernseher: lange Seite höchstens 2000 px (nie größer als das Original), Seitenverhältnis bleibt. */
    static int[] zielGroesse(int w, int h, int maxLang) {
        if (w <= 0 || h <= 0) return new int[]{Math.max(w, 0), Math.max(h, 0)};
        int big = Math.max(w, h);
        if (big <= maxLang) return new int[]{w, h};
        double s = (double) maxLang / big;
        return new int[]{Math.max(1, (int) Math.round(w * s)), Math.max(1, (int) Math.round(h * s))};
    }

    // ---------------------------------------------------------------- Zustand und Fehlertexte für die Seite (wie in Meine Touren 3.82.2)

    static String klein(String s, int max) {
        if (s == null) return "";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length() && b.length() < max; i++) {
            char c = s.charAt(i);
            b.append(c < ' ' ? ' ' : c);
        }
        return b.toString().trim();
    }

    static String quote(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < ' ') b.append(' ');
            else b.append(c);
        }
        return b.append('"').toString();
    }

    /** Zustand für die Seite als JSON: {"zustand":"aus|verbinde|verbunden|fehler","geraet":"…","fehler":"…","detail":"…"}; detail nur bei Fehlern (Codes, Klassenname), keine Daten. */
    static String status(String zustand, String geraet, String fehler, String detail) {
        return "{\"zustand\":" + quote(klein(zustand, 20)) + ",\"geraet\":" + quote(klein(geraet, 80))
                + ",\"fehler\":" + quote(klein(fehler, 40)) + ",\"detail\":" + quote(klein(detail, 60)) + "}";
    }

    static String status(String zustand, String geraet, String fehler) { return status(zustand, geraet, fehler, ""); }

    /** Name des Leerlauf-Grundes im Medienstatus (MediaStatus.IDLE_REASON_*): 1 FINISHED, 2 CANCELED, 3 INTERRUPTED, 4 ERROR; sonst "I<Zahl>"; 0 = leer. */
    static String idleGrund(int g) {
        switch (g) {
            case 0: return "";
            case 1: return "FINISHED";
            case 2: return "CANCELED";
            case 3: return "INTERRUPTED";
            case 4: return "ERROR";
            default: return "I" + g;
        }
    }

    /** Nur harmlose Zeichen (Buchstaben, Ziffern, _ . : -) für die Anzeige in der Diashow; alles andere wird zu „_“, höchstens max Zeichen. */
    static String harmlos(String s, int max) {
        if (s == null) return "";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length() && b.length() < max; i++) {
            char c = s.charAt(i);
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '.' || c == ':' || c == '-';
            if (ok) b.append(c); else if (b.length() > 0 && b.charAt(b.length() - 1) != '_') b.append('_');
        }
        int e = b.length();
        while (e > 0 && b.charAt(e - 1) == '_') e--;
        return b.substring(0, e);
    }

    /** Fehlerursache beim Laden eines Fotos auf den Fernseher als kurzer Text („Code: …“), z. B. "S2100/E905/LOAD_FAILED/ERROR": S = Status-Code, E = Fehlercode des Empfängers, Grund, Leerlauf-Grund. Höchstens 60 Zeichen. */
    static String ladeDetail(int statusCode, String statusText, int fehlerCode, String fehlerGrund, int idle) {
        StringBuilder b = new StringBuilder();
        if (statusCode != 0) b.append('S').append(statusCode);
        String t = harmlos(statusText, 24);
        if (!t.isEmpty()) b.append(b.length() > 0 ? "/" : "").append(t);
        if (fehlerCode > 0) b.append(b.length() > 0 ? "/" : "").append('E').append(fehlerCode);
        String g = harmlos(fehlerGrund, 24);
        if (!g.isEmpty()) b.append(b.length() > 0 ? "/" : "").append(g);
        String i = idleGrund(idle);
        if (!i.isEmpty()) b.append(b.length() > 0 ? "/" : "").append(i);
        String r = b.toString();
        return r.length() > 60 ? r.substring(0, 60) : r;
    }

    /** Adresse fürs Protokoll ohne Schema, Abfrage und ohne das Token („192.168.178.20:41234/cast/*.jpg“): Das Token gehört nicht ins Protokoll. */
    static String urlFuerLog(String url) {
        if (url == null) return "";
        String u = url.trim();
        int sch = u.indexOf("://");
        if (sch >= 0) u = u.substring(sch + 3);
        int q = u.indexOf('?');
        if (q >= 0) u = u.substring(0, q);
        int c = u.indexOf("/cast/");
        if (c >= 0) u = u.substring(0, c) + "/cast/*.jpg";
        return klein(u, 100);
    }

    /** Nur der Klassenname einer Ausnahme (ohne Paket, nur Buchstaben/Ziffern/_/$), für die Anzeige in der Diashow. */
    static String klassenname(Throwable t) {
        if (t == null) return "";
        String n = t.getClass().getSimpleName();
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < n.length() && b.length() < 60; i++) {
            char c = n.charAt(i);
            if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '$') b.append(c);
        }
        return b.toString();
    }

    /** Eine Zeile für die App-Diagnose: „Klassenname: Meldung“, Meldung auf 120 Zeichen gekürzt, ohne Zeilenumbrüche. */
    static String fehlerText(Throwable t) {
        if (t == null) return "";
        String m = t.getMessage() == null ? "" : t.getMessage().replace('\n', ' ').replace('\r', ' ').trim();
        if (m.length() > 120) m = m.substring(0, 120);
        return t.getClass().getSimpleName() + (m.isEmpty() ? "" : ": " + m);
    }
}
