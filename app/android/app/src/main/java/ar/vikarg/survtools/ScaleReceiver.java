package ar.vikarg.survtools;

import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanResult;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.util.ArrayList;

/**
 * Balanza (etapa 2): recibe los anuncios que junta el escaneo de {@link ScaleWatch} (también con la app cerrada) y vuelve a pedir el
 * escaneo al reiniciar el teléfono o al actualizar la app, que lo cortan.
 */
public class ScaleReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        String action = intent.getAction();
        if (ScaleWatch.ACTION_RESULT.equals(action)) {
            ArrayList<ScanResult> list = intent.getParcelableArrayListExtra(BluetoothLeScanner.EXTRA_LIST_SCAN_RESULT);
            if (list != null) for (ScanResult r : list) ScaleWatch.onResult(c, r);
            return;
        }
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) ScaleWatch.start(c);
    }
}
