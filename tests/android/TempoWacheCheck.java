import de.tourentagebuch.app.TempoWache;

import java.util.Random;

/** 2.69.0: Tempo-Wache mit künstlichen Wanderungen und anschließender Autofahrt (reine Logik, kein Android). */
public class TempoWacheCheck {
    static void check(boolean ok, String msg) { if (!ok) { System.err.println("FEHLER: " + msg); System.exit(1); } }

    /** Fährt eine Spur ab: Ortungen im Takt dt Sekunden, Position entlang eines Breitengrads. */
    static class Sim {
        final TempoWache w; long t = 1_700_000_000_000L; double lat = 48.0; int fragen = 0; Random r = new Random(7);
        Sim(String sport) { w = new TempoWache(); w.starte(sport); }
        /** kmh über sek Sekunden, Ortung alle dt s; gibt true zurück, wenn dabei gefragt wurde. */
        boolean laufe(double kmh, int sek, int dt) {
            boolean q = false;
            for (int s = 0; s < sek; s += dt) {
                t += dt * 1000L; lat += kmh / 3.6 * dt / 111195.0;
                if (w.fix(t, lat + (r.nextDouble() - .5) * 2e-6, 8.0, 5f)) { fragen++; q = true; }
            }
            return q;
        }
    }

    public static void main(String[] a) {
        // Grenzen je Sportart
        check(TempoWache.grenzeKmh("hike") == 12 && TempoWache.grenzeKmh("walk") == 12 && TempoWache.grenzeKmh("snowshoe") == 12, "Wandern 12");
        check(TempoWache.grenzeKmh("run") == 25 && TempoWache.grenzeKmh("trailrun") == 25, "Laufen 25");
        for (String s : new String[]{"bike", "racebike", "mtb", "gravel", "ebike", "emtb", "bikepacking", "skialpin", "skitour", "nordic", "snowboard", "ski", "kayak", "rowing",
                "dragonboat", "rafting", "boat", "skateboard", "inline", "horse", "paraglide", "other", "unbekannt", ""})
            check(TempoWache.grenzeKmh(s) == 0, "ausgenommen: " + s);
        check(TempoWache.grenzeKmh(null) == 0, "null ausgenommen");

        // 1) Wanderung, dann Autofahrt: Frage nach etwas mehr als 2 Minuten, nur einmal
        Sim s = new Sim("hike");
        check(!s.laufe(4.5, 3600, 5), "Wandern ohne Frage");
        boolean q = false; int bis = 0;
        for (int i = 0; i < 40 && !q; i++) { q = s.laufe(50, 5, 5); bis += 5; }
        check(q, "Frage bei Autofahrt");
        check(bis >= 120 && bis <= 145, "Frage nach 2 min (Fenster), war " + bis + " s");
        check(s.w.frage(), "Frage offen");
        s.laufe(50, 900, 5);
        check(s.fragen == 1, "einmal je Fahrt, war " + s.fragen);
        s.w.weiter();
        check(!s.w.frage(), "Weiter beantwortet");
        s.laufe(60, 1800, 5);
        check(s.fragen == 1, "nach Weiter nie wieder bei dieser Fahrt: " + s.fragen);

        // 2) Kurze Staus (unter 2 min langsam, dazwischen schnell) lösen bei einer langen Fahrt keine zweite Frage aus
        s.laufe(3, 60, 5); s.laufe(60, 300, 5); s.laufe(0, 90, 5); s.laufe(60, 400, 5);
        check(s.fragen == 1, "Stau/Ampel keine zweite Frage: " + s.fragen);

        // 3) Neue Fahrt erst nach ruhiger Zeit unter der Grenze (3 min), dann wieder eine Frage
        s.laufe(4, 240, 5);
        check(s.laufe(50, 200, 5), "neue Fahrt nach Wandern: Frage");
        check(s.fragen == 2, "zweite Fahrt zählt: " + s.fragen);

        // 4) Kurze Fahrt unter 2 min (Bus, Seilbahn-Abschnitt) fragt nicht
        Sim k = new Sim("hike");
        k.laufe(4.5, 600, 5);
        check(!k.laufe(30, 110, 5), "unter 2 min keine Frage");
        check(!k.laufe(4.5, 600, 5) && !k.laufe(30, 100, 5) && !k.laufe(4.5, 100, 5) && !k.laufe(30, 100, 5), "mehrere kurze Fahrten (je < 2 min, unterbrochen) fragen nicht");
        check(k.fragen == 0, "keine Frage insgesamt");

        // 5) Schnelles Tempo nur wenige Ausreißer (GPS-Sprung) fragt nicht
        Sim g = new Sim("hike");
        g.laufe(4, 600, 5);
        g.t += 5000; g.lat += 400 / 111195.0; g.w.fix(g.t, g.lat, 8.0, 5f);      // Sprung um 400 m
        check(!g.laufe(4, 600, 5) && g.fragen == 0, "GPS-Sprung kein Alarm");

        // 6) Rad und andere ausgenommene Sportarten: nie
        for (String sp : new String[]{"bike", "ebike", "skialpin", "skitour", "paraglide", "boat", "other"}) {
            Sim r = new Sim(sp); r.laufe(70, 1800, 5);
            check(r.fragen == 0 && !r.w.frage(), "ausgenommen " + sp);
        }

        // 7) Laufen: 20 km/h zählt noch nicht, 45 km/h (Auto) schon
        Sim l = new Sim("run");
        check(!l.laufe(14, 1200, 5) && !l.laufe(20, 600, 5), "Laufen 20 km/h ohne Frage");
        check(l.laufe(45, 200, 5), "Auto nach Lauf: Frage");

        // 8) Später: 30 Minuten Ruhe, danach wieder (wenn noch schnell)
        Sim p = new Sim("walk");
        p.laufe(4, 300, 5);
        check(p.laufe(50, 200, 5), "Frage vor Später");
        p.w.spaeter(p.t);
        check(!p.laufe(50, 1700, 5) && p.fragen == 1, "in den 30 Minuten still");
        check(p.laufe(50, 200, 5) && p.fragen == 2, "nach 30 Minuten wieder, wenn noch schnell");
        // Später, aber inzwischen langsam: nichts mehr
        Sim p2 = new Sim("walk");
        p2.laufe(4, 300, 5); p2.laufe(50, 200, 5); p2.w.spaeter(p2.t);
        p2.laufe(4, 2100, 5);
        check(p2.fragen == 1 && !p2.w.frage(), "Später und dann zu Fuß: keine Frage");

        // 9) Schalter aus
        Sim o = new Sim("hike");
        o.w.ein(false);
        o.laufe(4, 300, 5);
        check(!o.laufe(60, 600, 5) && !o.w.frage(), "Schalter aus: keine Frage");
        o.w.ein(true);
        check(o.laufe(60, 200, 5), "wieder ein: Frage, wenn noch schnell");

        // 10) Offene Frage erledigt sich, wenn man wieder zu Fuß geht (Parkplatz, Weiterwandern)
        Sim e = new Sim("hike");
        e.laufe(4, 300, 5); e.laufe(50, 200, 5);
        check(e.w.frage(), "offen");
        e.laufe(4, 90, 5);
        check(!e.w.frage(), "wieder langsam: Frage erledigt");

        // 11) Loch (Pause, kein Empfang) unterbricht die Zählung
        Sim h = new Sim("hike");
        h.laufe(4, 300, 5); h.laufe(60, 100, 5);
        h.t += 300_000L; h.lat += 4 / 111195.0 * 300;      // 5 min nichts
        check(!h.laufe(60, 60, 5), "nach einem Loch von vorn");
        check(h.laufe(60, 120, 5), "dann nach 2 min");

        // 12) Ungenaue Ortungen zählen nicht
        Sim u = new Sim("hike");
        u.laufe(4, 100, 5);
        for (int i = 0; i < 100; i++) { u.t += 5000; u.lat += 60 / 3.6 * 5 / 111195.0; u.w.fix(u.t, u.lat, 8.0, 120f); }
        check(!u.w.frage(), "ungenau (> 50 m) ignoriert");

        // 13) Zeit bis zur Frage bei 5-s-Takt höchstens ~2:20 Minuten (Fenster 20 s + 2 min) – kein Dauerabfragen nötig
        System.out.println("TempoWacheCheck ok");
    }
}
