package de.tourentagebuch.app;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;

/** Prüft die Regeln für „Diashow auf den Fernseher streamen“ (reines Java, kein Android-SDK nötig). Aufruf: java -cp <out> de.tourentagebuch.app.CastRegelnCheck */
public class CastRegelnCheck {
    static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
    }

    static List<String[]> l(String... nameIp) {
        List<String[]> r = new ArrayList<>();
        for (int i = 0; i + 1 < nameIp.length; i += 2) r.add(new String[]{nameIp[i], nameIp[i + 1]});
        return r;
    }

    public static void main(String[] a) {
        // ---- Adressprüfung: nur 10/8, 172.16/12, 192.168/16
        for (String ip : new String[]{"192.168.178.23", "192.168.0.1", "10.0.0.5", "10.255.255.254", "172.16.0.1", "172.31.255.254", "192.168.255.255"}) check(CastRegeln.istPrivat(ip), "privat: " + ip);
        for (String ip : new String[]{"172.15.255.255", "172.32.0.1", "100.64.0.1", "100.127.1.1", "169.254.1.1", "127.0.0.1", "0.0.0.0", "8.8.8.8", "192.169.1.1", "11.0.0.1", "192.168.1", "192.168.1.1.1",
                "192.168.1.256", "192.168.1.-1", "192.168.1.", "", " 192.168.1.1", "192.168.1.1 ", "192.168.1.a", "::1", "fe80::1", "fd00::1", "nas.local", "localhost", "192.168.0001.1", null})
            check(!CastRegeln.istPrivat(ip), "nicht privat: " + ip);
        check(CastRegeln.ipv4("1.2.3.4") != null && CastRegeln.ipv4("1.2.3") == null && CastRegeln.ipv4("1.2.3.4.5") == null, "ipv4 Form");

        // ---- Schnittstellen und beste Adresse
        for (String n : new String[]{"rmnet_data0", "v4-wlan0", "clat4", "ap0", "p2p0", "tun0", "ipsec0", "dummy0", "lo", "ccmni1", "tailscale0", "wg0", "", null}) check(!CastRegeln.schnittstelleTaugt(n), "Schnittstelle unbrauchbar: " + n);
        for (String n : new String[]{"wlan0", "wlan1", "eth0", "swlan0x".substring(1), "bt-pan"}) check(CastRegeln.schnittstelleTaugt(n), "Schnittstelle ok: " + n);
        check("192.168.178.23".equals(CastRegeln.besteAdresse(l("rmnet0", "10.20.30.40", "wlan0", "192.168.178.23"))), "WLAN gewinnt");
        check("192.168.178.23".equals(CastRegeln.besteAdresse(l("eth0", "10.0.0.2", "wlan0", "192.168.178.23"))), "WLAN vor Kabel");
        check("10.0.0.2".equals(CastRegeln.besteAdresse(l("eth0", "10.0.0.2", "bt-pan", "192.168.44.1"))), "Kabel vor Rest");
        check(CastRegeln.besteAdresse(l("rmnet0", "10.20.30.40", "wlan0", "100.64.1.1", "tun0", "192.168.1.5", "ap0", "192.168.43.1")) == null, "Mobilfunk, VPN-Bereich, Tunnel, Hotspot: keine Adresse");
        check(CastRegeln.besteAdresse(l("wlan0", "169.254.3.3")) == null && CastRegeln.besteAdresse(new ArrayList<String[]>()) == null && CastRegeln.besteAdresse(null) == null, "link-lokal/leer: keine Adresse");

        // ---- Kennungen
        for (String id : new String[]{"0123456789abcdef0123", "zz01aaaaaa", "a_b-C9"}) check(CastRegeln.streamFoto(id), "Foto-Kennung ok: " + id);
        for (String id : new String[]{"", null, "../x", "a/b", "a.b", "a b", "a\n", "%2e%2e", "x".repeat(65), "0123456789abcdef012v", "ä", "a\\b"}) check(!CastRegeln.streamFoto(id), "Foto-Kennung abgelehnt: " + id);
        check(CastRegeln.fotoIdOk("0123456789abcdef012v") && !CastRegeln.streamFoto("0123456789abcdef012v"), "Videos (…v) werden nicht gestreamt");

        // ---- Pfad
        String t24 = "abcdefghij0123456789wxyz";
        check(t24.length() == CastRegeln.TOKEN_LAENGE, "Testtoken hat die Länge");
        check(t24.equals(CastRegeln.tokenAusPfad("/cast/" + t24 + ".jpg")) && t24.equals(CastRegeln.tokenAusPfad("/cast/" + t24 + ".jpg?x=1")), "Pfad mit Token");
        for (String p : new String[]{null, "", "/", "/cast/", "/cast/.jpg", "/cast/" + t24, "/cast/" + t24 + ".png", "/cast/" + t24 + ".jpg/", "/cast/" + t24 + "x.jpg", "/cast/" + t24.substring(1) + ".jpg",
                "/cast/../" + t24 + ".jpg", "/cast/..%2f..%2fetc%2fpasswd.jpg", "/cast//" + t24 + ".jpg", "cast/" + t24 + ".jpg", "/Cast/" + t24 + ".jpg", "/cast/" + t24.toUpperCase() + ".jpg",
                "/photo/0123456789abcdef0123.jpg", "/cast/../../data/data/de.tourentagebuch.app/files/app.log", "/cast/" + t24.substring(0, 20) + "../.jpg", "/cast/" + t24.substring(0, 20) + "%00..jpg",
                "http://192.168.1.2/cast/" + t24 + ".jpg", "/cast/" + t24 + ".jpg\n", "/cast/a/" + t24.substring(2) + ".jpg", "/x/cast/" + t24 + ".jpg", "/cast/" + "a".repeat(300) + ".jpg"})
            check(CastRegeln.tokenAusPfad(p) == null, "Pfad abgelehnt: " + p);

        // ---- Token-Tabelle
        CastRegeln.Tabelle t = new CastRegeln.Tabelle(new Random(42));
        check(!t.aktiv() && t.freigeben("0123456789abcdef0123") == null && t.foto(t24) == null, "ohne Sitzung nichts freigegeben");
        t.neu();
        check(t.aktiv() && t.groesse() == 0, "neue Sitzung leer");
        String ta = t.freigeben("0123456789abcdef0123"), tb = t.freigeben("fedcba98765432100123");
        check(ta != null && tb != null && !ta.equals(tb) && ta.length() == 24 && tb.length() == 24, "zwei verschiedene Token");
        check(ta.matches("[a-z0-9]{24}"), "Token-Zeichen");
        check(ta.equals(t.freigeben("0123456789abcdef0123")) && ta.equals(t.tokenVon("0123456789abcdef0123")) && t.groesse() == 2, "gleiches Foto, gleiches Token");
        check("0123456789abcdef0123".equals(t.foto(ta)) && "fedcba98765432100123".equals(t.foto(tb)), "Token führt zum Foto");
        check(t.foto("aaaaaaaaaaaaaaaaaaaaaaaa") == null && t.foto(null) == null && t.foto("../../x") == null, "unbekanntes Token: kein Foto");
        check(t.freigeben("../etc/passwd") == null && t.freigeben("") == null && t.freigeben(null) == null && t.freigeben("0123456789abcdef012v") == null, "ungültige Kennung und Video: kein Token");
        check(t.tokenVon("nichtfreigegeben0000") == null && t.groesse() == 2, "tokenVon legt nichts an");
        String alt = ta;
        t.neu();
        check(t.groesse() == 0 && t.foto(alt) == null && t.foto(tb) == null, "neue Sitzung: alte Token ungültig");
        String ta2 = t.freigeben("0123456789abcdef0123");
        check(ta2 != null && !ta2.equals(alt), "neue Sitzung: neues Token für dasselbe Foto");
        t.beenden();
        check(!t.aktiv() && t.foto(ta2) == null && t.tokenVon("0123456789abcdef0123") == null && t.groesse() == 0 && t.freigeben("0123456789abcdef0123") == null, "nach Ende alles 404");
        // Einmaligkeit und Obergrenze
        CastRegeln.Tabelle g = new CastRegeln.Tabelle();
        g.neu();
        Set<String> alle = new HashSet<>();
        for (int i = 0; i < CastRegeln.Tabelle.MAX; i++) { String k = g.freigeben("f" + i); check(k != null && alle.add(k), "Token einmalig " + i); }
        check(g.freigeben("zuviel") == null && g.groesse() == CastRegeln.Tabelle.MAX, "Obergrenze");
        check(g.freigeben("f5") != null, "vorhandenes Foto bleibt auch bei voller Tabelle");

        // ---- 2.36.1: ersetzen (gleitendes Fenster)
        check(CastRegeln.Tabelle.MAX == 64, "Obergrenze 64");
        CastRegeln.Tabelle w = new CastRegeln.Tabelle(new Random(7));
        java.util.List<String> weg = new java.util.ArrayList<>();
        check(w.ersetzen(Arrays.asList("0123456789abcdef0123"), weg) == -1, "ersetzen ohne Sitzung: -1");
        w.neu();
        String[] k = new String[8]; for (int i = 0; i < 8; i++) k[i] = String.format("%020x", 0x1000 + i);
        check(w.ersetzen(Arrays.asList(k[0], k[1], k[2], k[2], "../x", "0123456789abcdef012v"), weg) == 3 && weg.isEmpty(), "ersetzen: doppelte, ungültige und Videos übersprungen");
        String t0 = w.tokenVon(k[0]), t1 = w.tokenVon(k[1]), t2 = w.tokenVon(k[2]);
        check(t0 != null && t1 != null && t2 != null && !t0.equals(t1), "Token vergeben");
        check(w.ersetzen(Arrays.asList(k[1], k[2], k[3]), weg) == 3, "Fenster rutscht weiter");
        check(t1.equals(w.tokenVon(k[1])) && t2.equals(w.tokenVon(k[2])), "bereits freigegebene behalten ihr Token");
        check(w.tokenVon(k[3]) != null && w.tokenVon(k[0]) == null && w.foto(t0) == null && k[1].equals(w.foto(t1)), "nicht mehr genanntes Foto samt Token verworfen (404)");
        check(weg.equals(Arrays.asList(k[0])), "verworfene Kennungen gemeldet (für den Zwischenspeicher)");
        java.util.List<String> viele = new java.util.ArrayList<>(); for (int i = 0; i < 65; i++) viele.add(String.format("%020x", 0x2000 + i));
        check(w.ersetzen(viele, null) == -2 && w.groesse() == 3 && k[1].equals(w.foto(t1)), "mehr als 64: abgelehnt, nichts verändert");
        viele.remove(64);
        check(w.ersetzen(viele, null) == 64 && w.groesse() == 64 && w.foto(t1) == null, "genau 64 erlaubt");
        check(w.ersetzen(new java.util.ArrayList<String>(), null) == 0 && w.groesse() == 0, "leere Liste: alles verworfen");
        w.beenden();
        check(w.ersetzen(Arrays.asList(k[0]), null) == -1, "nach Ende: -1");

        // ---- Anfragezeile
        check(Arrays.equals(CastRegeln.anfrage("GET /cast/" + t24 + ".jpg HTTP/1.1"), new String[]{"GET", "/cast/" + t24 + ".jpg"}) && CastRegeln.anfrage("OPTIONS /cast/x HTTP/1.0") != null, "Anfrage");
        for (String s : new String[]{null, "", "GET", "GET /x", "GET /x FTP/1.1", "get /x HTTP/1.1", "GET  /x HTTP/1.1", "GET /x y HTTP/1.1", "GET /ä HTTP/1.1", "GET /x\t HTTP/1.1", "G3T /x HTTP/1.1", "GET /" + "a".repeat(1100) + " HTTP/1.1"})
            check(CastRegeln.anfrage(s) == null, "Anfrage abgelehnt: " + s);

        // ---- Range
        check(CastRegeln.bereich(null, 1000) == null && CastRegeln.bereich("", 1000) == null, "kein Range");
        check(Arrays.equals(CastRegeln.bereich("bytes=0-99", 1000), new long[]{0, 99}), "0-99");
        check(Arrays.equals(CastRegeln.bereich("bytes=100-", 1000), new long[]{100, 999}), "100-");
        check(Arrays.equals(CastRegeln.bereich("bytes=-100", 1000), new long[]{900, 999}), "-100");
        check(Arrays.equals(CastRegeln.bereich("bytes=-5000", 1000), new long[]{0, 999}), "-n größer als Datei");
        check(Arrays.equals(CastRegeln.bereich("bytes=900-5000", 1000), new long[]{900, 999}), "Ende über der Datei gekürzt");
        check(Arrays.equals(CastRegeln.bereich("BYTES=5-5", 1000), new long[]{5, 5}) && Arrays.equals(CastRegeln.bereich(" bytes= 7 - 9 ", 1000), new long[]{7, 9}), "Groß/Klein, Leerzeichen");
        check(Arrays.equals(CastRegeln.bereich("bytes=1000-", 1000), new long[]{-1, -1}) && Arrays.equals(CastRegeln.bereich("bytes=2000-2100", 1000), new long[]{-1, -1}) && Arrays.equals(CastRegeln.bereich("bytes=-0", 1000), new long[]{-1, -1}), "nicht erfüllbar");
        check(Arrays.equals(CastRegeln.bereich("bytes=0-", 0), new long[]{-1, -1}), "leere Datei: nicht erfüllbar");
        for (String r : new String[]{"bytes=0-1,5-9", "bytes=", "bytes=-", "bytes=a-b", "bytes=5", "items=0-5", "bytes=9-3", "bytes=0-99999999999999999999", "bytes=--5", "bytes=1-2-3", "bytes=+1-2"})
            check(CastRegeln.bereich(r, 1000) == null, "Range ignoriert: " + r);

        // ---- Antwortköpfe
        String k200 = CastRegeln.kopf(200, "image/jpeg", 1234, 0, 1233, 1234);
        check(k200.startsWith("HTTP/1.1 200 OK\r\n") && k200.endsWith("\r\n\r\n") && k200.contains("Content-Type: image/jpeg\r\n") && k200.contains("Content-Length: 1234\r\n") && k200.contains("Accept-Ranges: bytes\r\n"), "200");
        check(k200.contains("Access-Control-Allow-Origin: *\r\n") && k200.contains("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\r\n") && k200.contains("Connection: close\r\n") && !k200.contains("\r\nContent-Range:"), "200 CORS");
        String k206 = CastRegeln.kopf(206, "image/jpeg", 100, 0, 99, 1234);
        check(k206.startsWith("HTTP/1.1 206 Partial Content\r\n") && k206.contains("Content-Range: bytes 0-99/1234\r\n") && k206.contains("Content-Length: 100\r\n") && k206.contains("Accept-Ranges: bytes\r\n") && k206.contains("Access-Control-Allow-Origin: *\r\n"), "206");
        String k204 = CastRegeln.kopf(204, "text/plain", 0, 0, 0, 0);
        check(k204.startsWith("HTTP/1.1 204 No Content\r\n") && k204.contains("Access-Control-Allow-Origin: *\r\n") && k204.contains("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n") && k204.contains("Access-Control-Allow-Headers: Range, Content-Type\r\n") && k204.contains("Access-Control-Max-Age: 600\r\n"), "Preflight 204");
        String k416 = CastRegeln.kopf(416, "text/plain", 0, 0, 0, 1234);
        check(k416.startsWith("HTTP/1.1 416 Range Not Satisfiable\r\n") && k416.contains("Content-Range: bytes */1234\r\n") && k416.contains("Access-Control-Allow-Origin: *\r\n"), "416");
        String k404 = CastRegeln.kopf(404, "text/plain", 0, 0, 0, 0);
        check(k404.startsWith("HTTP/1.1 404 Not Found\r\n") && k404.contains("Access-Control-Allow-Origin: *\r\n") && !k404.contains("\r\nAccept-Ranges:"), "404 mit CORS");
        check(CastRegeln.kopf(405, null, 0, 0, 0, 0).contains("Allow: GET, HEAD, OPTIONS\r\n") && CastRegeln.kopf(400, null, 0, 0, 0, 0).startsWith("HTTP/1.1 400 Bad Request\r\n"), "405/400");
        for (int c : new int[]{200, 204, 206, 400, 403, 404, 405, 416, 500}) check(CastRegeln.kopf(c, "text/plain", 0, 0, 0, 1).contains("Access-Control-Allow-Origin: *"), "CORS bei " + c);
        check(!k200.contains("\r\n\r\n\r\n") && k200.indexOf("\r\n\r\n") == k200.length() - 4, "Kopf endet genau einmal");

        // ---- Größe für den Fernseher
        check(Arrays.equals(CastRegeln.zielGroesse(4000, 3000, 2000), new int[]{2000, 1500}) && Arrays.equals(CastRegeln.zielGroesse(3000, 4000, 2000), new int[]{1500, 2000}), "verkleinern");
        check(Arrays.equals(CastRegeln.zielGroesse(1600, 900, 2000), new int[]{1600, 900}) && Arrays.equals(CastRegeln.zielGroesse(2000, 1000, 2000), new int[]{2000, 1000}), "nie vergrößern");
        check(Arrays.equals(CastRegeln.zielGroesse(12000, 1000, 2000), new int[]{2000, 167}) && CastRegeln.zielGroesse(40000, 10, 2000)[1] == 1, "Panorama, mindestens 1 px");

        // ---- Zustand und Fehlertexte (wie in Meine Touren)
        check(CastRegeln.status("verbunden", "TV \"Wohnzimmer\"", "laden", "S2100/E905").equals("{\"zustand\":\"verbunden\",\"geraet\":\"TV \\\"Wohnzimmer\\\"\",\"fehler\":\"laden\",\"detail\":\"S2100/E905\"}"), CastRegeln.status("verbunden", "TV \"Wohnzimmer\"", "laden", "S2100/E905"));
        check(CastRegeln.status("aus", "", "").equals("{\"zustand\":\"aus\",\"geraet\":\"\",\"fehler\":\"\",\"detail\":\"\"}"), "status leer");
        check(CastRegeln.idleGrund(4).equals("ERROR") && CastRegeln.idleGrund(1).equals("FINISHED") && CastRegeln.idleGrund(0).isEmpty() && CastRegeln.idleGrund(9).equals("I9"), "Leerlauf-Grund");
        check(CastRegeln.harmlos("Load failed: <x> \"y\"\n", 40).equals("Load_failed:_x_y") && CastRegeln.harmlos(null, 5).isEmpty() && CastRegeln.harmlos("abcdefgh", 5).equals("abcde"), "harmlos");
        check(CastRegeln.ladeDetail(2100, "FAILED", 905, "LOAD_FAILED", 4).equals("S2100/FAILED/E905/LOAD_FAILED/ERROR"), "Detail voll");
        check(CastRegeln.ladeDetail(2100, null, 0, "", 0).equals("S2100") && CastRegeln.ladeDetail(0, null, 0, null, 4).equals("ERROR") && CastRegeln.ladeDetail(0, null, 0, null, 0).isEmpty(), "Detail nur Code / Leerlauf / leer");
        check(CastRegeln.ladeDetail(2100, "x".repeat(100), 1, "y".repeat(100), 4).length() <= 60 && CastRegeln.ladeDetail(2100, "a<b>\"c\\", 0, "", 0).matches("[A-Za-z0-9_./:\\-]+"), "Detail kurz und harmlos");
        String log = CastRegeln.urlFuerLog("http://192.168.178.23:41234/cast/" + t24 + ".jpg");
        check(log.equals("192.168.178.23:41234/cast/*.jpg") && !log.contains(t24), "Adresse fürs Protokoll ohne Token: " + log);
        check(!CastRegeln.urlFuerLog("http://192.168.1.2:1/cast/" + t24 + ".jpg?s=geheim").contains("geheim") && CastRegeln.urlFuerLog(null).isEmpty(), "Protokoll ohne Abfrage");
        check(CastRegeln.klassenname(new IllegalStateException("x")).equals("IllegalStateException") && CastRegeln.fehlerText(new RuntimeException("a\nb")).equals("RuntimeException: a b"), "Ausnahme-Texte");
        check(CastRegeln.klein("Tour\nA\tB", 50).equals("Tour A B") && CastRegeln.klein(null, 5).isEmpty() && CastRegeln.klein("abcdefgh", 5).equals("abcde"), "Titel bereinigen");

        // ---- 2.36.2: nur Geräte mit Bildschirm
        check(CastRegeln.hatBildschirm(1) && CastRegeln.hatBildschirm(1 | 4 | 2) && !CastRegeln.hatBildschirm(4) && !CastRegeln.hatBildschirm(4 | 32) && !CastRegeln.hatBildschirm(0), "Bildschirm = Bit VIDEO_OUT");
        // ---- 2.36.3: kein „Telefon“, nur echte Cast-Geräte mit Bildschirm
        boolean[] tf = {false, true};
        for (boolean st : tf) for (boolean be : tf) for (boolean bi : tf) {
            check(CastRegeln.zeigeRoute(st, be, bi) == (!st && be && bi), "zeigeRoute " + st + be + bi);
            check(CastRegeln.zeigeGeraet(st, be, bi) == (!st && (!be || bi)), "zeigeGeraet " + st + be + bi);
        }
        // Liste wie im Screenshot: Telefon (Gerät selbst), 2x Küche, TV, Wohnzimmer
        boolean[] r1 = CastRegeln.behalten(new boolean[]{true, false, false, false, false}, new boolean[]{false, true, true, true, true}, new boolean[]{false, true, true, true, true});
        check(!r1[0] && r1[1] && r1[2] && r1[3] && r1[4], "Telefon weg, doppelte Namen bleiben");
        boolean[] r2 = CastRegeln.behalten(new boolean[]{false, false, false}, new boolean[]{true, false, true}, new boolean[]{true, false, false});
        check(r2[0] && !r2[1] && !r2[2], "Unbekannte und Lautsprecher weg, solange ein echtes Gerät da ist");
        boolean[] r3 = CastRegeln.behalten(new boolean[]{true, false, false}, new boolean[]{false, false, false}, new boolean[]{false, false, false});
        check(!r3[0] && r3[1] && r3[2], "Rückfall: nichts lesbar, Unbekannte bleiben, Gerät selbst nie");
        boolean[] r4 = CastRegeln.behalten(new boolean[]{true}, new boolean[]{false}, new boolean[]{false});
        check(!r4[0] && CastRegeln.behalten(new boolean[0], new boolean[0], new boolean[0]).length == 0, "nur das Gerät selbst: leer, kein Absturz");
        check(CastRegeln.status("fehler", "", "kein-bildschirm").contains("\"fehler\":\"kein-bildschirm\""), "Fehlerart kein-bildschirm");

        System.out.println("CastRegelnCheck ok");
    }
}
