package de.tourentagebuch.app;

import android.content.Context;

import androidx.mediarouter.app.MediaRouteChooserDialog;
import androidx.mediarouter.media.MediaRouter;

import com.google.android.gms.cast.CastDevice;

import java.util.List;

/**
 * 2.36.2 Geräteauswahl ohne reine Lautsprecher: blendet Geräte ohne Bildschirm (Nest, Google Home, Audio-Gruppen) aus.
 * Die Methode onFilterRoutes ist absichtlich ohne @Override geschrieben: Gibt es sie in der verwendeten mediarouter-Version nicht, übersetzt die Klasse trotzdem
 * (dann greift nur die zweite Sicherung in CastBridge.verbunden: Sitzung sofort beenden, Fehler „kein-bildschirm“).
 */
public class CastGeraeteDialog extends MediaRouteChooserDialog {
    public CastGeraeteDialog(Context context) { super(context); }

    public void onFilterRoutes(List<MediaRouter.RouteInfo> routes) {
        try {
            for (int i = routes.size(); i-- > 0; ) if (!zeigen(routes.get(i))) routes.remove(i);
        } catch (Throwable t) { /* Liste unverändert lassen */ }
    }

    static boolean zeigen(MediaRouter.RouteInfo route) {
        try {
            CastDevice d = CastDevice.getFromBundle(route.getExtras());
            return CastRegeln.zeigeGeraet(d != null, d != null && d.hasCapability(CastDevice.CAPABILITY_VIDEO_OUT));
        } catch (Throwable t) { return true; }
    }
}
