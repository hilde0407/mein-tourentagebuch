import de.tourentagebuch.app.UploadRoute;

/** Prüft die Wegeentscheidung des WLAN-Empfangs ohne Android: vor allem, dass eine Adresse ohne
 * abschließenden Schrägstrich weitergeleitet statt mit „Nicht gefunden“ abgewiesen wird. */
public class UploadServerCheck {
    static void check(boolean ok, String msg) { if (!ok) { System.out.println("FEHLER: " + msg); System.exit(1); } }

    public static void main(String[] a) {
        String t = "ab3xk";
        check(UploadRoute.decide("GET", "/" + t, t) == UploadRoute.REDIRECT, "Adresse ohne Schrägstrich muss weiterleiten");
        check(UploadRoute.decide("GET", "/" + t + "/", t) == UploadRoute.PAGE, "Adresse mit Schrägstrich muss die Seite liefern");
        check(UploadRoute.decide("POST", "/" + t + "/up", t) == UploadRoute.UPLOAD, "Hochladen muss erkannt werden");
        check(UploadRoute.decide("GET", "/" + t + "/up", t) == UploadRoute.NOT_FOUND, "GET auf /up ist kein Hochladen");
        check(UploadRoute.decide("GET", "/anders", t) == UploadRoute.NOT_FOUND, "falsches Kennwort muss abgelehnt werden");
        check(UploadRoute.decide("GET", "/" + t + "x", t) == UploadRoute.NOT_FOUND, "Pfad, der nur mit dem Kennwort beginnt, darf nicht reichen");
        check(UploadRoute.decide("GET", "/", t) == UploadRoute.NOT_FOUND, "leerer Pfad ohne Kennwort muss abgelehnt werden");
        // 2.52.1: Kennwort 10 Zeichen aus dem 31er-Alphabet, alle Zeichen vorkommend, keine zwei gleich langen Reihen gleich
        java.util.Random rnd = new java.util.Random(42);
        java.util.Set<String> seen = new java.util.HashSet<String>();
        int[] zaehl = new int[UploadRoute.KENNWORT_ZEICHEN.length()];
        for (int i = 0; i < 3000; i++) {
            String k = UploadRoute.neuesKennwort(rnd);
            check(k.length() == 10, "Kennwort muss 10 Zeichen haben: " + k);
            for (char c : k.toCharArray()) { int x = UploadRoute.KENNWORT_ZEICHEN.indexOf(c); check(x >= 0, "unerlaubtes Zeichen " + c); zaehl[x]++; }
            seen.add(k);
        }
        check(UploadRoute.KENNWORT_LAENGE == 10 && UploadRoute.KENNWORT_ZEICHEN.length() == 31, "Alphabet/Länge");
        check(seen.size() == 3000, "Kennwörter wiederholen sich");
        int min = Integer.MAX_VALUE, max = 0; for (int z : zaehl) { min = Math.min(min, z); max = Math.max(max, z); }
        check(min > 700 && max < 1200, "Zeichen ungleich verteilt: " + min + ".." + max);      // Erwartung ≈ 968
        String k10 = UploadRoute.neuesKennwort(rnd);
        check(UploadRoute.decide("GET", "/" + k10 + "/", k10) == UploadRoute.PAGE && UploadRoute.decide("GET", "/" + k10.substring(0, 5) + "/", k10) == UploadRoute.NOT_FOUND, "die ersten 5 Zeichen reichen nicht");
        // Nur private Absender
        for (String ok : new String[]{"192.168.0.5", "10.1.2.3", "172.16.0.1", "172.31.255.254"}) check(UploadRoute.istPrivat(ok), "privat: " + ok);
        for (String no : new String[]{"8.8.8.8", "127.0.0.1", "100.64.0.1", "169.254.1.1", "172.15.0.1", "172.32.0.1", "192.169.0.1", "::1", "", null, "abc", "300.1.1.1", "192.168.0"}) check(!UploadRoute.istPrivat(no), "nicht privat: " + no);
        // Sperre: 10 Fehlversuche → 60 s gesperrt, andere Adresse unberührt, danach wieder frei
        UploadRoute.Sperre sp = new UploadRoute.Sperre();
        long t0 = 1_000_000L;
        for (int i = 0; i < 9; i++) { check(!sp.gesperrt("192.168.0.9", t0 + i), "vor dem 10. Fehlversuch nicht gesperrt"); sp.fehler("192.168.0.9", t0 + i); }
        check(!sp.gesperrt("192.168.0.9", t0 + 9), "9 Fehlversuche reichen nicht");
        sp.fehler("192.168.0.9", t0 + 9);
        check(sp.gesperrt("192.168.0.9", t0 + 10) && sp.gesperrt("192.168.0.9", t0 + 9 + 59_999), "nach 10 Fehlversuchen gesperrt");
        check(!sp.gesperrt("192.168.0.9", t0 + 9 + 60_000), "nach 60 s wieder frei");
        check(!sp.gesperrt("192.168.0.10", t0 + 10), "andere Adresse nicht gesperrt");
        for (int i = 0; i < 9; i++) sp.fehler("192.168.0.9", t0 + 70_000 + i);
        check(!sp.gesperrt("192.168.0.9", t0 + 70_100), "nach der Sperre beginnt die Zählung neu (9 < 10)");
        // gültiger Aufruf setzt den Zähler zurück; alte Fehlversuche (> 10 min) verfallen
        UploadRoute.Sperre s2 = new UploadRoute.Sperre();
        for (int i = 0; i < 9; i++) s2.fehler("10.0.0.2", t0 + i);
        s2.ok("10.0.0.2"); s2.fehler("10.0.0.2", t0 + 20);
        check(!s2.gesperrt("10.0.0.2", t0 + 21), "ok() setzt zurück");
        UploadRoute.Sperre s3 = new UploadRoute.Sperre();
        for (int i = 0; i < 9; i++) s3.fehler("10.0.0.3", t0 + i);
        s3.fehler("10.0.0.3", t0 + 11 * 60_000L);
        check(!s3.gesperrt("10.0.0.3", t0 + 11 * 60_000L + 1), "alte Fehlversuche verfallen");
        // Tabelle bleibt klein
        UploadRoute.Sperre s4 = new UploadRoute.Sperre();
        for (int i = 0; i < 5000; i++) s4.fehler("10.1." + (i / 250) + "." + (i % 250), t0 + i);
        check(s4.groesse() <= 512, "Tabelle wächst unbegrenzt: " + s4.groesse());
        System.out.println("OK");
    }
}
