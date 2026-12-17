package ar.vikarg.survtools;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import com.google.android.gms.location.ActivityRecognition;
import com.google.android.gms.location.ActivityTransition;
import com.google.android.gms.location.ActivityTransitionEvent;
import com.google.android.gms.location.ActivityTransitionRequest;
import com.google.android.gms.location.ActivityTransitionResult;
import com.google.android.gms.location.DetectedActivity;
import java.util.ArrayList;
import java.util.List;

/**
 * ¿Va en un vehículo? (modo grupo, pedido del dueño 2026-12-16). Usa las transiciones de actividad de los servicios de Google Play
 * (IN_VEHICLE al entrar y al salir): las entrega el sistema con la app cerrada y casi sin batería, con el mismo permiso que los pasos
 * (ACTIVITY_RECOGNITION). No distingue auto, micro ni tren. Sin permiso o sin servicios de Google no hace nada: el grupo sigue como antes.
 */
public class VehicleReceiver extends BroadcastReceiver {

    private static PendingIntent intent(Context c) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        return PendingIntent.getBroadcast(c, 0, new Intent(c, VehicleReceiver.class), flags);
    }

    static void start(Context c) {
        List<ActivityTransition> t = new ArrayList<>();
        for (int type : new int[] { ActivityTransition.ACTIVITY_TRANSITION_ENTER, ActivityTransition.ACTIVITY_TRANSITION_EXIT }) {
            t.add(new ActivityTransition.Builder().setActivityType(DetectedActivity.IN_VEHICLE).setActivityTransition(type).build());
        }
        try {
            ActivityRecognition.getClient(c).requestActivityTransitionUpdates(new ActivityTransitionRequest(t), intent(c));
        } catch (SecurityException | IllegalStateException ignored) {
            // sin permiso de actividad física (se pide con los pasos o con los avisos de llegada)
        }
    }

    static void stop(Context c) {
        try {
            ActivityRecognition.getClient(c).removeActivityTransitionUpdates(intent(c));
        } catch (SecurityException | IllegalStateException ignored) {
        }
    }

    @Override
    public void onReceive(Context c, Intent i) {
        if (!ActivityTransitionResult.hasResult(i)) return;
        ActivityTransitionResult r = ActivityTransitionResult.extractResult(i);
        if (r == null) return;
        List<ActivityTransitionEvent> events = r.getTransitionEvents();
        if (events.isEmpty()) return;
        // Vale la última (pueden llegar varias juntas).
        ActivityTransitionEvent last = events.get(events.size() - 1);
        GroupLinkService.onVehicle(last.getTransitionType() == ActivityTransition.ACTIVITY_TRANSITION_ENTER);
    }
}
