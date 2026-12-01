package de.tourentagebuch.app;

import android.content.Context;

import androidx.mediarouter.app.MediaRouteChooserDialog;
import androidx.mediarouter.media.MediaRouter;

import com.google.android.gms.cast.CastDevice;

import java.util.List;

/**
 * 2.36.2 Geräteauswahl ohne reine Lautsprecher: blendet Geräte ohne Bildschirm (Nest, Google Home, Audio-Gruppen) aus.
 * 2.36.3: zusätzlich nie das Gerät selbst („Telefon“) und nichts ohne lesbare Cast-Angaben; bliebe die Liste leer, gilt der Rückfall (CastRegeln.behalten).
 * Die Methode onFilterRoutes ist absichtlich ohne @Override geschrieben: Gibt es sie in der verwendeten mediarouter-Version nicht, übersetzt die Klasse trotzdem
 * (dann greift nur die zweite Sicherung in CastBridge.verbunden: Sitzung sofort beenden, Fehler „kein-bildschirm“).
 */
public class CastGeraeteDialog extends MediaRouteChooserDialog {
    public CastGeraeteDialog(Context context) { super(context); }

    public void onFilterRoutes(List<MediaRouter.RouteInfo> routes) {
        try {
            int n = routes.size();
            boolean[] standard = new boolean[n], bekannt = new boolean[n], bildschirm = new boolean[n];
            for (int i = 0; i < n; i++) {
                MediaRouter.RouteInfo r = routes.get(i);
                standard[i] = r.isDefault();                       // 2.36.3: das Gerät selbst („Telefon“) nie
                CastDevice d = null;
                try { d = CastDevice.getFromBundle(r.getExtras()); } catch (Throwable t) { /* unbekannt */ }
                bekannt[i] = d != null;
                bildschirm[i] = d != null && d.hasCapability(CastDevice.CAPABILITY_VIDEO_OUT);
            }
            boolean[] bleibt = CastRegeln.behalten(standard, bekannt, bildschirm);
            for (int i = n; i-- > 0; ) if (!bleibt[i]) routes.remove(i);
        } catch (Throwable t) { /* Liste unverändert lassen */ }
    }
}
