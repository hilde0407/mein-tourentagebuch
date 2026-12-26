package de.tourentagebuch.app;

import android.app.Activity;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.appcompat.view.ContextThemeWrapper;
import androidx.mediarouter.media.MediaRouteSelector;

import com.google.android.gms.cast.CastDevice;
import com.google.android.gms.cast.CastMediaControlIntent;
import com.google.android.gms.cast.MediaInfo;
import com.google.android.gms.cast.MediaLoadRequestData;
import com.google.android.gms.cast.MediaMetadata;
import com.google.android.gms.cast.MediaStatus;
import com.google.android.gms.cast.framework.CastContext;
import com.google.android.gms.cast.framework.CastSession;
import com.google.android.gms.cast.framework.SessionManager;
import com.google.android.gms.cast.framework.SessionManagerListener;
import com.google.android.gms.cast.framework.media.RemoteMediaClient;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;

import org.json.JSONArray;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;

/**
 * 2.36.0 „Diashow auf den Fernseher streamen“: Brücke zwischen der Diashow-Seite und Google Cast (window.MTCast in der WebView; derselbe Name wie in Meine Touren).
 * Die Seite bestimmt den Takt (Weiter, Zurück, Pause, Tempo). Anders als in Meine Touren gibt es keinen Server mit Fotos: Die Fotos liegen auf dem Handy.
 * Darum startet diese Klasse während der Cast-Sitzung einen kleinen Server (CastServer) auf der WLAN-Adresse des Handys; der Chromecast lädt die Fotos von dort
 * über Zufalls-Token-Adressen (/cast/<Token>.jpg), und zwar nur die Fotos, die die Seite mit freigeben(…) benannt hat. Zustand und Fehler gehen als Ereignis
 * „mtcast“ (detail: {zustand, geraet, fehler, detail}) an die Seite.
 *
 * Methoden für die Seite (alle ohne Ausnahme, geben nie null zurück):
 *   verfuegbar()           2.70.0: immer true (DLNA geht auch ohne Google Play Services; Cast nur mit)
 *   status()               aktueller Zustand als JSON (siehe CastRegeln.status)
 *   start()                öffnet die Geräteauswahl (verbunden: meldet nur den Zustand)
 *   freigeben(idsJson)     2.36.1: ERSETZT die Freigabe durch die Kennungen (JSON-Liste, höchstens 64: gleitendes Fenster um das gezeigte Foto); nicht mehr genannte werden verworfen: "ok" | "nicht-verbunden" | "ungueltig:<Code>"
 *   senden(fotoId, titel)  zeigt das freigegebene Foto auf dem Fernseher: "ok" | "nicht-verbunden" | "nicht-verfuegbar" | "ungueltig" | "nicht-freigegeben" | "adresse:kein-wlan" | "adresse:server"
 *   stop()                 beendet die Sitzung und den Server (der Fernseher schließt den Empfänger)
 * Hinweis: Alles hier läuft nur auf einem Gerät mit Google Play Services und einem Chromecast im selben WLAN; es ist ohne Gerät nicht prüfbar.
 */
public class CastBridge {
    /** 2.58.1: gesetzt von MainActivity – true, solange eine fremde oberste Seite läuft (dann tut keine Brückenmethode etwas). */
    volatile java.util.function.BooleanSupplier sperre;
    private boolean gesperrt() { java.util.function.BooleanSupplier s = sperre; return s != null && s.getAsBoolean(); }

    private final Activity act;
    private final WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final CastRegeln.Tabelle tabelle = new CastRegeln.Tabelle();
    private final CastServer server;
    private CastContext cast;
    private SessionManager sm;
    private volatile boolean ok;
    private volatile boolean connected;
    private volatile String zustand = "aus";
    private volatile String geraet = "";
    /** 2.70.0: DLNA-Gerät, wenn der Fernseher per DLNA/UPnP verbunden ist (statt Google Cast). */
    private volatile DlnaRegeln.Geraet dlna;
    private final java.util.concurrent.ExecutorService dlnaPool = java.util.concurrent.Executors.newSingleThreadExecutor();
    private final java.util.concurrent.atomic.AtomicReference<String[]> dlnaOffen = new java.util.concurrent.atomic.AtomicReference<>();

    CastBridge(Activity act, WebView web) {
        this.act = act;
        this.web = web;
        this.server = new CastServer(act, tabelle);
    }

    /** Auf dem Hauptfaden aufrufen (onCreate). Fehlt Google Play oder scheitert Cast, bleibt verfuegbar() false und die Seite zeigt keinen Knopf. */
    @SuppressWarnings("deprecation")
    void init() {
        try {
            if (GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(act) != ConnectionResult.SUCCESS) {
                AppLog.log("Cast: Google Play Services fehlen");
                return;
            }
            cast = CastContext.getSharedInstance(act);
            sm = cast.getSessionManager();
            sm.addSessionManagerListener(listener, CastSession.class);
            CastSession s = sm.getCurrentCastSession();
            if (s != null && s.isConnected()) verbunden(s);
            ok = true;
        } catch (Throwable t) {
            ok = false;
            AppLog.log("Cast nicht verfügbar: " + t.getClass().getSimpleName());
        }
    }

    /** Beim Schließen der App: Sitzung und Server beenden (der Fernseher kehrt zum Startbild zurück). */
    /** 2.69.4: läuft gerade eine Verbindung zum Fernseher? Dann darf die Webansicht im Hintergrund nicht angehalten werden. */
    boolean aktiv() { return connected; }

    void ende() {
        dlnaBeenden();
        try {
            if (sm != null) {
                sm.removeSessionManagerListener(listener, CastSession.class);
                sm.endCurrentSession(true);
            }
        } catch (Throwable t) { /* beim Beenden egal */ }
        sitzungEnde();
    }

    /** Sitzung zu Ende: Token ungültig (danach 404) und Server aus. */
    private void sitzungEnde() {
        tabelle.beenden();
        server.stop();
    }

    private final SessionManagerListener<CastSession> listener = new SessionManagerListener<CastSession>() {
        @Override public void onSessionStarting(CastSession s) { melde("verbinde", "", ""); }
        @Override public void onSessionStarted(CastSession s, String id) { verbunden(s); }
        @Override public void onSessionStartFailed(CastSession s, int error) { connected = false; sitzungEnde(); melde("fehler", "", "verbinden"); }
        @Override public void onSessionEnding(CastSession s) { }
        @Override public void onSessionEnded(CastSession s, int error) { ohneVerbindung(s); melde("aus", "", ""); }
        @Override public void onSessionResuming(CastSession s, String id) { melde("verbinde", "", ""); }
        @Override public void onSessionResumed(CastSession s, boolean wasSuspended) { verbunden(s); }
        @Override public void onSessionResumeFailed(CastSession s, int error) { connected = false; sitzungEnde(); melde("aus", "", ""); }
        @Override public void onSessionSuspended(CastSession s, int reason) { }
    };

    /** Der Empfänger meldet Ladefehler (Bild nicht erreichbar) über den Medienstatus: Leerlauf mit Grund „Fehler“. 3.82.2: mit Code/Detail (Seite und App-Diagnose). */
    private volatile String letzterFehler = "";
    private final RemoteMediaClient.Callback medien = new RemoteMediaClient.Callback() {
        @Override
        public void onStatusUpdated() {
            try {
                CastSession s = sm == null ? null : sm.getCurrentCastSession();
                RemoteMediaClient rc = s == null ? null : s.getRemoteMediaClient();
                MediaStatus ms = rc == null ? null : rc.getMediaStatus();
                if (ms != null && ms.getPlayerState() == MediaStatus.PLAYER_STATE_IDLE && ms.getIdleReason() == MediaStatus.IDLE_REASON_ERROR) {
                    String d = detail(0, null, ms.getCustomData(), ms.getIdleReason());
                    if (!d.equals(letzterFehler)) { letzterFehler = d; AppLog.log("Cast: Empfänger meldet Fehler (" + d + ")"); }
                    melde("verbunden", geraet, "laden", d);
                }
            } catch (Throwable t) { /* nur Hinweis */ }
        }
    };

    /** 3.82.2: Fehlerursache als kurzer harmloser Text: Status-Code, Meldung, detailedErrorCode/reason aus den Zusatzdaten des Empfängers (soweit vorhanden), Leerlauf-Grund. */
    private static String detail(int code, String text, org.json.JSONObject extra, int idle) {
        int ec = 0;
        String er = "";
        try {
            if (extra != null) {
                ec = extra.optInt("detailedErrorCode", 0);
                er = extra.optString("reason", extra.optString("type", ""));
            }
        } catch (Throwable t) { /* Zusatzdaten sind nur Hinweis */ }
        return CastRegeln.ladeDetail(code, text, ec, er, idle);
    }

    /** 2.36.2 Zweite Sicherung: Ein Gerät ohne Bildschirm (reiner Lautsprecher) bekommt keine Fotos; Sitzung sofort beenden und melden. */
    private boolean ohneBildschirm(CastSession s) {
        try {
            CastDevice d = s.getCastDevice();
            return d != null && !d.hasCapability(CastDevice.CAPABILITY_VIDEO_OUT);
        } catch (Throwable t) { return false; }
    }

    private void verbunden(CastSession s) {
        if (ohneBildschirm(s)) {
            connected = false;
            geraet = "";
            sitzungEnde();
            AppLog.log("Cast: Gerät ohne Bildschirm, Sitzung beendet");
            try { sm.endCurrentSession(true); } catch (Throwable t) { AppLog.log("Cast: Beenden " + CastRegeln.fehlerText(t)); }
            melde("fehler", "", "kein-bildschirm");
            return;
        }
        dlna = null;
        connected = true;
        String n = "";
        try { if (s.getCastDevice() != null && s.getCastDevice().getFriendlyName() != null) n = s.getCastDevice().getFriendlyName(); } catch (Throwable t) { /* Name ist nur Anzeige */ }
        geraet = n;
        try {
            RemoteMediaClient rc = s.getRemoteMediaClient();
            if (rc != null) { rc.unregisterCallback(medien); rc.registerCallback(medien); }
        } catch (Throwable t) { /* ohne Fehlermeldung vom Empfänger weiter möglich */ }
        if (!tabelle.aktiv()) tabelle.neu();      // neue Sitzung: neue Token, alte sind ungültig (eine laufende Sitzung behält ihre)
        AppLog.log("Cast: verbunden mit " + n);
        melde("verbunden", n, "");
    }

    private void ohneVerbindung(CastSession s) {
        connected = false;
        geraet = "";
        sitzungEnde();
        try {
            RemoteMediaClient rc = s == null ? null : s.getRemoteMediaClient();
            if (rc != null) rc.unregisterCallback(medien);
        } catch (Throwable t) { /* egal */ }
    }

    /** Zustand merken und der Seite als Ereignis melden (immer auf dem Hauptfaden). */
    private void melde(String z, String g, String fehler) { melde(z, g, fehler, ""); }

    private void melde(String z, String g, String fehler, String detail) {
        if (!"fehler".equals(z) && fehler.isEmpty()) zustand = z;
        final String json = CastRegeln.status(z, g, fehler, detail);
        act.runOnUiThread(() -> web.evaluateJavascript("window.dispatchEvent(new CustomEvent('mtcast',{detail:" + json + "}))", null));
    }

    @JavascriptInterface public boolean verfuegbar() { if (gesperrt()) return false; return true; }      // 2.70.0: DLNA geht auch ohne Google Play Services

    @JavascriptInterface public String status() { if (gesperrt()) return ""; return CastRegeln.status(zustand, geraet, ""); }

    @JavascriptInterface
    public void start() {
        if (gesperrt()) return;
        act.runOnUiThread(() -> {
            try {
                if (dlna != null && connected) { melde("verbunden", geraet, ""); return; }
                if (ok) {
                    CastSession s = sm.getCurrentCastSession();
                    if (s != null && s.isConnected()) { verbunden(s); return; }
                }
                fernseherWaehlen();
            } catch (Throwable t) {
                AppLog.log("Cast: Geräteauswahl " + CastRegeln.fehlerText(t));
                melde("fehler", "", "nicht-verfuegbar", CastRegeln.klassenname(t));
            }
        });
    }

    /** Google-Cast-Geräteauswahl (wie bisher; bei Fehlern mit dem reinen AppCompat-Theme noch einmal). */
    private void castAuswahl() {
        try {
            try {
                auswahl(R.style.MTCastTheme);
            } catch (Throwable t1) {
                // Eigenes Theme unbrauchbar (z. B. Ressourcenfehler): mit dem reinen AppCompat-Theme noch einmal versuchen
                AppLog.log("Cast: Geräteauswahl (MTCastTheme) " + CastRegeln.fehlerText(t1));
                auswahl(androidx.appcompat.R.style.Theme_AppCompat_Light_NoActionBar);
            }
        } catch (Throwable t) {
            AppLog.log("Cast: Geräteauswahl " + CastRegeln.fehlerText(t));
            melde("fehler", "", "nicht-verfuegbar", CastRegeln.klassenname(t));
        }
    }

    /** Bildschirm spiegeln (Miracast/Smart View bzw. Googles Übertragen): öffnet die Android-Seite dafür; der Fernseher zeigt dann alles, was auf dem Gerät zu sehen ist. */
    private void spiegeln() {
        String hinweis = "Fernseher wählen und zur App zurückkehren.";
        try {
            act.startActivity(new android.content.Intent("android.settings.CAST_SETTINGS"));
        } catch (Throwable t) {
            AppLog.log("Spiegeln: " + CastRegeln.klassenname(t));
            hinweis = "Bitte oben in den Schnelleinstellungen „Smart View“ oder „Bildschirm übertragen“ antippen.";
        }
        android.widget.Toast.makeText(act, hinweis, android.widget.Toast.LENGTH_LONG).show();
    }

    /**
     * 2.70.0 Auswahl des Fernsehers: eine Liste mit „Google Cast (Chromecast) …“ (nur mit Google Play Services) und den im WLAN gefundenen DLNA-Geräten.
     * Die Suche läuft, solange die Liste offen ist (höchstens 8 s); gefundene Geräte erscheinen sofort.
     */
    private void fernseherWaehlen() {
        final java.util.List<DlnaRegeln.Geraet> liste = new ArrayList<>();
        final android.widget.ArrayAdapter<String> ad = new android.widget.ArrayAdapter<>(act, android.R.layout.simple_list_item_1, new ArrayList<String>());
        final int castZeilen = ok ? 1 : 0;
        if (ok) ad.add("Google Cast (Chromecast) …");
        final java.util.concurrent.atomic.AtomicBoolean abbruch = new java.util.concurrent.atomic.AtomicBoolean(false);
        final boolean[] gewaehlt = {false};
        final android.app.AlertDialog d = new android.app.AlertDialog.Builder(act)
                .setTitle("Fernseher suchen …")
                .setAdapter(ad, (dlg, which) -> {
                    gewaehlt[0] = true;
                    abbruch.set(true);
                    if (which < castZeilen) { castAuswahl(); return; }
                    int i = which - castZeilen;
                    if (i >= 0 && i < liste.size()) dlnaVerbinden(liste.get(i));
                })
                .setNeutralButton("Bildschirm spiegeln …", (dlg, which) -> {
                    gewaehlt[0] = true;
                    abbruch.set(true);
                    melde("aus", "", "");
                    spiegeln();
                })
                .setNegativeButton("Abbrechen", null)
                .create();
        d.setOnDismissListener(x -> {
            abbruch.set(true);
            if (!gewaehlt[0]) melde("aus", "", "");
        });
        d.show();
        final String ip = heimnetzAdresse();
        if (ip == null) { d.setTitle(ok ? "Kein WLAN – nur Google Cast" : "Kein WLAN"); return; }
        Thread t = new Thread(() -> {
            android.net.wifi.WifiManager.MulticastLock lock = null;
            try {
                try {
                    android.net.wifi.WifiManager wm = (android.net.wifi.WifiManager) act.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                    if (wm != null) { lock = wm.createMulticastLock("tagebuch-dlna"); lock.setReferenceCounted(false); lock.acquire(); }
                } catch (Throwable e) { AppLog.log("DLNA: Multicast-Sperre " + CastRegeln.klassenname(e)); }
                Dlna.suchen(ip, 8000, g -> act.runOnUiThread(() -> {
                    for (DlnaRegeln.Geraet b : liste) if (b.steuerUrl.equals(g.steuerUrl)) return;
                    liste.add(g);
                    ad.add(g.name + "  (DLNA)");
                }), abbruch);
            } catch (Throwable e) {
                AppLog.log("DLNA: Suche " + CastRegeln.fehlerText(e));
            } finally {
                try { if (lock != null && lock.isHeld()) lock.release(); } catch (Throwable e) { /* egal */ }
                act.runOnUiThread(() -> { if (d.isShowing()) d.setTitle(liste.isEmpty() ? (ok ? "Kein DLNA-Gerät gefunden" : "Kein Gerät gefunden") : "Fernseher wählen"); });
            }
        }, "dlna-suche");
        t.setDaemon(true);
        t.start();
    }

    private void dlnaVerbinden(DlnaRegeln.Geraet g) {
        dlna = g;      // start() kehrt bei laufender Cast-Sitzung vorher zurück: hier gibt es keine, die beendet werden müsste (ein Beenden würde asynchron den Zustand zurücksetzen)
        connected = true;
        geraet = g.name;
        if (!tabelle.aktiv()) tabelle.neu();
        AppLog.log("DLNA: verbunden mit " + g.name);
        melde("verbunden", g.name, "");
    }

    /** DLNA-Verbindung lösen: Wiedergabe am Fernseher beenden (so gut es geht) und nichts mehr senden. */
    private void dlnaBeenden() {
        final DlnaRegeln.Geraet g = dlna;
        dlna = null;
        dlnaOffen.set(null);
        if (g == null) return;
        dlnaPool.execute(() -> {
            try { Dlna.aufrufen(g, "Stop", DlnaRegeln.stopArgs()); } catch (Throwable t) { /* der Fernseher zeigt das Foto dann weiter; kein Fehler */ }
        });
    }

    /** Zeigt das nächste Foto am Fernseher. Staut sich etwas, zählt nur das neueste. */
    private void dlnaLaden(String url, String titel) {
        dlnaOffen.set(new String[]{url, titel});
        dlnaPool.execute(() -> {
            final String[] a = dlnaOffen.getAndSet(null);
            final DlnaRegeln.Geraet g = dlna;
            if (a == null || g == null) return;
            try {
                try {
                    Dlna.aufrufen(g, "SetAVTransportURI", DlnaRegeln.setUriArgs(a[0], a[1]));
                } catch (java.io.IOException e1) {
                    // Manche Fernseher wollen vor einer neuen Adresse ein Stopp (Fehler 701/716): einmal so noch einmal
                    try { Dlna.aufrufen(g, "Stop", DlnaRegeln.stopArgs()); } catch (java.io.IOException e2) { /* egal */ }
                    Dlna.aufrufen(g, "SetAVTransportURI", DlnaRegeln.setUriArgs(a[0], a[1]));
                }
                try {
                    Dlna.aufrufen(g, "Play", DlnaRegeln.playArgs());
                } catch (java.io.IOException ep) {
                    // Das Foto ist gesetzt; viele Fernseher spielen von selbst und melden bei Play einen Fehler (z. B. 701/714): kein Grund zur Meldung
                    AppLog.log("DLNA: Play nicht angenommen (" + CastRegeln.fehlerText(ep) + "), Foto ist gesetzt");
                }
            } catch (Throwable t) {
                AppLog.log("DLNA: Laden nicht möglich (" + CastRegeln.fehlerText(t) + ") " + CastRegeln.urlFuerLog(a[0]));
                melde("verbunden", geraet, "laden", "dlna");
            }
        });
    }

    /**
     * Geräteauswahl öffnen. Der Dialog ist ein AppCompatDialog und verlangt ein Theme.AppCompat im Kontext; die Activity selbst hat ein Material-Theme
     * (android:Theme.Material…) und würde „You need to use a Theme.AppCompat theme“ werfen. Darum wird sie mit einem AppCompat-Theme umhüllt (nur für den Dialog).
     */
    private void auswahl(int themeRes) {
        final Context ctx = new ContextThemeWrapper(act, themeRes);
        CastGeraeteDialog d = new CastGeraeteDialog(ctx);      // 2.36.2: ohne reine Lautsprecher
        MediaRouteSelector sel = cast.getMergedSelector();
        if (sel == null) sel = new MediaRouteSelector.Builder().addControlCategory(CastMediaControlIntent.categoryForCast(CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID)).build();
        d.setRouteSelector(sel);
        // Auswahl abgebrochen (kein Gerät gewählt): nach kurzer Zeit zurück auf „aus“, sonst bliebe der Knopf auf „suche“
        d.setOnDismissListener(x -> ui.postDelayed(() -> {
            com.google.android.gms.cast.framework.Session cur = sm.getCurrentSession();
            if (cur == null || !(cur.isConnected() || cur.isConnecting() || cur.isResuming())) melde("aus", "", "");
        }, 1500));
        d.show();
    }

    /** Heimnetz-Adresse (IPv4) des Handys: WLAN vor Kabel, nur private Adressen, keine Mobilfunk-/VPN-/Hotspot-Schnittstellen. null = kein Heimnetz. */
    private static String heimnetzAdresse() {
        try {
            List<String[]> k = new ArrayList<>();
            for (Enumeration<NetworkInterface> e = NetworkInterface.getNetworkInterfaces(); e.hasMoreElements(); ) {
                NetworkInterface n = e.nextElement();
                if (!n.isUp() || n.isLoopback()) continue;
                String name = n.getName() == null ? "" : n.getName();
                for (Enumeration<InetAddress> ad = n.getInetAddresses(); ad.hasMoreElements(); ) {
                    InetAddress a = ad.nextElement();
                    if (a instanceof Inet4Address) k.add(new String[]{name, a.getHostAddress()});
                }
            }
            return CastRegeln.besteAdresse(k);
        } catch (Throwable t) {
            return null;
        }
    }

    @JavascriptInterface
    public String freigeben(String idsJson) {
        if (gesperrt()) return "";
        try {
            if (!ok && dlna == null) return "nicht-verfuegbar";
            if (!connected || !tabelle.aktiv()) return "nicht-verbunden";
            JSONArray a = new JSONArray(idsJson == null ? "[]" : idsJson);
            if (a.length() > CastRegeln.Tabelle.MAX) return "ungueltig:zuviele";
            java.util.List<String> ids = new java.util.ArrayList<>();
            for (int i = 0; i < a.length(); i++) ids.add(a.optString(i, ""));
            java.util.List<String> weg = new java.util.ArrayList<>();
            int n = tabelle.ersetzen(ids, weg);
            if (n == -1) return "nicht-verbunden";
            if (n < 0) return "ungueltig:zuviele";
            server.vergessen(weg);
            AppLog.log("Cast: Fenster " + n + " Fotos freigegeben, " + weg.size() + " verworfen");
            return "ok";
        } catch (Throwable t) {
            return "ungueltig:" + CastRegeln.fehlerText(t);
        }
    }

    @JavascriptInterface
    public String senden(String fotoId, String titel) {
        if (gesperrt()) return "";
        try {
            if (!ok && dlna == null) return "nicht-verfuegbar";
            if (!CastRegeln.streamFoto(fotoId)) return "ungueltig";
            if (!connected) return "nicht-verbunden";
            String token = tabelle.tokenVon(fotoId);
            if (token == null) return "nicht-freigegeben";
            String ip = heimnetzAdresse();
            if (ip == null) { AppLog.log("Cast: kein Heimnetz-WLAN (keine private IPv4-Adresse)"); return "adresse:kein-wlan"; }
            int port;
            try {
                port = server.start(ip);
            } catch (Throwable t) {
                AppLog.log("Cast: Server starten " + CastRegeln.fehlerText(t));
                return "adresse:server";
            }
            final String url = "http://" + ip + ":" + port + "/cast/" + token + ".jpg";
            final String text = titel == null ? "" : titel;
            if (dlna != null) dlnaLaden(url, text);
            else act.runOnUiThread(() -> laden(url, text));
            return "ok";
        } catch (Throwable t) {
            return "nicht-verfuegbar";
        }
    }

    private void laden(String url, String titel) {
        try {
            CastSession s = sm.getCurrentCastSession();
            RemoteMediaClient rc = s == null ? null : s.getRemoteMediaClient();
            if (rc == null || !s.isConnected()) return;
            MediaMetadata md = new MediaMetadata(MediaMetadata.MEDIA_TYPE_PHOTO);
            String t = CastRegeln.klein(titel, 120);
            if (!t.isEmpty()) md.putString(MediaMetadata.KEY_TITLE, t);
            MediaInfo mi = new MediaInfo.Builder(url).setStreamType(MediaInfo.STREAM_TYPE_NONE).setContentType("image/jpeg").setMetadata(md).build();
            MediaLoadRequestData rq = new MediaLoadRequestData.Builder().setMediaInfo(mi).setAutoplay(true).build();
            AppLog.log("Cast: Laden " + CastRegeln.urlFuerLog(url));          // ohne Token: es gehört nicht ins Protokoll
            rc.load(rq).setResultCallback(r -> {
                int c = r.getStatus().getStatusCode();
                // 2002 = abgebrochen, 2103 = durch das nächste Foto ersetzt (schnelles Weiterschalten): kein Fehler
                if (!r.getStatus().isSuccess() && c != 2002 && c != 2103) {
                    String txt = null;
                    try { txt = com.google.android.gms.cast.CastStatusCodes.getStatusCodeString(c); } catch (Throwable x) { /* nur Name */ }
                    String d;
                    try {
                        int idle = 0;
                        MediaStatus ms = rc.getMediaStatus();
                        if (ms != null) idle = ms.getIdleReason();
                        d = detail(c, txt, r.getCustomData(), idle);
                    } catch (Throwable x) { d = CastRegeln.ladeDetail(c, txt, 0, "", 0); }
                    letzterFehler = d;
                    AppLog.log("Cast: Laden nicht möglich (" + d + ") " + CastRegeln.urlFuerLog(url));
                    melde("verbunden", geraet, "laden", d);
                }
            });
        } catch (Throwable t) {
            AppLog.log("Cast: Laden " + CastRegeln.fehlerText(t));
            melde("verbunden", geraet, "laden", CastRegeln.klassenname(t));
        }
    }

    @JavascriptInterface
    public void stop() {
        if (gesperrt()) return;
        act.runOnUiThread(() -> {
            dlnaBeenden();
            try {
                if (sm != null) sm.endCurrentSession(true);
            } catch (Throwable t) { /* schon beendet */ }
            connected = false;
            sitzungEnde();
            geraet = "";
            melde("aus", "", "");
        });
    }
}
