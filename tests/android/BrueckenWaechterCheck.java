package de.tourentagebuch.app;

import java.util.HashMap;
import java.util.Map;

/** Prüft BrueckenWaechter (2.58.1): eigene/fremde Seiten, Zustandswechsel, Unterframes, erlaubte Schemata. Aufruf: java -cp <out> de.tourentagebuch.app.BrueckenWaechterCheck */
public class BrueckenWaechterCheck {
    static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
    }

    static Map<String, String> acc(String a) {
        Map<String, String> m = new HashMap<>();
        if (a != null) m.put("Accept", a);
        return m;
    }

    public static void main(String[] x) {
        BrueckenWaechter.Seite E = BrueckenWaechter.Seite.EIGEN, F = BrueckenWaechter.Seite.FREMD, N = BrueckenWaechter.Seite.NEUTRAL;
        check(BrueckenWaechter.beurteile("https://app.local/index.html") == E && BrueckenWaechter.beurteile("https://app.local/") == E, "eigene Seite");
        check(BrueckenWaechter.beurteile("http://app.local/index.html") == F && BrueckenWaechter.beurteile("https://app.local.evil.net/") == F && BrueckenWaechter.beurteile("https://app.local@evil.net/") == F
                && BrueckenWaechter.beurteile("https://evil.net/https://app.local/") == F && BrueckenWaechter.beurteile("https://app.local\\@evil.net/") == F && BrueckenWaechter.beurteile("https://u:p@app.local/") == F, "Angriffsadressen fremd");
        check(BrueckenWaechter.beurteile("file:///android_asset/www/index.html") == F && BrueckenWaechter.beurteile("javascript:alert(1)") == F && BrueckenWaechter.beurteile("content://x/y") == F && BrueckenWaechter.beurteile("blob:https://app.local/x") == F, "Schemata fremd");
        check(BrueckenWaechter.beurteile("about:blank") == N && BrueckenWaechter.beurteile(null) == N && BrueckenWaechter.beurteile("") == N, "neutral");
        check(BrueckenWaechter.HOST.equals("app.local"), "Host");

        BrueckenWaechter w = new BrueckenWaechter();
        check(!w.fremd(), "Anfang offen");
        check(w.gestartet("https://app.local/index.html") == BrueckenWaechter.Aktion.KEINE && !w.fremd() && !w.fertig("https://app.local/index.html"), "eigene Seite ändert nichts");
        check(w.gestartet("about:blank") == BrueckenWaechter.Aktion.KEINE && !w.fremd(), "about:blank ändert nichts");
        check(w.gestartet("https://evil.net/") == BrueckenWaechter.Aktion.ENTFERNEN && w.fremd(), "fremd: abnehmen und sperren");
        check(w.gestartet("https://evil.net/2") == BrueckenWaechter.Aktion.KEINE && w.fremd(), "nur einmal abnehmen");
        check(w.gestartet("about:blank") == BrueckenWaechter.Aktion.KEINE && w.fremd(), "neutral hebt die Sperre nicht auf");
        check(!w.fertig("https://evil.net/2"), "kein Neuladen auf fremder Seite");
        check(w.gestartet("https://app.local/index.html") == BrueckenWaechter.Aktion.ANBRINGEN && !w.fremd(), "zurück: anbringen");
        check(w.fertig("https://app.local/index.html") && !w.fertig("https://app.local/index.html"), "genau einmal neu laden");

        String H = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
        check(BrueckenWaechter.fremdesDokument(false, acc(H), "https://evil.net/x") && BrueckenWaechter.fremdesDokument(false, acc(H), "http://app.local/x"), "fremder iframe");
        check(!BrueckenWaechter.fremdesDokument(true, acc(H), "https://evil.net/x"), "oberste Seite regelt shouldOverrideUrlLoading");
        check(!BrueckenWaechter.fremdesDokument(false, acc(H), "https://app.local/x"), "eigener Unterframe");
        check(!BrueckenWaechter.fremdesDokument(false, acc("image/avif,image/webp,*/*;q=0.8"), "https://tile.openstreetmap.org/1/1/1.png") && !BrueckenWaechter.fremdesDokument(false, acc("*/*"), "https://tile.openstreetmap.org/1.png")
                && !BrueckenWaechter.fremdesDokument(false, acc(null), "https://evil.net/") && !BrueckenWaechter.fremdesDokument(false, null, "https://evil.net/"), "Kacheln, Abrufe, ohne Accept");
        check(!BrueckenWaechter.fremdesDokument(false, acc(H), "data:text/html,x") && !BrueckenWaechter.fremdesDokument(false, acc(H), "blob:https://app.local/x"), "nur http(s)");

        for (String u : new String[]{"https://example.com/a", "http://example.com", "mailto:a@b.de", "tel:+49123", "geo:48.1,11.6", "sms:+49123"})
            check(BrueckenWaechter.externOk(u), "erlaubt " + u);
        for (String u : new String[]{null, "", "file:///data/data/x/a", "content://x/y", "intent://x#Intent;scheme=a;end", "android-app://x", "javascript:alert(1)", "data:text/html,x", "market://details?id=x", "https://", "http://\\evil", "https://a b.de/", "https://x.de/\n", "x", "://x"})
            check(!BrueckenWaechter.externOk(u), "abgelehnt " + u);
        System.out.println("OK BrueckenWaechterCheck");
    }
}
