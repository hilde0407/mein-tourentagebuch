package de.tourentagebuch.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import java.util.Locale;

/** Vordergrunddienst: hält die GPS-Aufzeichnung am Laufen, auch bei ausgeschaltetem Bildschirm. */
public class RecorderService extends Service implements LocationListener {
    public static final String ACT_START = "de.tourentagebuch.app.START";
    public static final String ACT_PAUSE = "de.tourentagebuch.app.PAUSE";
    public static final String ACT_RESUME = "de.tourentagebuch.app.RESUME";
    public static final String ACT_STOP = "de.tourentagebuch.app.STOP";
    /** 2.69.0: Antworten auf die Tempo-Frage (Aktionen der Benachrichtigung). */
    public static final String ACT_TEMPO_ENDE = "de.tourentagebuch.app.TEMPO_ENDE";
    public static final String ACT_TEMPO_WEITER = "de.tourentagebuch.app.TEMPO_WEITER";
    public static final String ACT_TEMPO_SPAETER = "de.tourentagebuch.app.TEMPO_SPAETER";
    private static final String CHANNEL = "rec";
    private static final String CHANNEL_TEMPO = "tempo";
    private static final int NID = 42;
    private static final int NID_TEMPO = 43, NID_TEMPO_ENDE = 44;

    /** 2.12.0: hört dieser Prozess gerade auf GPS (Dienst läuft und Standort-Abfrage ist an)? Grundlage für „unterbrochen“. */
    static volatile boolean alive = false;
    /** 2.12.0: gibt es in diesem Prozess gerade eine Instanz des Dienstes (auch ohne Standort-Abfrage)? */
    static volatile boolean running = false;

    private LocationManager lm;
    private PowerManager.WakeLock wl;
    private long lastNotify = 0;
    private boolean listening = false;
    private boolean tempoZeigt = false;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Recorder r = Recorder.get(this);
        String a = intent == null ? null : intent.getAction();
        if (a == null) {                                      // vom System nach einem Beenden des Prozesses neu gestartet
            if (Recorder.RECORDING.equals(r.state())) {
                r.resumeAfterKill();
                foreground(r);
                listen(r);
            } else {
                stopSelf();
            }
            return START_STICKY;
        }
        if (ACT_TEMPO_ENDE.equals(a) || ACT_TEMPO_WEITER.equals(a) || ACT_TEMPO_SPAETER.equals(a)) {      // 2.69.0: Antwort aus der Benachrichtigung
            tempoAntwort(r, a);
            if (!listening) stopSelf();      // der Dienst lief nicht (Prozess war beendet): nach der Antwort nicht als Dienst ohne Aufgabe stehen lassen
            return START_STICKY;
        }
        if (ACT_START.equals(a)) Navi.reset(this);            // Fortschritt auf der Strecke von vorn
        if (ACT_STOP.equals(a)) Navi.clear(this);             // die Strecke gilt nur für diese Aufzeichnung
        if (ACT_START.equals(a) || ACT_RESUME.equals(a)) {
            foreground(r);
            listen(r);
        } else if (ACT_PAUSE.equals(a) || ACT_STOP.equals(a)) {
            unlisten();
            tempoWeg();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
        }
        return START_STICKY;
    }

    private void foreground(Recorder r) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        NotificationChannel ch = new NotificationChannel(CHANNEL, getString(R.string.rec_channel), NotificationManager.IMPORTANCE_LOW);
        nm.createNotificationChannel(ch);
        Notification n = build(r);
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(NID, n);
        } catch (RuntimeException e) {                         // z. B. fehlende Standort-Berechtigung
            AppLog.log("Vordergrunddienst konnte nicht starten: " + e);
            stopSelf();
        }
    }

    private PendingIntent tempoAktion(String action, int code) {
        Intent i = new Intent(this, RecorderService.class).setAction(action);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** 2.69.0: Frage „Du bewegst dich schnell – Aufzeichnung beenden?“ als Benachrichtigung mit drei Aktionen (auch bei gesperrtem Bildschirm). */
    private void tempoFrageZeigen() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL_TEMPO, getString(R.string.tempo_channel), NotificationManager.IMPORTANCE_HIGH));
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, CHANNEL_TEMPO)
                .setSmallIcon(R.drawable.ic_stat_rec)
                .setContentTitle(getString(R.string.tempo_title))
                .setContentText(getString(R.string.tempo_text))
                .setContentIntent(pi)
                .setOnlyAlertOnce(true)
                .addAction(new Notification.Action.Builder((Icon) null, getString(R.string.tempo_ende), tempoAktion(ACT_TEMPO_ENDE, 11)).build())
                .addAction(new Notification.Action.Builder((Icon) null, getString(R.string.tempo_weiter), tempoAktion(ACT_TEMPO_WEITER, 12)).build())
                .addAction(new Notification.Action.Builder((Icon) null, getString(R.string.tempo_spaeter), tempoAktion(ACT_TEMPO_SPAETER, 13)).build())
                .build();
        nm.notify(NID_TEMPO, n);
        tempoZeigt = true;
    }

    private void tempoWeg() {
        if (!tempoZeigt) return;
        tempoZeigt = false;
        ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).cancel(NID_TEMPO);
    }

    private void tempoAntwort(Recorder r, String a) {
        tempoWeg();
        ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).cancel(NID_TEMPO);      // auch eine Benachrichtigung aus einem früheren Prozess
        if (!Recorder.RECORDING.equals(r.state())) return;      // schon beendet oder pausiert: nichts mehr zu tun
        if (ACT_TEMPO_ENDE.equals(a)) {
            r.tempoAntwort("ende");
            r.stop(null);      // wie der normale Beenden-Weg; gespeichert wird beim nächsten Öffnen der App (Hinweis „Aufzeichnung noch nicht gespeichert“)
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel(CHANNEL_TEMPO, getString(R.string.tempo_channel), NotificationManager.IMPORTANCE_HIGH));
            Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            nm.notify(NID_TEMPO_ENDE, new Notification.Builder(this, CHANNEL_TEMPO).setSmallIcon(R.drawable.ic_stat_rec)
                    .setContentTitle(getString(R.string.tempo_beendet_title)).setContentText(getString(R.string.tempo_beendet_text))
                    .setContentIntent(pi).setAutoCancel(true).build());
        } else {
            r.tempoAntwort(ACT_TEMPO_SPAETER.equals(a) ? "spaeter" : "weiter");
        }
    }

    private Notification build(Recorder r) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        double km = r.store().distanceM() / 1000.0;
        long s = r.store().activeMs() / 1000;
        String txt = String.format(Locale.GERMANY, "%.2f km · %d:%02d h", km, s / 3600, (s % 3600) / 60);
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_rec)
                .setContentTitle(getString(R.string.rec_title))
                .setContentText(txt)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(pi)
                .build();
    }

    private void listen(Recorder r) {
        if (listening) return;
        lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        try {
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, r.minTimeMs(), r.minDistM(), this, Looper.getMainLooper());
            listening = true;
            alive = true;
        } catch (SecurityException e) {
            AppLog.log("Keine Standort-Berechtigung");
            stopSelf();
            return;
        } catch (IllegalArgumentException e) {
            stopSelf();
            return;
        }
        if (wl == null) {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Tourentagebuch:rec");
            wl.acquire(12L * 60 * 60 * 1000);
        }
    }

    private void unlisten() {
        if (lm != null && listening) {
            try { lm.removeUpdates(this); } catch (SecurityException e) { /* nichts zu tun */ }
        }
        listening = false;
        alive = false;
        if (wl != null && wl.isHeld()) wl.release();
        wl = null;
    }

    @Override
    public void onDestroy() {
        unlisten();
        running = false;
        Navi.shutdown();
        super.onDestroy();
    }

    @Override
    public void onLocationChanged(Location l) {
        Recorder r = Recorder.get(this);
        r.onLocation(l);
        if (r.tempoNeu()) tempoFrageZeigen();      // 2.69.0: neue Frage (höchstens einmal je Fahrt, siehe TempoWache)
        else if (tempoZeigt && !r.tempoFrage()) tempoWeg();      // in der App beantwortet oder wieder langsam: Benachrichtigung zurücknehmen
        if (Recorder.RECORDING.equals(r.state())) Navi.onFix(this, l);
        long now = System.currentTimeMillis();
        if (now - lastNotify > 30000) {      // 2.68.1: Anzeige nur in Minuten – alle 30 s genügt
            lastNotify = now;
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            nm.notify(NID, build(r));
        }
    }

    @Override
    public void onStatusChanged(String provider, int status, Bundle extras) { }

    @Override
    public void onProviderEnabled(String provider) { AppLog.log("GPS eingeschaltet"); }

    @Override
    public void onProviderDisabled(String provider) { AppLog.log("GPS ausgeschaltet"); }
}
