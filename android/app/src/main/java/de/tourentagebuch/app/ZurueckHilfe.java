package de.tourentagebuch.app;

import android.app.Activity;
import android.os.Build;
import android.window.OnBackInvokedDispatcher;

/**
 * 2.59.0: Zurück-Rückruf. Ab targetSdk 36 ruft Android onBackPressed() nicht mehr auf (Vorhersage-Zurück ist Standard). Diese Hilfe trägt ab Android 13
 * einen Rückruf ein, der die bisherige onBackPressed()-Behandlung der Activity aufruft; bis Android 12 gilt unverändert die Zurück-Taste.
 * Der Rückruf bleibt immer eingetragen (die Entscheidung fällt teils erst in der Seite, siehe MainActivity.onBackPressed): dafür gibt es hier
 * keine Systemanimation „zurück zum Startbildschirm“, die Activity beendet sich wie bisher über super.onBackPressed().
 */
final class ZurueckHilfe {
    private ZurueckHilfe() { }

    @SuppressWarnings("deprecation")
    static void an(final Activity a) {
        if (Build.VERSION.SDK_INT < 33) return;
        try {
            a.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, () -> a.onBackPressed());
        } catch (Exception e) { AppLog.log("Zurück-Rückruf: " + e); }
    }
}
