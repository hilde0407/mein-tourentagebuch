package de.tourentagebuch.app;

import java.net.URI;
import java.util.Collection;
import java.util.Locale;

/**
 * 2.52.1 Regeln für Weiterleitungen bei Native.http (reines Java ohne Android-Klassen, geprüft mit tests/android/HttpRegelnCheck.java):
 * Anfragen mit Zugangsdaten im Kopf (Cookie, apptoken, Authorization) folgen einer Weiterleitung auf einen ANDEREN Ursprung
 * (Schema, Host oder Port anders) nur ohne diese Kopfzeilen – sonst bekäme ein fremder Server das Token.
 */
final class HttpRegeln {
    private HttpRegeln() { }

    /** Kopfzeilen, die Zugangsdaten tragen (ohne Rücksicht auf Groß-/Kleinschreibung). */
    static boolean geheim(String name) {
        if (name == null) return false;
        String n = name.toLowerCase(Locale.ROOT);
        return n.equals("cookie") || n.equals("apptoken") || n.equals("authorization") || n.equals("proxy-authorization") || n.equals("x-auth-token") || n.equals("x-api-key");
    }

    static boolean hatGeheimes(Collection<String> namen) {
        if (namen == null) return false;
        for (String n : namen) if (geheim(n)) return true;
        return false;
    }

    static boolean istUmleitung(int code) { return code == 301 || code == 302 || code == 303 || code == 307 || code == 308; }

    /** 301/302/303 werden (wie im Browser und bei OkHttp) zu GET ohne Inhalt; 307/308 behalten Methode und Inhalt. */
    static boolean wirdGet(int code) { return code == 301 || code == 302 || code == 303; }

    /** Ziel der Weiterleitung (auch relative Angaben) oder null, wenn es kein http(s)-Ziel ist. */
    static String aufloesen(String basis, String ort) {
        try {
            if (basis == null || ort == null) return null;
            URI u = new URI(basis).resolve(new URI(ort.trim()));
            String s = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
            if ((!s.equals("http") && !s.equals("https")) || u.getHost() == null) return null;
            return u.toString();
        } catch (Exception e) { return null; }
    }

    static int port(URI u) {
        if (u.getPort() >= 0) return u.getPort();
        return "https".equalsIgnoreCase(u.getScheme()) ? 443 : "http".equalsIgnoreCase(u.getScheme()) ? 80 : -1;
    }

    /** Gleicher Ursprung: Schema, Host und Port stimmen überein. Bei Zweifel (nicht lesbar) gilt: nicht gleich. */
    static boolean gleicherUrsprung(String a, String b) {
        try {
            URI x = new URI(a), y = new URI(b);
            return x.getScheme() != null && y.getScheme() != null && x.getHost() != null && y.getHost() != null
                    && x.getScheme().equalsIgnoreCase(y.getScheme()) && x.getHost().equalsIgnoreCase(y.getHost()) && port(x) == port(y);
        } catch (Exception e) { return false; }
    }
}
