package ar.vikarg.survtools;

import android.Manifest;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Pasos mientras se graba un recorrido (pedido del dueño, 2026-12-04): el contador de pasos por hardware del teléfono
 * (Sensor.TYPE_STEP_COUNTER), que cuenta solo, con la pantalla apagada y gastando muy poco. Lo lee el lado nativo, como el pulso
 * (HeartLogPlugin): sigue contando con la app cerrada mientras el proceso vive por el servicio en primer plano de la grabación.
 *
 * El sensor da el total desde que se prendió el teléfono: acá se suma lo que avanza entre una lectura y la siguiente (si el número baja, el
 * teléfono se reinició y se toma como nuevo punto de partida). Sin agrupar lecturas (maxReportLatency 0): con la pantalla apagada Android
 * puede no entregarlas hasta que se despierta, pero como el valor es acumulado, la siguiente trae todo y no se pierde nada. Lo único que no
 * se cuenta son los pasos entre que se empieza a escuchar y la primera lectura.
 *
 * La web pide lo nuevo con `drain` (devuelve los pasos desde el último pedido): así no se cuentan dos veces si la parte web se vuelve a
 * crear con el proceso vivo.
 */
@CapacitorPlugin(
    name = "StepLog",
    permissions = { @Permission(alias = "activity", strings = { Manifest.permission.ACTIVITY_RECOGNITION }) }
)
public class StepLogPlugin extends Plugin {

    // Del proceso, no del plugin: el plugin se vuelve a crear con la web y el conteo tiene que seguir.
    private static final Object LOCK = new Object();
    private static SensorManager manager;
    private static boolean running;
    /** Último valor del sensor (acumulado desde que se prendió el teléfono), o -1 antes de la primera lectura. */
    private static long base = -1;
    /** Pasos contados desde el último `start` con `reset`. */
    private static long total;
    /** Cuántos de esos ya se entregaron a la web. */
    private static long drained;

    /** Desde Android 10 el contador de pasos pide el permiso de «Actividad física»; antes no hacía falta. */
    private boolean granted() {
        return Build.VERSION.SDK_INT < 29 || getPermissionState("activity") == PermissionState.GRANTED;
    }

    private static Sensor sensor(Context c) {
        SensorManager sm = (SensorManager) c.getSystemService(Context.SENSOR_SERVICE);
        return sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", sensor(getContext()) != null);
        String permission = Build.VERSION.SDK_INT < 29 ? "granted" : getPermissionState("activity").toString().toLowerCase();
        ret.put("permission", permission);
        ret.put("running", running);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (granted()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("activity", call, "permissionDone");
    }

    @PermissionCallback
    private void permissionDone(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", granted());
        call.resolve(ret);
    }

    @PluginMethod
    public void start(PluginCall call) {
        boolean reset = Boolean.TRUE.equals(call.getBoolean("reset", false));
        Context app = getContext().getApplicationContext();
        Sensor s = sensor(app);
        if (s == null) {
            call.reject("Este teléfono no tiene contador de pasos");
            return;
        }
        if (!granted()) {
            call.reject("Falta el permiso de actividad física");
            return;
        }
        synchronized (LOCK) {
            if (reset) {
                total = 0;
                drained = 0;
            }
            if (!running) {
                manager = (SensorManager) app.getSystemService(Context.SENSOR_SERVICE);
                base = -1;
                running = manager.registerListener(LISTENER, s, SensorManager.SENSOR_DELAY_NORMAL, 0);
            }
            if (!running) {
                call.reject("No se pudo escuchar el contador de pasos");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        synchronized (LOCK) {
            if (manager != null) manager.unregisterListener(LISTENER);
            running = false;
            base = -1;
        }
        call.resolve();
    }

    /** Los pasos desde el último pedido (y los da por entregados). */
    @PluginMethod
    public void drain(PluginCall call) {
        JSObject ret = new JSObject();
        synchronized (LOCK) {
            ret.put("steps", total - drained);
            drained = total;
            ret.put("running", running);
        }
        call.resolve(ret);
    }

    /** Suma lo que avanzó el sensor desde la lectura anterior; si el valor bajó (el teléfono se reinició), arranca de nuevo desde ahí. */
    static long[] advance(long previous, long value) {
        if (previous < 0 || value < previous) return new long[] { value, 0 };
        return new long[] { value, value - previous };
    }

    private static final SensorEventListener LISTENER = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent event) {
            long value = (long) event.values[0];
            synchronized (LOCK) {
                long[] next = advance(base, value);
                base = next[0];
                total += next[1];
            }
        }

        @Override
        public void onAccuracyChanged(Sensor sensor, int accuracy) {}
    };
}
