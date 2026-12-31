package de.tourentagebuch.app;

import android.Manifest;
import android.annotation.TargetApi;
import android.app.Activity;
import android.content.ContentUris;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import android.view.ViewGroup;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * Mein Tourentagebuch: eine WebView zeigt die Oberfläche aus den Assets unter https://app.local/.
 * Alle Daten liegen auf dem Handy. Die Brücke "MTApp" erledigt, was eine Webseite nicht kann
 * (Netzwerk ohne CORS, Dateien, Fotos, SMB, GPS-Aufzeichnung, Sprachansagen).
 */
public class MainActivity extends Activity {
    static final String HOST = "app.local";
    private static final int REQ_PERM = 11, REQ_PICK = 12, REQ_PHOTO = 13, REQ_TREE = 14, REQ_PERM2 = 15, REQ_ZEPP = 16, REQ_VIDEO = 17, REQ_PLAY = 18, REQ_BTREE = 19, REQ_MZIP = 20;
    private WebView web;
    private Raender raender;
    private Bridge bridge;
    private final BrueckenWaechter waechter = new BrueckenWaechter();      // 2.58.1: Brücken nur für https://app.local (Härtung)
    private CastBridge cast;      // 2.36.0: Diashow auf den Fernseher streamen (window.MTCast)
    private SharedPreferences prefs;
    private GeolocationPermissions.Callback geoCb;
    private String geoOrigin;
    private final ExecutorService pool = Executors.newFixedThreadPool(3);
    private final Map<Integer, String> pending = new HashMap<>();
    private final OkHttpClient http = new OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS).readTimeout(90, TimeUnit.SECONDS).writeTimeout(90, TimeUnit.SECONDS)
            .followRedirects(true).build();

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("app", MODE_PRIVATE);
        themaSetzen();      // 2.75.0: vor der Webansicht, damit auch Auswahlfenster und Dialoge dazu passen
        AppLog.init(this);
        web = new WebView(this);
        raender = new Raender(this, web);      // 2.61.0: Rand-zu-Rand ab Android 15 (targetSdk 35/36): Leisten als Rand um die Seite, Optik wie vorher
        setContentView(raender.wurzel(), new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        ZurueckHilfe.an(this);                 // 2.61.0: Zurück-Rückruf (ab targetSdk 36 wird onBackPressed nicht mehr aufgerufen)
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);      // 2.57.2: die Seite lädt nie content:-Adressen (Fotos kommen über https://app.local/photo/)
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccessFromFileURLs(false);       // 2.58.1: Härtung (Standard bei targetSdk 34, hier ausdrücklich)
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setUserAgentString(s.getUserAgentString() + " Tourentagebuch/1.0");
        textZoomStand = s.getTextZoom();
        bridge = new Bridge();
        web.addJavascriptInterface(bridge, "MTApp");
        cast = new CastBridge(this, web);      // 2.36.0: „Diashow auf den Fernseher streamen“ (Chromecast) – window.MTCast; ohne Google Play bleibt verfuegbar() false (kein Knopf)
        cast.init();
        web.addJavascriptInterface(cast, "MTCast");
        cast.sperre = waechter::fremd;                          // 2.58.1: Brücke nur für eigene Seiten
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (u == null) return null;
                if (BrueckenWaechter.fremdesDokument(r.isForMainFrame(), r.getRequestHeaders(), u.toString())) {      // 2.58.1: kein fremder Unterframe
                    AppLog.log("Fremder Unterframe nicht geladen");
                    return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", new HashMap<String, String>(), new java.io.ByteArrayInputStream(new byte[0]));
                }
                if (!HOST.equals(u.getHost())) {      // 2.11.0: Kachel eines bekannten Kartenservers – gespeicherte Offline-Kachel, sonst normal ins Netz
                    return "GET".equalsIgnoreCase(r.getMethod()) ? TileDownload.intercept(MainActivity.this, u.getHost(), u.getPath()) : null;
                }
                return Serve.handle(MainActivity.this, u.getPath() == null ? "/" : u.getPath(), r.getRequestHeaders() == null ? null : r.getRequestHeaders().get("Range"));
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (u != null && PfadRegeln.eigeneSeite(u.getScheme(), u.getHost(), HOST)) return false;      // 2.57.2: nur https://app.local bleibt im WebView
                if (u == null || !r.isForMainFrame()) return true;                         // 2.58.1: ein Unterframe startet keine andere App
                if (!BrueckenWaechter.externOk(u.toString())) { AppLog.log("Link abgelehnt (Schema)"); return true; }
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* keine App */ }
                return true;
            }

            /* 2.58.1: Wächter – bei einer fremden obersten Seite die Brücken abnehmen, bei Rückkehr wieder anbringen (und einmal neu laden) */
            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) {
                BrueckenWaechter.Aktion a = waechter.gestartet(url);
                if (a == BrueckenWaechter.Aktion.ENTFERNEN) {
                    v.removeJavascriptInterface("MTApp");
                    v.removeJavascriptInterface("MTCast");
                    AppLog.log("Fremde Seite: Brücken abgenommen");
                } else if (a == BrueckenWaechter.Aktion.ANBRINGEN) {
                    v.addJavascriptInterface(bridge, "MTApp");
                    v.addJavascriptInterface(cast, "MTCast");
                    AppLog.log("Eigene Seite: Brücken wieder angebracht");
                }
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (waechter.fertig(url)) v.reload();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                // 2.57.2: Standort nur für die eigene Oberfläche (https://app.local), nie für eine andere Herkunft
                Uri ou = Uri.parse(origin == null ? "" : origin);
                if (!PfadRegeln.eigeneSeite(ou.getScheme(), ou.getHost(), HOST)) { cb.invoke(origin, false, false); return; }
                if (hasStandort()) { cb.invoke(origin, true, false); return; }
                geoCb = cb;
                geoOrigin = origin;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_PERM);
            }
        });
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_PERM2);
        VideoService.listener = videoListener;      // 2.7.1: die Video-Umwandlung meldet sich bei der Oberfläche
        if (b != null) web.restoreState(b);
        else web.loadUrl("https://" + HOST + "/index.html");
        handleIntent(getIntent());
    }

    /* Virtueller Server: siehe Serve.java */
    private boolean hasLoc() { return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }
    /** 2.76.1: für „Mein Standort“ auf der Karte genügt auch der ungefähre Standort (Android 12+: „Ungefähr“). */
    private boolean hasStandort() { return hasLoc() || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    @Override protected void onNewIntent(Intent in) { super.onNewIntent(in); setIntent(in); handleIntent(in); }
    /** 2.75.0 Darstellung: ist das Handy auf „dunkel“ gestellt? */
    private boolean systemIstDunkel() {
        return (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
    }

    private void themaSetzen() {
        String w = prefs.getString("thema", "system");
        boolean dunkel = "dunkel".equals(w) || (!"hell".equals(w) && systemIstDunkel());
        setTheme(dunkel ? R.style.AppThemeDunkel : R.style.AppThemeHell);
    }

    @Override public void onConfigurationChanged(android.content.res.Configuration c) {
        super.onConfigurationChanged(c);
        themaSetzen();
        js("window.dispatchEvent(new Event('mtsystem'))");
    }

    @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }
    private final VideoService.Listener videoListener = () -> js("window.dispatchEvent(new Event('mtvideo'))");
    @Override protected void onDestroy() {
        if (cast != null) cast.ende();      // 2.36.0: App schließt – Cast-Sitzung und Foto-Server beenden, der Fernseher kehrt zum Startbild zurück
        if (VideoService.listener == videoListener) VideoService.listener = null;
        if (isFinishing()) {      // 2.68.1: App wird beendet – der Fotoempfang hat dann keine Oberfläche mehr: Server, Wake-Lock und WLAN-Sperre freigeben
            try { UploadServer.stop(); UploadService.stop(this); } catch (Exception e) { /* egal */ }
        }
        super.onDestroy();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webAngehalten) { webAngehalten = false; try { web.resumeTimers(); } catch (Exception e) { /* egal */ } }
        web.onResume();
        js("window.dispatchEvent(new Event('mtresume'))");
    }

    private boolean webAngehalten = false;

    /** 2.69.4 Akku: Ist die App nicht mehr sichtbar, wird die Webansicht angehalten (Skripte, Zeitgeber, Animationen). Ausnahme: Es läuft Arbeit im Hintergrund
     *  (Aufzeichnung, Fotoempfang, Import, Video, Mac-Abgleich = Vordergrunddienste dieser App) oder eine Verbindung zum Fernseher. */
    @Override protected void onStop() {
        super.onStop();
        try {
            if (!isChangingConfigurations() && ZeppLoginActivity.offen == 0 && !hintergrundArbeit()) { web.onPause(); web.pauseTimers(); webAngehalten = true; }
        } catch (Exception e) { AppLog.log("Webansicht anhalten: " + e); }
    }

    @SuppressWarnings("deprecation")
    private boolean hintergrundArbeit() {
        try {
            if (cast != null && cast.aktiv()) return true;
            android.app.ActivityManager am = (android.app.ActivityManager) getSystemService(android.content.Context.ACTIVITY_SERVICE);
            if (am == null) return true;                                   // im Zweifel nicht anhalten
            for (android.app.ActivityManager.RunningServiceInfo si : am.getRunningServices(100)) {
                if (si.foreground && getPackageName().equals(si.service.getPackageName())) return true;
            }
            return false;
        } catch (Exception e) { return true; }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("(window.mtBack&&window.mtBack())===true", v -> {
            if (!"true".equals(v)) { if (web.canGoBack()) web.goBack(); else MainActivity.super.onBackPressed(); }
        });
    }

    private void js(String code) { runOnUiThread(() -> web.evaluateJavascript(code, null)); }

    /* ---------- Teilen / Öffnen mit ---------- */
    private void handleIntent(Intent in) {
        if (in == null) return;
        String act = in.getAction();
        /* 2.24.3: Wird die App aus der Liste der letzten Apps wieder geöffnet, liefert Android denselben „Öffnen mit“-Auftrag (z. B. WhatsApp-Anhang) noch einmal; der gehört nicht noch einmal importiert. */
        if ((in.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        final ArrayList<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(act)) {
            Uri u = in.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
            String t = in.getStringExtra(Intent.EXTRA_TEXT);
            if (u == null && t != null) {
                try { queue("sharedtext", new JSONObject().put("text", t)); } catch (Exception e) { /* ignorieren */ }
                js("window.dispatchEvent(new Event('mtshared'))");
                return;
            }
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(act)) {
            ArrayList<Uri> l = in.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (l != null) uris.addAll(l);
        } else if (Intent.ACTION_VIEW.equals(act) && in.getData() != null) {
            uris.add(in.getData());
        }
        // 2.52.1: nur content:-Adressen annehmen – nie file: (damit lässt sich keine Datei aus dem eigenen Datenordner „teilen“ und importieren)
        for (java.util.Iterator<Uri> ui = uris.iterator(); ui.hasNext(); ) { Uri x = ui.next(); if (!uriErlaubt(x)) { AppLog.log("Teilen: Adresse abgelehnt (" + (x == null ? "null" : x.getScheme()) + ")"); ui.remove(); } }
        if (uris.isEmpty()) return;
        in.setAction(null);
        pool.execute(() -> {
            try {
                JSONArray arr = copyToCache(uris);
                for (int i = 0; i < arr.length(); i++) queue("shared", arr.getJSONObject(i));
                js("window.dispatchEvent(new Event('mtshared'))");
            } catch (Exception e) { AppLog.log("Teilen: " + e); }
        });
    }

    private synchronized void queue(String key, JSONObject o) {
        try {
            JSONArray a = new JSONArray(prefs.getString(key, "[]"));
            a.put(o);
            prefs.edit().putString(key, a.toString()).apply();
        } catch (Exception e) { /* ignorieren */ }
    }

    private synchronized String take(String key) {
        String v = prefs.getString(key, "[]");
        prefs.edit().remove(key).apply();
        return v;
    }

    private String nameOf(Uri u) {
        String name = null;
        try (Cursor cur = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cur != null && cur.moveToFirst()) name = cur.getString(0);
        } catch (Exception e) { /* Name aus Pfad */ }
        if (name == null || name.isEmpty()) name = u.getLastPathSegment() == null ? "datei" : u.getLastPathSegment();
        return name.replaceAll("[^A-Za-z0-9._ -]", "_");
    }

    /** 2.52.1: erlaubt sind nur content:-Adressen; file: (und damit jeder Pfad im eigenen Datenordner) und alles Übrige wird abgelehnt. */
    static boolean uriErlaubt(Uri u) {
        if (u == null) return false;
        return PfadRegeln.schemaContent(u.getScheme());
    }

    private JSONArray copyToCache(ArrayList<Uri> uris) throws Exception {
        File dir = new File(getCacheDir(), "imp");
        dir.mkdirs();
        JSONArray out = new JSONArray();
        for (Uri u : uris) {
            if (!uriErlaubt(u)) { AppLog.log("Kopieren: Adresse abgelehnt"); continue; }
            String name = nameOf(u);
            File f = new File(dir, System.nanoTime() + "_" + name.replace(' ', '_'));
            try (InputStream in = getContentResolver().openInputStream(u); OutputStream o = new FileOutputStream(f)) {
                byte[] b = new byte[64 * 1024];
                int n;
                while (in != null && (n = in.read(b)) > 0) o.write(b, 0, n);
            }
            out.put(new JSONObject().put("name", name).put("url", "/cache/imp/" + f.getName()).put("path", f.getAbsolutePath()).put("size", f.length()));
        }
        return out;
    }

    /* ---------- Ergebnisse von Auswahldialogen ---------- */
    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        String cid = pending.remove(req);
        if (req == REQ_PHOTO) {
            final String pf = prefs.getString("pend_file", "");
            final double la = Double.longBitsToDouble(prefs.getLong("pend_lat", Double.doubleToLongBits(Double.NaN)));
            final double lo = Double.longBitsToDouble(prefs.getLong("pend_lon", Double.doubleToLongBits(Double.NaN)));
            final long ts = prefs.getLong("pend_ts", System.currentTimeMillis());
            prefs.edit().remove("pend_file").apply();
            final File f = new File(PhotoProvider.camDir(this), pf);
            if (res == RESULT_OK && !pf.isEmpty() && f.length() > 0) {
                pool.execute(() -> {
                    try (InputStream in = new FileInputStream(f)) {
                        JSONObject m = Photos.importStream(getApplicationContext(), in, "Kamera.jpg", ts, la, lo, ts, "kamera");
                        queue("photoq", m);
                        Recorder.get(this).noteMedia(m.optString("id"), ts);      // 2.12.0: Verweis in der Wiederherstellungsdatei
                        js("window.dispatchEvent(new Event('mtphoto'))");
                    } catch (Exception e) { AppLog.log("Kamera-Foto: " + e); }
                    f.delete();
                });
            } else if (!pf.isEmpty()) f.delete();
            return;
        }
        if (req == REQ_VIDEO) {
            final String pf = prefs.getString("pend_vfile", "");
            final double la = Double.longBitsToDouble(prefs.getLong("pend_lat", Double.doubleToLongBits(Double.NaN)));
            final double lo = Double.longBitsToDouble(prefs.getLong("pend_lon", Double.doubleToLongBits(Double.NaN)));
            final long ts = prefs.getLong("pend_ts", System.currentTimeMillis());
            prefs.edit().remove("pend_vfile").apply();
            final File f = new File(PhotoProvider.camDir(this), pf);
            if (res == RESULT_OK && !pf.isEmpty() && f.length() > 0) {
                pool.execute(() -> {
                    try {
                        JSONObject m = Photos.importVideo(getApplicationContext(), f, ts, la, lo);
                        queue("photoq", m);
                        Recorder.get(this).noteMedia(m.optString("id"), ts);      // 2.12.0: Verweis in der Wiederherstellungsdatei
                        js("window.dispatchEvent(new Event('mtphoto'))");
                        String vid = m.getString("id");
                        File vf = new File(Photos.dir(this), vid + ".mp4");
                        // 2.9.0: Kopie in die Galerie (Einstellung, Vorgabe an; ab Android 10 ohne Berechtigung). Fehler nur ins Protokoll.
                        if (prefs.getBoolean("video_gallery", true)) copyToGallery(vf, vid, ts);
                        // 2.7.1: HEVC im Hintergrund in H.264 umwandeln – seit 2.9.0 nur noch, wenn eingeschaltet (Vorgabe aus; der eigene Player spielt HEVC meist ab)
                        if (prefs.getBoolean("video_auto", false) && VideoConvert.isHevc(vf)) VideoService.enqueue(this, java.util.Collections.singletonList(vid));
                    } catch (Exception e) { AppLog.log("Kamera-Video: " + e); }
                    f.delete();
                });
            } else if (!pf.isEmpty()) f.delete();
            return;
        }
        if (req == REQ_PLAY) {                          // 2.9.0: eigener Player geschlossen – ok, oder Fehler mit Code (dann Rückfall in der Oberfläche)
            if (cid == null) return;
            try {
                JSONObject o = new JSONObject().put("ok", res != RESULT_FIRST_USER);
                if (res == RESULT_FIRST_USER && data != null) o.put("what", data.getIntExtra("what", 0)).put("extra", data.getIntExtra("extra", 0));
                reply(cid, true, o.toString());
            } catch (Exception e) { reply(cid, false, String.valueOf(e)); }
            return;
        }
        if (cid == null) return;
        final String id = cid;
        if (req == REQ_ZEPP) {
            String tk = res == RESULT_OK && data != null ? data.getStringExtra("token") : null;
            if (id == null) return;
            try { reply(id, true, new JSONObject().put("token", tk == null ? "" : tk).toString()); } catch (Exception e) { reply(id, false, e.toString()); }
            return;
        }
        if (res != RESULT_OK || data == null) { reply(id, true, "[]"); return; }
        if (req == REQ_BTREE) {                         // 2.10.0: Sicherungsordner (Lesen + Schreiben, dauerhaft)
            final Uri t = data.getData();
            pool.execute(() -> {
                try { reply(id, true, t == null ? "{}" : MediaBackup.setFolder(this, t).toString()); } catch (Exception e) { reply(id, false, String.valueOf(e.getMessage())); }
            });
            return;
        }
        if (req == REQ_MZIP) {                          // 2.10.0: Medien-Sicherungen zum Wiederherstellen – nur Adressen, nichts kopieren (Dateien können GB groß sein)
            final ArrayList<Uri> zs = new ArrayList<>();
            if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) zs.add(data.getClipData().getItemAt(i).getUri());
            else if (data.getData() != null) zs.add(data.getData());
            pool.execute(() -> {
                try {
                    JSONArray out = new JSONArray();
                    for (Uri u : zs) {
                        try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception e) { /* gilt dann für diese Sitzung */ }
                        out.put(MediaBackup.describe(this, u));
                    }
                    reply(id, true, out.toString());
                } catch (Exception e) { reply(id, false, String.valueOf(e.getMessage())); }
            });
            return;
        }
        if (req == REQ_TREE) {
            Uri t = data.getData();
            try {
                getContentResolver().takePersistableUriPermission(t, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Exception e) { /* nur für diese Sitzung */ }
            String nm = t == null ? "" : String.valueOf(t.getLastPathSegment());
            try { reply(id, true, new JSONObject().put("tree", String.valueOf(t)).put("name", nm).toString()); } catch (Exception e) { reply(id, false, e.toString()); }
            return;
        }
        final ArrayList<Uri> uris = new ArrayList<>();
        if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) uris.add(data.getClipData().getItemAt(i).getUri());
        else if (data.getData() != null) uris.add(data.getData());
        final boolean photos = "photos".equals(prefs.getString("pick_kind_" + req, ""));
        pool.execute(() -> {
            try {
                if (photos) reply(id, true, importUris(uris, "galerie").toString());
                else reply(id, true, copyToCache(uris).toString());
            } catch (Exception e) { reply(id, false, String.valueOf(e)); }
        });
    }

    private JSONArray importUris(java.util.List<Uri> uris, String src) {
        JSONArray out = new JSONArray();
        boolean orig = checkSelfPermission(Manifest.permission.ACCESS_MEDIA_LOCATION) == PackageManager.PERMISSION_GRANTED;
        for (Uri u0 : uris) {
            if (!uriErlaubt(u0)) { AppLog.log("Import: Adresse abgelehnt"); continue; }      // 2.52.1
            try {
                Uri u = u0;
                if (orig && "media".equals(u0.getAuthority())) {
                    try { u = MediaStore.setRequireOriginal(u0); } catch (Exception e) { u = u0; }
                }
                long fb = 0;
                try (Cursor cur = getContentResolver().query(u0, new String[]{DocumentsContract.Document.COLUMN_LAST_MODIFIED}, null, null, null)) {
                    if (cur != null && cur.moveToFirst()) fb = cur.getLong(0);
                } catch (Exception e) { /* ohne */ }
                InputStream in;
                try { in = getContentResolver().openInputStream(u); } catch (Exception e) { in = getContentResolver().openInputStream(u0); }
                try {
                    out.put(Photos.importStream(this, in, nameOf(u0), fb, Double.NaN, Double.NaN, 0, src));
                } finally { if (in != null) in.close(); }
            } catch (Exception e) { AppLog.log("Foto-Import: " + e); }
        }
        return out;
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        if (geoCb != null) { geoCb.invoke(geoOrigin, hasStandort(), false); geoCb = null; }
        js("window.dispatchEvent(new CustomEvent('mtperm',{detail:" + (hasLoc() ? "true" : "false") + "}))");
        String cid = pending.remove(req);
        if (cid != null) reply(cid, true, "{\"granted\":" + (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) + "}");
    }

    private void reply(String id, boolean ok, String json) {
        js("window.__mtcb(" + Integer.parseInt(id) + "," + ok + "," + JSONObject.quote(json) + ")");
    }

    private void pick(String id, int req, String[] types, boolean multi, boolean photos) {
        pending.put(req, id);
        prefs.edit().putString("pick_kind_" + req, photos ? "photos" : "files").apply();
        runOnUiThread(() -> {
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
            i.setType(types.length == 1 ? types[0] : "*/*");
            if (types.length > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, types);
            i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multi);
            try { startActivityForResult(i, req); } catch (Exception e) { reply(id, false, "Kein Dateiauswahl-Dialog"); }
        });
    }

    /** 2.8.0: System-Fotoauswahl (MediaStore.ACTION_PICK_IMAGES, mehrere erlaubt). Fehlt sie, die bisherige Dokumentauswahl. */
    private void pickImages(String id, int req) {
        pending.put(req, id);
        prefs.edit().putString("pick_kind_" + req, "photos").apply();
        runOnUiThread(() -> {
            try { startActivityForResult(pickImagesIntent(), req); }
            catch (Exception e) {
                pending.remove(req);
                pick(id, REQ_PICK + 100, new String[]{"image/*"}, true, true);
            }
        });
    }

    @TargetApi(33)
    private Intent pickImagesIntent() {
        Intent i = new Intent(MediaStore.ACTION_PICK_IMAGES);
        i.setType("image/*");
        i.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, Math.max(2, Math.min(20, MediaStore.getPickImagesMaxLimit())));
        return i;
    }

    /** Letzte bekannte Position: aus der laufenden Aufzeichnung, sonst die letzte des Systems (GPS, dann Netz); NaN, wenn keine. */
    private double[] lastPos() {
        Recorder r = Recorder.get(MainActivity.this);
        double la = r.store().lastLat(), lo = r.store().lastLon();
        if (Double.isNaN(la)) {
            try {
                android.location.LocationManager lm = (android.location.LocationManager) getSystemService(LOCATION_SERVICE);
                android.location.Location l = hasLoc() ? lm.getLastKnownLocation(android.location.LocationManager.GPS_PROVIDER) : null;
                if (l == null && hasLoc()) l = lm.getLastKnownLocation(android.location.LocationManager.NETWORK_PROVIDER);
                if (l != null) { la = l.getLatitude(); lo = l.getLongitude(); }
            } catch (Exception e) { /* ohne Position */ }
        }
        return new double[]{la, lo};
    }

    /** 2.8.0: Kamera-App normal öffnen (ohne Ausgabedatei), damit man dort selbst den Modus „Panorama“ wählen kann. Reihenfolge:
        Kamera im Fotomodus (INTENT_ACTION_STILL_IMAGE_CAMERA) → Hauptbildschirm der Kamera-App (ACTION_MAIN, Kategorie APP_CAMERA)
        → Startbildschirm der App, die Fotos aufnimmt (IMAGE_CAPTURE). Ein Aufnahme-Intent ohne Ausgabedatei wäre sinnlos (dort gibt es meist kein Panorama). */
    private boolean openCameraApp() {
        try { startActivity(new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA)); return true; } catch (Exception e) { /* nächster Weg */ }
        try { startActivity(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, "android.intent.category.APP_CAMERA")); return true; } catch (Exception e) { /* nächster Weg */ }
        try {
            android.content.pm.ResolveInfo ri = getPackageManager().resolveActivity(new Intent(MediaStore.ACTION_IMAGE_CAPTURE), PackageManager.MATCH_DEFAULT_ONLY);
            Intent li = ri != null && ri.activityInfo != null ? getPackageManager().getLaunchIntentForPackage(ri.activityInfo.packageName) : null;
            if (li != null) { startActivity(li); return true; }
        } catch (Exception e) { /* keine Kamera-App */ }
        return false;
    }

    /* ---------- Brücke zur Weboberfläche ---------- */
    public class Bridge {
        @JavascriptInterface public boolean systemDunkel() { if (waechter.fremd()) return false; return systemIstDunkel(); }
        @JavascriptInterface public void setThema(final String w) { if (waechter.fremd()) return;
            prefs.edit().putString("thema", "hell".equals(w) || "dunkel".equals(w) ? w : "system").apply();
            runOnUiThread(() -> themaSetzen());
        }
        @JavascriptInterface public String version() { if (waechter.fremd()) return ""; return appVersion(); }

        /** Einziger Einstieg für alles Asynchrone: Ergebnis kommt über window.__mtcb(id, ok, json). */
        @JavascriptInterface
        public void call(final String id, final String method, final String argsJson) {
            if (waechter.fremd()) return;
            pool.execute(() -> {
                try {
                    JSONObject a = new JSONObject(argsJson == null || argsJson.isEmpty() ? "{}" : argsJson);
                    String r = dispatch(id, method, a);
                    if (r != null) reply(id, true, r);
                } catch (Throwable e) {
                    AppLog.log("call " + method + ": " + e);
                    reply(id, false, String.valueOf(e.getMessage() == null ? e.toString() : e.getMessage()));
                }
            });
        }

        // ---- synchrone, schnelle Aufrufe ----
        @JavascriptInterface public void startRecording(String sport, String name) { if (waechter.fremd()) return; Recorder.get(MainActivity.this).start(sport, name); }
        @JavascriptInterface public void pauseRecording() { if (waechter.fremd()) return; Recorder.get(MainActivity.this).pause(); }
        @JavascriptInterface public void resumeRecording() { if (waechter.fremd()) return; Recorder.get(MainActivity.this).resume(); }
        @JavascriptInterface public void stopRecording(String name) { if (waechter.fremd()) return; Recorder.get(MainActivity.this).stop(name); }
        /** 2.12.0: unterbrochene Aufzeichnung fortsetzen (Lücke wird markiert); false, wenn nicht unterbrochen oder älter als 12 Stunden. */
        @JavascriptInterface public boolean resumeInterrupted() { if (waechter.fremd()) return false; return Recorder.get(MainActivity.this).resumeInterrupted(); }
        /** 2.12.0: Ist die Akku-Optimierung für diese App aus („nicht eingeschränkt“)? Nur Abfrage, keine Berechtigung nötig. */
        @JavascriptInterface public boolean batteryUnrestricted() { if (waechter.fremd()) return false;
            try { return ((android.os.PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName()); } catch (Exception e) { return false; }
        }
        @JavascriptInterface public String status() { if (waechter.fremd()) return ""; return Recorder.get(MainActivity.this).statusJson(); }
        @JavascriptInterface public String points(int max) { if (waechter.fremd()) return ""; return Recorder.get(MainActivity.this).store().pointsJson(max); }
        @JavascriptInterface public String takeFinished() { if (waechter.fremd()) return ""; return Recorder.get(MainActivity.this).finishedGpx(); }
        @JavascriptInterface public void discardRecording() { if (waechter.fremd()) return; Recorder.get(MainActivity.this).discard(); }
        @JavascriptInterface public String backups() { if (waechter.fremd()) return ""; return Recorder.get(MainActivity.this).backupsJson(); }
        @JavascriptInterface public String backupGpx(String f) { if (waechter.fremd()) return ""; return Recorder.get(MainActivity.this).backupGpx(f); }
        @JavascriptInterface public void bgStart(String title, String text, int i, int n) { if (waechter.fremd()) return; ImportService.start(MainActivity.this, title, text, i, n); }
        @JavascriptInterface public void bgStop(String doneText) { if (waechter.fremd()) return; ImportService.stop(MainActivity.this, doneText); }
        @JavascriptInterface public String takePhotoQueue() { if (waechter.fremd()) return ""; return take("photoq"); }
        @JavascriptInterface public String takeShared() { if (waechter.fremd()) return ""; return take("shared"); }
        @JavascriptInterface public String takeSharedText() { if (waechter.fremd()) return ""; return take("sharedtext"); }
        @JavascriptInterface public void setRoute(String pts, String name) { if (waechter.fremd()) return; Navi.setRoute(MainActivity.this, pts, name); }
        @JavascriptInterface public String routePoints() { if (waechter.fremd()) return ""; return Navi.points(MainActivity.this); }
        @JavascriptInterface public void clearRoute() { if (waechter.fremd()) return; Navi.clear(MainActivity.this); }
        @JavascriptInterface public String routeInfo() { if (waechter.fremd()) return ""; return Navi.info(MainActivity.this); }
        @JavascriptInterface public void setJunctions(String t) { if (waechter.fremd()) return; Navi.setJunctions(MainActivity.this, t); }
        /** 2.69.0: Tempo-Frage der Aufzeichnung: Schalter „Bei schneller Fahrt fragen“ und Antwort der App („weiter“, „spaeter“, „ende“). */
        @JavascriptInterface public void setTempoAsk(boolean on) { if (waechter.fremd()) return; Recorder.get(MainActivity.this).tempoEin(on); }
        @JavascriptInterface public void tempoAnswer(String a) { if (waechter.fremd()) return; Recorder.get(MainActivity.this).tempoAntwort(a); }
        @JavascriptInterface public void setGuide(boolean on) { if (waechter.fremd()) return; Navi.setEnabled(MainActivity.this, on); }
        /** 2.7.0: kurzes Ruckeln als Rückmeldung (Halten für Pause, Schieben zum Beenden); braucht keine Berechtigung. */
        @JavascriptInterface public void haptic() { if (waechter.fremd()) return; runOnUiThread(() -> { if (web != null) web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); }); }
        @JavascriptInterface public void guideTest() { if (waechter.fremd()) return; Navi.speak(MainActivity.this, "Die Sprachansagen sind eingeschaltet. In 100 Metern links abbiegen."); }
        @JavascriptInterface public boolean hasPermission() { if (waechter.fremd()) return false; return hasLoc(); }
        @JavascriptInterface public String logText() { if (waechter.fremd()) return ""; return AppLog.tail(30000); }
        @JavascriptInterface public void clearLog() { if (waechter.fremd()) return; AppLog.clear(); }
        @JavascriptInterface public void appLog(String m) { if (waechter.fremd()) return; AppLog.log("[Web] " + m); }

        @JavascriptInterface
        public void requestPermission() {
            if (waechter.fremd()) return;
            runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_PERM));
        }

        @JavascriptInterface
        public void openBatterySettings() {
            if (waechter.fremd()) return;
            runOnUiThread(() -> {
                try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); }
                catch (Exception e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
            });
        }

        /** 2.18.1: App-Details in den Einstellungen (Xiaomi/HyperOS: dort „Autostart“ und Energiesparen „Keine Einschränkungen“). Braucht keine Berechtigung. */
        @JavascriptInterface
        public void openAppDetails() {
            if (waechter.fremd()) return;
            runOnUiThread(() -> {
                try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); }
                catch (Exception e) { try { startActivity(new Intent(Settings.ACTION_SETTINGS)); } catch (Exception e2) { /* keine Einstellungen */ } }
            });
        }

        @JavascriptInterface
        public void openUrl(String u) {
            if (waechter.fremd()) return;
            // 2.52.1: nur http(s) – nie file:, content:, intent:, javascript: oder andere Schemata aus der Seite heraus öffnen
            final Uri ziel = Uri.parse(u == null ? "" : u.trim());
            final String sch = ziel.getScheme() == null ? "" : ziel.getScheme().toLowerCase(java.util.Locale.ROOT);
            if (!(sch.equals("http") || sch.equals("https")) || ziel.getHost() == null || ziel.getHost().isEmpty()) {
                AppLog.log("openUrl abgelehnt (Schema): " + sch);
                return;
            }
            runOnUiThread(() -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW, ziel).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
                catch (Exception e) { Toast.makeText(MainActivity.this, "Keine App dafür gefunden", Toast.LENGTH_LONG).show(); }
            });
        }

        /** Bildschirm während der Diashow anlassen; v-show ruft das bereits auf, die Methode fehlte bisher. */
        @JavascriptInterface
        public void keepScreenOn(boolean on) {
            if (waechter.fremd()) return;
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface
        public void shareText(String text) {
            if (waechter.fremd()) return;
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(i, "Senden mit …"));
            });
        }

        /** 2.8.0: Panorama – Start merken (Zeit, letzte Position; übersteht auch ein Prozessende) und die Kamera-App öffnen. false = keine Kamera-App. */
        @JavascriptInterface
        public boolean takePano() {
            if (waechter.fremd()) return false;
            double[] p = lastPos();
            prefs.edit().putLong("pend_pano_ts", System.currentTimeMillis()).putLong("pend_pano_lat", Double.doubleToLongBits(p[0]))
                    .putLong("pend_pano_lon", Double.doubleToLongBits(p[1])).commit();
            final boolean[] ok = {false};
            final java.util.concurrent.CountDownLatch done = new java.util.concurrent.CountDownLatch(1);
            runOnUiThread(() -> { try { ok[0] = openCameraApp(); } finally { done.countDown(); } });
            try { done.await(3, TimeUnit.SECONDS); } catch (InterruptedException e) { /* weiter */ }
            if (!ok[0] && done.getCount() == 0) {
                prefs.edit().remove("pend_pano_ts").remove("pend_pano_lat").remove("pend_pano_lon").apply();
                return false;
            }
            return true;
        }

        /** Offener Panorama-Start als JSON {ts, lat?, lon?} oder {} (Verfall nach 12 h entscheidet die Oberfläche). */
        @JavascriptInterface
        public String panoPending() {
            if (waechter.fremd()) return "";
            long ts = prefs.getLong("pend_pano_ts", 0);
            if (ts <= 0) return "{}";
            try {
                JSONObject o = new JSONObject().put("ts", ts);
                double la = Double.longBitsToDouble(prefs.getLong("pend_pano_lat", Double.doubleToLongBits(Double.NaN)));
                double lo = Double.longBitsToDouble(prefs.getLong("pend_pano_lon", Double.doubleToLongBits(Double.NaN)));
                if (!Double.isNaN(la) && !Double.isNaN(lo)) o.put("lat", la).put("lon", lo);
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface
        public void panoClear() { if (waechter.fremd()) return; prefs.edit().remove("pend_pano_ts").remove("pend_pano_lat").remove("pend_pano_lon").apply(); }

        @JavascriptInterface
        public boolean takeVideo() {
            if (waechter.fremd()) return false;
            Recorder r = Recorder.get(MainActivity.this);
            double la = r.store().lastLat(), lo = r.store().lastLon();
            final File f = new File(PhotoProvider.camDir(MainActivity.this), "vid_" + System.currentTimeMillis() + ".mp4");
            try { f.createNewFile(); } catch (Exception e) { return false; }
            prefs.edit().putString("pend_vfile", f.getName()).putLong("pend_lat", Double.doubleToLongBits(la))
                    .putLong("pend_lon", Double.doubleToLongBits(lo)).putLong("pend_ts", System.currentTimeMillis()).apply();
            runOnUiThread(() -> {
                try {
                    Uri u = PhotoProvider.uriFor(f);
                    Intent i = new Intent(MediaStore.ACTION_VIDEO_CAPTURE);
                    i.putExtra(MediaStore.EXTRA_OUTPUT, u);
                    int lim = prefs.getInt("video_limit", 120);      // 2.9.0: einstellbar (30 s / 2 min / 5 min / unbegrenzt = 0)
                    if (lim > 0) i.putExtra(MediaStore.EXTRA_DURATION_LIMIT, lim);
                    i.setClipData(android.content.ClipData.newRawUri("", u));
                    i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(i, REQ_VIDEO);
                } catch (Exception e) {
                    prefs.edit().remove("pend_vfile").apply();
                    f.delete();
                    Toast.makeText(MainActivity.this, "Keine Kamera-App gefunden", Toast.LENGTH_LONG).show();
                }
            });
            return true;
        }

        @JavascriptInterface
        public boolean takePhoto() {
            if (waechter.fremd()) return false;
            double[] pos = lastPos();
            double la = pos[0], lo = pos[1];
            final File f = new File(PhotoProvider.camDir(MainActivity.this), "cam_" + System.currentTimeMillis() + ".jpg");
            try { f.createNewFile(); } catch (Exception e) { return false; }
            prefs.edit().putString("pend_file", f.getName()).putLong("pend_lat", Double.doubleToLongBits(la))
                    .putLong("pend_lon", Double.doubleToLongBits(lo)).putLong("pend_ts", System.currentTimeMillis()).apply();
            runOnUiThread(() -> {
                try {
                    Uri u = PhotoProvider.uriFor(f);
                    Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    i.putExtra(MediaStore.EXTRA_OUTPUT, u);
                    i.setClipData(android.content.ClipData.newRawUri("", u));
                    i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(i, REQ_PHOTO);
                } catch (Exception e) {
                    prefs.edit().remove("pend_file").apply();
                    f.delete();
                    Toast.makeText(MainActivity.this, "Keine Kamera-App gefunden", Toast.LENGTH_LONG).show();
                }
            });
            return true;
        }
    }

    /** 2.57.0: Textgröße des WebViews (Prozent), beim Start gemerkt: die Brücke darf das WebView nicht von einem anderen Thread anfassen (Gerätecheck im Entwicklermodus). */
    private volatile int textZoomStand = 100;

    /** 2.57.0: Paket und Version des WebView-Anbieters („com.google.android.webview 120.0.6099.144“), leer wenn unbekannt (Gerätecheck im Entwicklermodus). */
    private static String webViewVersion() {
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                android.content.pm.PackageInfo pi = WebView.getCurrentWebViewPackage();
                if (pi != null) return pi.packageName + " " + pi.versionName;
            }
        } catch (Exception e) { /* egal */ }
        return "";
    }

    /** Alle Aufrufe über Bridge.call. Gibt JSON zurück oder null, wenn die Antwort später (Dialog) kommt. */
    private String dispatch(String id, String m, JSONObject a) throws Exception {
        switch (m) {
            case "info": {
                return new JSONObject().put("version", appVersion()).put("android", Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")")
                        .put("device", Build.MANUFACTURER + " " + Build.MODEL).put("webview", webViewVersion()).put("textZoom", textZoomStand).put("fontScale", (double) getResources().getConfiguration().fontScale).put("loc", hasLoc())
                        .put("battery_free", ((android.os.PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName()))
                        .put("rec", new JSONObject(Recorder.get(this).statusJson())).toString();
            }
            case "http": return httpCall(a);
            case "download": return download(a);
            case "pickFiles": pick(id, REQ_PICK, new String[]{"*/*"}, true, false); return null;
            case "pickPhotos":
                // 2.8.0: {picker:true} (Panorama übernehmen) nimmt die System-Fotoauswahl (Android 13+, neueste Fotos zuerst, ohne Berechtigung); sonst wie bisher
                if (a != null && a.optBoolean("picker") && Build.VERSION.SDK_INT >= 33) pickImages(id, REQ_PICK + 200);
                else pick(id, REQ_PICK + 100, new String[]{"image/*"}, true, true);
                return null;
            case "zeppLogin": {
                pending.put(REQ_ZEPP, id);
                runOnUiThread(() -> {
                    try { startActivityForResult(new Intent(this, ZeppLoginActivity.class), REQ_ZEPP); }
                    catch (Exception e) { reply(id, false, "Anmeldefenster nicht verfügbar"); }
                });
                return null;
            }
            case "pickFolder": {
                pending.put(REQ_TREE, id);
                runOnUiThread(() -> {
                    try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION), REQ_TREE); }
                    catch (Exception e) { reply(id, false, "Kein Ordner-Dialog"); }
                });
                return null;
            }
            case "perm": {
                String[] want = Build.VERSION.SDK_INT >= 33
                        ? new String[]{Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.ACCESS_MEDIA_LOCATION}
                        : new String[]{Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.ACCESS_MEDIA_LOCATION};
                if (checkSelfPermission(want[0]) == PackageManager.PERMISSION_GRANTED) return "{\"granted\":true}";
                pending.put(REQ_PERM + 50, id);
                runOnUiThread(() -> requestPermissions(want, REQ_PERM + 50));
                return null;
            }
            case "galleryRange": {
                long from = a.optLong("from"), to = a.optLong("to");
                JSONArray out = new JSONArray();
                String[] proj = {MediaStore.Images.Media._ID, MediaStore.Images.Media.DATE_TAKEN, MediaStore.Images.Media.DISPLAY_NAME};
                try (Cursor c = getContentResolver().query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, proj,
                        MediaStore.Images.Media.DATE_TAKEN + " BETWEEN ? AND ?", new String[]{String.valueOf(from), String.valueOf(to)},
                        MediaStore.Images.Media.DATE_TAKEN + " ASC")) {
                    while (c != null && c.moveToNext() && out.length() < 400)
                        out.put(new JSONObject().put("uri", ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, c.getLong(0)).toString())
                                .put("ts", c.getLong(1)).put("name", c.getString(2)));
                }
                return out.toString();
            }
            case "folderScan": {
                if (!PfadRegeln.quellAdresseOk(a.getString("tree"))) throw new Exception("Adresse nicht erlaubt");      // 2.58.1: nur content:
                Uri tree = Uri.parse(a.getString("tree"));
                long since = a.optLong("since", 0);
                JSONArray out = new JSONArray();
                scanTree(tree, DocumentsContract.getTreeDocumentId(tree), since, out, 0);
                return out.toString();
            }
            case "importUris": {
                JSONArray ua = a.getJSONArray("uris");
                ArrayList<Uri> l = new ArrayList<>();
                for (int i = 0; i < ua.length(); i++) l.add(Uri.parse(ua.getString(i)));
                return importUris(l, a.optString("src", "galerie")).toString();
            }
            case "copyUris": {
                JSONArray ua = a.getJSONArray("uris");
                ArrayList<Uri> l = new ArrayList<>();
                for (int i = 0; i < ua.length(); i++) l.add(Uri.parse(ua.getString(i)));
                return copyToCache(l).toString();
            }
            case "importFiles": {   // Fotos aus Cache-Dateien (z. B. nach WebDAV-Download)
                JSONArray pa = a.getJSONArray("paths");
                JSONArray out = new JSONArray();
                for (int i = 0; i < pa.length(); i++) {
                    File f = new File(pa.getString(i));
                    // 2.57.2 (TD-03): nur Dateien im Importordner (cache/imp) – Pfadprüfung mit Trennzeichen (ein Präfix passt sonst auch auf Nachbarordner)
                    if (!PfadRegeln.innerhalb(new File(getCacheDir(), "imp"), f)) { AppLog.log("Foto-Import: Pfad abgelehnt"); continue; }
                    try { out.put(Photos.importFile(this, f, a.optString("src", "web"))); } catch (Exception e) { AppLog.log("Foto: " + e); }
                    f.delete();
                }
                return out.toString();
            }
            case "photoFaces": return photoFaces(a.optString("id"));
            case "photoFacesInfo": return FaceScan.info(this, a.optString("id"));      // 2.28.1: Diagnose „Erkennung testen“
            case "deletePhoto": Photos.delete(this, a.optString("id")); return "true";
            case "photoPrints": return Photos.prints(this, a.getJSONArray("ids")).toString();      // 2.14.0: Abdruck und Größe gespeicherter Fotos/Videos
            /* ---- 2.18.0: Fotos und Videos mit Meine Touren abgleichen (MtMedien / MtTransfer); die Oberfläche ruft das nur bei „Mit Meine Touren zusammenarbeiten“ auf ---- */
            case "mtNetz": return MtMedien.netz(this).toString();
            /* 2.18.1: der ganze Abgleich als Auftrag in der Hülle (MtAbgleich, Vordergrunddienst MtAbgleichService) – läuft auch bei ausgeschaltetem Bildschirm */
            case "mtAbgleichStart": return MtAbgleich.start(this, a).toString();
            case "mtAbgleichStand": return MtAbgleich.stand(this, a).toString();
            case "mtAbgleichFortsetzen": return MtAbgleich.fortsetzen(this, a).toString();
            case "mtAbgleichCancel": MtAbgleich.cancel(); return "true";
            case "mtAbgleichVerwerfen": return MtAbgleich.verwerfen(this).toString();
            case "uploadStart": { JSONObject j = UploadServer.start(this); UploadService.start(this); return j.toString(); }
            case "uploadStop": UploadServer.stop(); UploadService.stop(this); return "true";
            case "uploadPoll": return UploadServer.poll().toString();
            case "smbList": return Smb.list(a).toString();
            case "smbImport": return Smb.importPhotos(this, a, a.getJSONArray("files")).toString();
            case "smbFetch": {
                File f = Smb.fetch(this, a, a.getString("path"));
                return new JSONObject().put("name", f.getName()).put("url", "/cache/imp/" + f.getName()).put("size", f.length()).toString();
            }
            case "saveFile": return saveFile(a);
            case "imageGallery": return new JSONObject().put("supported", PicturePlan.supported(Build.VERSION.SDK_INT)).toString();      // 2.13.0
            case "saveImage": return saveImage(a);      // 2.13.0: Bild aus dem Zwischenspeicher in die Galerie (Pictures/Tourentagebuch)
            case "appendCache": {                      // große Dateien (Video) stückweise im Zwischenspeicher ablegen
                File d = new File(getCacheDir(), "rec"); d.mkdirs();
                String cn = PfadRegeln.cacheDateiName(a.getString("name"));      // 2.58.1: nie „.“/„..“ oder leer
                if (cn == null) throw new Exception("Dateiname nicht erlaubt");
                File f = new File(d, cn);
                if (a.optBoolean("reset") && f.exists()) f.delete();
                try (java.io.FileOutputStream o = new java.io.FileOutputStream(f, true)) { o.write(android.util.Base64.decode(a.getString("b64"), android.util.Base64.DEFAULT)); }
                return "true";
            }
            case "fullscreen": {                       // Systemleisten für die Diashow aus-/einblenden
                final boolean on = a.optBoolean("on");
                runOnUiThread(() -> setFullscreen(on));
                return "true";
            }
            case "shareCache": {                       // Datei aus dem Zwischenspeicher über das Teilen-Menü senden
                String cn = PfadRegeln.cacheDateiName(a.getString("name"));
                if (cn == null) throw new Exception("Dateiname nicht erlaubt");
                File src = new File(new File(getCacheDir(), "rec"), cn);
                if (!src.isFile()) throw new Exception("Datei fehlt");
                final File dst = new File(PhotoProvider.camDir(this), src.getName());   // nur dieser Ordner ist über den PhotoProvider lesbar
                if (dst.exists()) dst.delete();
                if (!src.renameTo(dst)) {
                    java.nio.file.Files.copy(src.toPath(), dst.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                    src.delete();
                }
                final String mime = a.optString("mime", "application/octet-stream"), title = a.optString("title", "Senden mit …");
                runOnUiThread(() -> {
                    try {
                        Intent i = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, PhotoProvider.uriFor(dst));
                        i.setClipData(android.content.ClipData.newRawUri(dst.getName(), PhotoProvider.uriFor(dst)));
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(i, title));
                    } catch (Exception e) { AppLog.log("Teilen: " + e); Toast.makeText(MainActivity.this, "Teilen nicht möglich", Toast.LENGTH_LONG).show(); }
                });
                return "true";
            }
            case "openVideo": {                        // Video in der System-Video-App öffnen (Rückfall, wenn das WebView es nicht abspielt, z. B. HEVC)
                String vid = a.getString("id").replaceAll("[^A-Za-z0-9]", "");
                File src = new File(Photos.dir(this), vid + ".mp4");
                if (!src.isFile()) throw new Exception("Video fehlt");
                final File dst = new File(PhotoProvider.camDir(this), "ansicht_" + vid + ".mp4");
                if (!dst.exists() || dst.length() != src.length()) java.nio.file.Files.copy(src.toPath(), dst.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                runOnUiThread(() -> {
                    try {
                        Uri u = PhotoProvider.uriFor(dst);
                        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, "video/mp4");
                        i.setClipData(android.content.ClipData.newRawUri(dst.getName(), u));
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(i);
                    } catch (Exception e) { AppLog.log("Video öffnen: " + e); Toast.makeText(MainActivity.this, "Keine Video-App gefunden", Toast.LENGTH_LONG).show(); }
                });
                return "true";
            }
            case "videoScan": {                        // 2.7.1: welche Videos in photos/ sind HEVC (spielen im WebView evtl. nicht)?
                JSONArray ids = new JSONArray();
                int all = 0;
                File[] fs = Photos.dir(this).listFiles();
                if (fs != null) for (File f : fs) {
                    String nm = f.getName();
                    if (!nm.endsWith("v.mp4")) continue;
                    all++;
                    if (VideoConvert.isHevc(f)) ids.put(nm.substring(0, nm.length() - 4));
                }
                return new JSONObject().put("all", all).put("n", ids.length()).put("ids", ids).toString();
            }
            case "videoConvert": {                     // 2.7.1: Videos (ids) zur Umwandlung vormerken; nur HEVC wird angenommen
                JSONArray ids = a.optJSONArray("ids");
                if (ids == null) ids = new JSONArray().put(a.optString("id"));
                ArrayList<String> l = new ArrayList<>();
                int skipped = 0;
                for (int i = 0; i < ids.length(); i++) {
                    String vid = ids.optString(i).replaceAll("[^A-Za-z0-9]", "");
                    if (!vid.isEmpty() && VideoConvert.isHevc(new File(Photos.dir(this), vid + ".mp4"))) l.add(vid); else skipped++;
                }
                int q = l.isEmpty() ? 0 : VideoService.enqueue(this, l);
                return new JSONObject().put("queued", q).put("hevc", l.size()).put("skipped", skipped).toString();
            }
            case "videoCancel": VideoService.cancelAll(); return "true";
            case "videoInfo": {                        // 2.7.2: Technische Angaben zu einem Video (für die Fehlersuche, wenn es nicht abspielt)
                String vid = a.getString("id").replaceAll("[^A-Za-z0-9]", "");
                File f = new File(Photos.dir(this), vid + ".mp4");
                if (!f.isFile()) throw new Exception("Video fehlt");
                JSONObject o = new JSONObject().put("size", f.length());
                try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
                    byte[] b = new byte[16]; int n = in.read(b);
                    if (n >= 12) o.put("brand", new String(b, 4, 8, "ISO-8859-1").replaceAll("[^ -~]", "?"));
                } catch (Exception e) { /* egal */ }
                android.media.MediaExtractor ex = new android.media.MediaExtractor();
                try {
                    ex.setDataSource(f.getAbsolutePath());
                    org.json.JSONArray tr = new org.json.JSONArray();
                    for (int k = 0; k < ex.getTrackCount(); k++) {
                        android.media.MediaFormat mf = ex.getTrackFormat(k);
                        JSONObject t = new JSONObject().put("mime", String.valueOf(mf.getString(android.media.MediaFormat.KEY_MIME)));
                        String[] ks = {"width", "height", "frame-rate", "bitrate", "rotation-degrees", "profile", "level", "color-standard", "color-transfer", "sample-rate", "channel-count"};
                        for (String key : ks) if (mf.containsKey(key)) { try { t.put(key, mf.getInteger(key)); } catch (Exception e) { try { t.put(key, mf.getFloat(key)); } catch (Exception e2) { /* egal */ } } }
                        tr.put(t);
                    }
                    o.put("tracks", tr);
                } catch (Exception e) { o.put("fehler", String.valueOf(e)); }
                finally { ex.release(); }
                return o.toString();
            }
            case "videoStatus": return VideoService.status(this).toString();
            /* ---- 2.12.0: Zuschneiden ohne Neu-Kodierung, vorhandene Videos in die Galerie (VideoJob) ---- */
            case "videoKeys": {
                String vid = a.getString("id").replaceAll("[^A-Za-z0-9]", "");
                return VideoJob.keyframes(new File(Photos.dir(this), vid + ".mp4")).toString();
            }
            case "videoFrame": {
                String vid = a.getString("id").replaceAll("[^A-Za-z0-9]", "");
                File f = new File(Photos.dir(this), vid + ".mp4");
                if (vid.isEmpty() || !f.isFile()) throw new Exception("Video fehlt");
                return VideoJob.frame(this, vid, f, Math.max(0, a.optLong("ms")), a.optBoolean("exact")).toString();
            }
            case "videoTrim": {
                String vid = a.getString("id").replaceAll("[^A-Za-z0-9]", "");
                if (vid.isEmpty()) throw new Exception("Video fehlt");
                return new JSONObject().put("started", VideoJob.startTrim(this, vid, a.optLong("startMs"), a.optLong("endMs"), a.optBoolean("replace"))).toString();
            }
            case "videoGalleryScan": return VideoJob.galleryScan(this).toString();
            case "videoGalleryCopy": return new JSONObject().put("started", VideoJob.startGallery(this, a.getJSONArray("items"))).toString();
            case "videoJob": return VideoJob.job().toString();
            case "videoJobCancel": VideoJob.cancelJob(); return "true";
            case "playVideo": {                        // 2.9.0: eigener Vollbild-Player (VideoPlayerActivity), Datei direkt aus photos/; Antwort erst beim Schließen
                final String vid = a.optString("id").replaceAll("[^A-Za-z0-9]", "");
                final String vfile = a.has("file") ? VideoExportPlan.fileName(a.getString("file")) : null;      // 2.17.0: fertiges Flug-Video
                File f = vfile != null ? FlugVideo.result(this, vfile) : new File(Photos.dir(this), vid + ".mp4");
                if ((vfile == null && vid.isEmpty()) || f == null || !f.isFile()) return new JSONObject().put("ok", false).put("what", -1).put("msg", "Video fehlt").toString();
                final int[] wh = Photos.videoSize(f);
                pending.put(REQ_PLAY, id);
                runOnUiThread(() -> {
                    try {
                        Intent i = new Intent(MainActivity.this, VideoPlayerActivity.class)
                                .putExtra(VideoPlayerActivity.EXTRA_ID, vid).putExtra(VideoPlayerActivity.EXTRA_W, wh[0]).putExtra(VideoPlayerActivity.EXTRA_H, wh[1]);
                        if (vfile != null) i.putExtra(VideoPlayerActivity.EXTRA_FILE, vfile);
                        startActivityForResult(i, REQ_PLAY);
                    } catch (Exception e) {
                        pending.remove(REQ_PLAY);
                        AppLog.log("Player: " + e);
                        try { reply(id, true, new JSONObject().put("ok", false).put("what", -2).put("msg", String.valueOf(e)).toString()); } catch (Exception e2) { reply(id, false, String.valueOf(e)); }
                    }
                });
                return null;
            }
            case "videoPrefs": {                       // 2.9.0: Einstellungen, die die Hülle selbst braucht (Aufnahme-Länge, Galerie-Kopie, automatische Umwandlung)
                SharedPreferences.Editor e = prefs.edit();
                if (a.has("limit")) e.putInt("video_limit", VideoPlan.limitSeconds(a.optString("limit")));
                if (a.has("gallery")) e.putBoolean("video_gallery", a.optBoolean("gallery", true));
                if (a.has("auto")) e.putBoolean("video_auto", a.optBoolean("auto", false));
                e.apply();
                return new JSONObject().put("limit", prefs.getInt("video_limit", 120)).put("gallery", prefs.getBoolean("video_gallery", true)).put("auto", prefs.getBoolean("video_auto", false)).toString();
            }
            // 2.57.2 (TD-03): „readFileB64“ (beliebige Datei im Cache lesen) entfernt – die Oberfläche hat sie nie aufgerufen
            case "clearCache": {
                File[] fs = new File(getCacheDir(), "imp").listFiles();
                if (fs != null) for (File f : fs) f.delete();
                return "true";
            }
            /* ---- 2.10.0: Sicherung der Foto- und Videodateien (MediaBackup / MediaZip) ---- */
            case "mediaStatus": return MediaBackup.status(this).toString();
            case "mediaFolder": {                      // {pick:true}: Ordner wählen (SAF-Baum, dauerhaft); sonst den gemerkten melden
                if (!a.optBoolean("pick")) return MediaBackup.folder(this).toString();
                pending.put(REQ_BTREE, id);
                runOnUiThread(() -> {
                    try {
                        startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION), REQ_BTREE);
                    } catch (Exception e) { pending.remove(REQ_BTREE); reply(id, false, "Kein Ordner-Dialog"); }
                });
                return null;
            }
            case "mediaBackup": return new JSONObject().put("started", MediaBackup.startBackup(this, a.optString("tree"), appVersion())).toString();
            case "mediaPickZips": {
                pending.put(REQ_MZIP, id);
                runOnUiThread(() -> {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                    i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/zip", "application/x-zip-compressed", "application/octet-stream"});
                    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    try { startActivityForResult(i, REQ_MZIP); } catch (Exception e) { pending.remove(REQ_MZIP); reply(id, false, "Kein Dateiauswahl-Dialog"); }
                });
                return null;
            }
            case "mediaRestore": {
                JSONArray ua = a.getJSONArray("uris");
                ArrayList<Uri> l = new ArrayList<>();
                for (int i = 0; i < ua.length(); i++) { if (!PfadRegeln.quellAdresseOk(ua.getString(i))) throw new Exception("Adresse nicht erlaubt"); l.add(Uri.parse(ua.getString(i))); }      // 2.58.1: nur content:
                if (l.isEmpty()) throw new Exception("Keine Datei gewählt");
                return new JSONObject().put("started", MediaBackup.startRestore(this, l)).toString();
            }
            case "mediaJob": return MediaBackup.job().toString();
            case "mediaCancel": MediaBackup.cancel(); return "true";
            case "autoBackup": {                       // .mtl der Oberfläche in den Sicherungsordner; die neuesten keep automatischen bleiben
                byte[] d = android.util.Base64.decode(a.getString("b64"), android.util.Base64.DEFAULT);
                return MediaBackup.autoSave(this, a.getString("name"), d, a.optInt("keep", 5)).toString();
            }
            /* ---- 2.11.0: Offline-Karten (TileDownload / TilePlan) ---- */
            case "tilesList": return TileDownload.list(this).toString();
            case "tilesStart": return TileDownload.start(this, a, appVersion()).toString();
            case "tilesJob": return TileDownload.job().toString();
            case "tilesCancel": TileDownload.cancel(); return "true";
            case "tilesDelete": return TileDownload.delete(this, a.getString("id")).toString();
            case "storage": {                          // 2.9.0: Fotos und Videos getrennt (bytes = zusammen, wie bisher); vids: Größe je Video
                long ph = 0, vb = 0;
                int np = 0, nv = 0;
                JSONObject vids = new JSONObject();
                File[] fs = Photos.dir(this).listFiles();
                if (fs != null) for (File f : fs) {
                    String nm = f.getName();
                    if (nm.endsWith(".mp4")) { nv++; vb += f.length(); vids.put(nm.substring(0, nm.length() - 4), f.length()); }
                    else { np++; ph += f.length(); }
                }
                return new JSONObject().put("photos", np).put("photoBytes", ph).put("videos", nv).put("videoBytes", vb).put("bytes", ph + vb).put("vids", vids).toString();
            }
            /* ---- 2.17.0: 3D-Flug als Video (FlugVideo / VideoExportPlan) ---- */
            case "flugVideoInfo": return FlugVideo.info(this).toString();
            case "flugVideoStart": return FlugVideo.start(this, a).toString();
            case "flugVideoFrame": return FlugVideo.frame(a).toString();
            case "flugVideoFinish": return FlugVideo.finish(this).toString();
            case "flugVideoCancel": FlugVideo.cancel(this, a.optString("tmp")); return "true";
            case "flugVideoSave": return FlugVideo.saveMuxed(this, a).toString();
            case "flugVideoDienst": {                  // Vordergrund-Dienst mit Wake-Lock und „Bild N von M“; Bildschirm an, solange der Export läuft
                final boolean an = a.optBoolean("an");
                String tx = a.optString("text", "");
                if (a.optBoolean("neu")) ImportService.start(this, "3D-Strecke wird zum Video", tx, a.optInt("i"), a.optInt("n"));
                else if (an) ImportService.update(this, "3D-Strecke wird zum Video", tx, a.optInt("i"), a.optInt("n"));
                else ImportService.stop(this, null);
                runOnUiThread(() -> {
                    if (an) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                });
                return "true";
            }
            case "flugVideoShare": {                   // fertiges Flug-Video über das Teilen-Menü
                final File f = FlugVideo.result(this, a.getString("name"));
                if (f == null) throw new Exception("Video fehlt");
                runOnUiThread(() -> {
                    try {
                        Uri u = PhotoProvider.uriFor(f);
                        Intent i = new Intent(Intent.ACTION_SEND).setType("video/mp4").putExtra(Intent.EXTRA_STREAM, u);
                        i.setClipData(android.content.ClipData.newRawUri(f.getName(), u));
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(i, "Video senden mit …"));
                    } catch (Exception e) { AppLog.log("Flugvideo teilen: " + e); Toast.makeText(MainActivity.this, "Teilen nicht möglich", Toast.LENGTH_LONG).show(); }
                });
                return "true";
            }
            default: throw new Exception("unbekannt: " + m);
        }
    }

    /**
     * 2.9.0: Kopie eines aufgenommenen Videos in die Galerie (Movies/Tourentagebuch). Nur ab Android 10 (API 29): dort braucht das Einfügen
     * in MediaStore keine Berechtigung. Unter Android 10 wird übersprungen. Jede Kennung nur einmal (gemerkt in „gal_vids“). Fehler nur ins Protokoll.
     * 2.12.0: gemeinsam mit „Vorhandene Videos in die Galerie kopieren“ in VideoJob.
     */
    private void copyToGallery(File src, String vid, long ts) {
        try { VideoJob.copyToGallery(this, src, vid, ts); }
        catch (Exception e) { AppLog.log("Galerie-Kopie " + vid + ": " + e); }
    }

    /** Echter Vollbildmodus: Status- und Navigationsleiste weg, per Wischen kurz wieder sichtbar. Nur auf dem UI-Thread aufrufen. */
    @SuppressWarnings("deprecation")
    private void setFullscreen(boolean on) {
        try {
            android.view.Window w = getWindow();
            if (Build.VERSION.SDK_INT >= 28) {         // Kamera-Ausschnitt: Bild reicht bis zum Rand
                w.getAttributes().layoutInDisplayCutoutMode = on
                        ? android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                        : android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
                w.setAttributes(w.getAttributes());
            }
            if (Build.VERSION.SDK_INT >= 30) {
                w.setDecorFitsSystemWindows(!on);
                android.view.WindowInsetsController c = w.getInsetsController();
                if (c != null) {
                    if (on) {
                        c.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                        c.hide(android.view.WindowInsets.Type.systemBars());
                    } else c.show(android.view.WindowInsets.Type.systemBars());
                }
            }
            // Zusätzlich die klassischen Flags: greifen auch, wenn der neue Weg (je nach Android-Version/Hersteller) nichts bewirkt
            int fl = android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | android.view.View.SYSTEM_UI_FLAG_FULLSCREEN | android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
            w.getDecorView().setSystemUiVisibility(on ? fl : 0);
            if (raender != null) raender.vollbild(on);      // 2.61.0: Rand-zu-Rand – im Vollbild zählt der Kamera-Ausschnitt nicht als Rand
            if (on) w.addFlags(android.view.WindowManager.LayoutParams.FLAG_FULLSCREEN);
            else w.clearFlags(android.view.WindowManager.LayoutParams.FLAG_FULLSCREEN);
        } catch (Exception e) { AppLog.log("Vollbild: " + e); }
    }

    private void scanTree(Uri tree, String docId, long since, JSONArray out, int depth) {
        if (depth > 4 || out.length() > 3000) return;
        Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
        String[] proj = {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_LAST_MODIFIED};
        ArrayList<String> dirs = new ArrayList<>();
        try (Cursor c = getContentResolver().query(kids, proj, null, null, null)) {
            while (c != null && c.moveToNext()) {
                String mt = c.getString(2), nm = c.getString(1);
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mt)) { dirs.add(c.getString(0)); continue; }
                boolean img = (mt != null && mt.startsWith("image/")) || (nm != null && nm.toLowerCase().matches(".*\\.(jpe?g|png|heic|webp)"));
                boolean gpx = nm != null && nm.toLowerCase().matches(".*\\.(gpx|fit|tcx)");
                long lm = c.getLong(3);
                if ((img || gpx) && lm >= since) {
                    try {
                        out.put(new JSONObject().put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)).toString())
                                .put("name", nm).put("mtime", lm).put("kind", img ? "photo" : "track"));
                    } catch (Exception e) { /* überspringen */ }
                }
            }
        } catch (Exception e) { AppLog.log("Ordner: " + e); }
        for (String d : dirs) scanTree(tree, d, since, out, depth + 1);
    }

    /** Zählt Gesichter (0..4) im gespeicherten Foto: ganzes Bild und Ausschnitte (FaceScan, ab 2.28.1). "-1" bei jedem Fehler. */
    private String photoFaces(String id) { return FaceScan.count(this, id); }

    private String httpCall(JSONObject a) throws Exception {
        String url = a.getString("url");
        java.util.LinkedHashMap<String, String> hdr = new java.util.LinkedHashMap<>();
        JSONObject h = a.optJSONObject("headers");
        if (h != null) { java.util.Iterator<String> it = h.keys(); while (it.hasNext()) { String k = it.next(); hdr.put(k, h.getString(k)); } }
        String method = a.optString("method", "GET").toUpperCase();
        RequestBody body = null;
        if (a.has("bodyB64")) body = RequestBody.create(android.util.Base64.decode(a.getString("bodyB64"), android.util.Base64.DEFAULT), MediaType.parse(a.optString("contentType", "application/octet-stream")));
        else if (a.has("body")) body = RequestBody.create(a.getString("body").getBytes("UTF-8"), MediaType.parse(a.optString("contentType", "text/plain; charset=utf-8")));
        else if (!method.equals("GET") && !method.equals("HEAD")) body = RequestBody.create(new byte[0], null);
        // 2.52.1: Anfragen mit Zugangsdaten im Kopf (Cookie, apptoken, Authorization) folgen Weiterleitungen selbst: bei Wechsel des Ursprungs (Schema/Host/Port)
        // werden diese Kopfzeilen verworfen, sonst bekäme ein fremder Server das Token (OkHttp entfernt von selbst nur „Authorization“).
        final boolean noRedirect = a.optBoolean("noRedirect"), manuell = !noRedirect && HttpRegeln.hatGeheimes(hdr.keySet());
        OkHttpClient cl = (noRedirect || manuell) ? http.newBuilder().followRedirects(false).followSslRedirects(false).build() : http;
        int hops = 0;
        while (true) {
          Request.Builder rb = new Request.Builder().url(url);
          for (java.util.Map.Entry<String, String> e : hdr.entrySet()) rb.header(e.getKey(), e.getValue());
          rb.method(method, body);
          try (Response r = cl.newCall(rb.build()).execute()) {
            String ort = r.header("Location");
            if (manuell && HttpRegeln.istUmleitung(r.code()) && ort != null && hops < 10) {
                String next = HttpRegeln.aufloesen(url, ort);
                if (next != null) {
                    if (!HttpRegeln.gleicherUrsprung(url, next)) { java.util.Iterator<String> ki = hdr.keySet().iterator(); while (ki.hasNext()) if (HttpRegeln.geheim(ki.next())) ki.remove(); }
                    if (HttpRegeln.wirdGet(r.code()) && !method.equals("HEAD")) { method = "GET"; body = null; }
                    url = next; hops++;
                    continue;
                }
            }
            JSONObject o = new JSONObject().put("status", r.code());
            JSONObject hh = new JSONObject();
            for (String n : r.headers().names()) hh.put(n.toLowerCase(), r.header(n));
            o.put("headers", hh);
            byte[] data = r.body() == null ? new byte[0] : r.body().bytes();
            if (a.optBoolean("bin")) o.put("b64", android.util.Base64.encodeToString(data, android.util.Base64.NO_WRAP));
            else o.put("body", new String(data, "UTF-8"));
            return o.toString();
          }
        }
    }

    private String download(JSONObject a) throws Exception {
        String url = a.getString("url");
        java.util.LinkedHashMap<String, String> hdr = new java.util.LinkedHashMap<>();
        JSONObject h = a.optJSONObject("headers");
        if (h != null) { java.util.Iterator<String> it = h.keys(); while (it.hasNext()) { String k = it.next(); hdr.put(k, h.getString(k)); } }
        File dir = new File(getCacheDir(), "imp");
        dir.mkdirs();
        File f = new File(dir, System.nanoTime() + "_" + a.optString("name", "datei").replaceAll("[^A-Za-z0-9._-]", "_"));
        // 2.57.2: Weiterleitungen wie bei Native.http selbst verfolgen – bei Wechsel des Ursprungs (Schema/Host/Port) fallen Kopfzeilen mit Zugangsdaten weg (OkHttp entfernt von selbst nur „Authorization“)
        OkHttpClient cl = http.newBuilder().followRedirects(false).followSslRedirects(false).build();
        int hops = 0;
        while (true) {
            Request.Builder rb = new Request.Builder().url(url);
            for (java.util.Map.Entry<String, String> e : hdr.entrySet()) rb.header(e.getKey(), e.getValue());
            try (Response r = cl.newCall(rb.build()).execute()) {
                String ort = r.header("Location");
                if (HttpRegeln.istUmleitung(r.code()) && ort != null && hops < 10) {
                    String next = HttpRegeln.aufloesen(url, ort);
                    if (next != null) {
                        if (!HttpRegeln.gleicherUrsprung(url, next)) { java.util.Iterator<String> ki = hdr.keySet().iterator(); while (ki.hasNext()) if (HttpRegeln.geheim(ki.next())) ki.remove(); }
                        url = next; hops++;
                        continue;
                    }
                }
                if (!r.isSuccessful()) throw new Exception("HTTP " + r.code());
                try (InputStream in = r.body().byteStream(); OutputStream o = new FileOutputStream(f)) {
                    byte[] b = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(b)) > 0) o.write(b, 0, n);
                }
                break;
            }
        }
        return new JSONObject().put("name", f.getName()).put("path", f.getAbsolutePath()).put("url", "/cache/imp/" + f.getName()).put("size", f.length()).toString();
    }

    /** Speichert eine Datei im Download-Ordner des Handys (ohne Berechtigung über MediaStore). */
    /** Versionsname aus der installierten App (build.gradle: versionName). */
    private String appVersion() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
    }

    private byte[] readCacheRec(String n) throws Exception {
        String cn = PfadRegeln.cacheDateiName(n);
        if (cn == null) throw new Exception("Dateiname nicht erlaubt");
        File f = new File(new File(getCacheDir(), "rec"), cn);
        byte[] b = java.nio.file.Files.readAllBytes(f.toPath());
        f.delete();
        return b;
    }

    /**
     * 2.13.0: „Tour als Bild“ in die Galerie: Datei aus dem Zwischenspeicher (appendCache) nach Pictures/Tourentagebuch. Nur ab Android 10 (API 29),
     * dort braucht MediaStore keine Berechtigung (wie die Galerie-Kopie der Videos seit 2.9.0). Darunter: Fehler, die Oberfläche bietet nur Teilen an.
     */
    private String saveImage(JSONObject a) throws Exception {
        if (!PicturePlan.supported(Build.VERSION.SDK_INT)) throw new Exception("Erst ab Android 10 möglich – bitte „Teilen“ nutzen");
        String mime = PicturePlan.mime(a.optString("mime", "image/jpeg"));
        if (mime == null) throw new Exception("Dateityp nicht erlaubt");
        String name = PicturePlan.fileName(a.getString("name"), mime);
        byte[] data = readCacheRec(a.getString("name"));
        return JSONObject.quote(saveImageQ(data, name, mime));
    }

    @TargetApi(29)
    private String saveImageQ(byte[] data, String name, String mime) throws Exception {
        android.content.ContentResolver cr = getContentResolver();
        android.content.ContentValues v = new android.content.ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + PicturePlan.SUBDIR);
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri u = cr.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
        if (u == null) throw new Exception("Speichern nicht möglich");
        try {
            try (OutputStream o = cr.openOutputStream(u)) {
                if (o == null) throw new Exception("kein Ausgabestrom");
                o.write(data);
            }
            android.content.ContentValues fin = new android.content.ContentValues();
            fin.put(MediaStore.MediaColumns.IS_PENDING, 0);
            cr.update(u, fin, null, null);
        } catch (Exception e) {
            try { cr.delete(u, null, null); } catch (Exception e2) { /* egal */ }
            throw e;
        }
        return PicturePlan.shownPath(name);
    }

    private String saveFile(JSONObject a) throws Exception {
        String name = a.getString("name").replaceAll("[^A-Za-z0-9._ -]", "_");
        byte[] data = a.has("path") ? readCacheRec(a.getString("path")) : a.has("b64") ? android.util.Base64.decode(a.getString("b64"), android.util.Base64.DEFAULT) : a.optString("text").getBytes("UTF-8");
        String mt = a.optString("mime", "application/octet-stream");
        if (Build.VERSION.SDK_INT >= 29) {
            android.content.ContentValues v = new android.content.ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, name);
            v.put(MediaStore.Downloads.MIME_TYPE, mt);
            v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Tourentagebuch");
            Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (u == null) throw new Exception("Speichern nicht möglich");
            try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(data); }
            return JSONObject.quote("Download/Tourentagebuch/" + name);
        }
        File d = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Tourentagebuch");
        d.mkdirs();
        try (OutputStream o = new FileOutputStream(new File(d, name))) { o.write(data); }
        return JSONObject.quote("Download/Tourentagebuch/" + name);
    }
}
