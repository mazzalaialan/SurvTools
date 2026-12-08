package ar.vikarg.survtools;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Resumen del día (ver DailySummary): la alarma de la hora elegida lo despierta para leer los pasos y avisar, y deja la del día siguiente.
 * A la medianoche anota el punto de partida del contador de pasos del teléfono (respaldo). Al reiniciar el teléfono, al actualizar la app o al cambiar la hora o la zona horaria, Android borra o corre las alarmas: se vuelve a programar.
 */
public class DailySummaryReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        if (DailySummary.ACTION_BASELINE.equals(intent.getAction())) {
            DailySummary.schedule(c);
            PendingResult pending = goAsync();
            DailySummary.baseline(c, pending::finish);
            return;
        }
        if (!DailySummary.ACTION_FIRE.equals(intent.getAction())) {
            DailySummary.schedule(c);
            return;
        }
        boolean test = intent.getBooleanExtra("test", false);
        if (!test) DailySummary.schedule(c);
        // La lectura de Health Connect es asincrónica: goAsync mantiene vivo el receptor hasta que termina (Android da unos 10 s).
        PendingResult pending = goAsync();
        DailySummary.run(c, test, pending::finish);
    }
}
