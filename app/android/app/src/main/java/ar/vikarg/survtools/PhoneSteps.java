package ar.vikarg.survtools;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.LongConsumer;

/**
 * Respaldo del resumen del día (etapa 2): los pasos del día con el contador del propio teléfono (Sensor.TYPE_STEP_COUNTER), para cuando
 * Health Connect no está, no deja leer o no tiene nada (reloj sin sincronizar). El sensor da el total desde que se prendió el teléfono: se
 * anota cuánto marcaba al empezar el día (alarma de la medianoche, o al prender el resumen) y a la hora del resumen se resta.
 *
 * Límites: solo cuenta lo que caminó el teléfono (no el reloj), y si el teléfono se reinició en el día se pierde lo de antes del reinicio
 * (el contador vuelve a cero y se cuenta desde ahí). Pide el permiso de «Actividad física» (lo pide la app al prender el resumen).
 */
final class PhoneSteps {

    /** Cuánto se espera la primera lectura del sensor (al empezar a escucharlo entrega el valor actual). */
    private static final long TIMEOUT_MS = 5000;

    private PhoneSteps() {}

    static boolean usable(Context c) {
        SensorManager sm = c.getSystemService(SensorManager.class);
        if (sm == null || sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) == null) return false;
        return Build.VERSION.SDK_INT < 29 || c.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED;
    }

    /** Lee el valor actual del contador (pasos desde que se prendió el teléfono) y se lo da a `done`; -1 si no hay sensor, permiso o lectura. */
    static void read(Context c, LongConsumer done) {
        if (!usable(c)) {
            done.accept(-1);
            return;
        }
        SensorManager sm = c.getSystemService(SensorManager.class);
        Sensor s = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        HandlerThread thread = new HandlerThread("phone-steps");
        thread.start();
        Handler h = new Handler(thread.getLooper());
        AtomicBoolean finished = new AtomicBoolean(false);
        SensorEventListener[] holder = new SensorEventListener[1];
        Runnable[] end = new Runnable[1];
        holder[0] = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent e) {
                long v = (long) e.values[0];
                if (finished.compareAndSet(false, true)) {
                    sm.unregisterListener(this);
                    thread.quitSafely();
                    done.accept(v);
                }
            }

            @Override
            public void onAccuracyChanged(Sensor sensor, int accuracy) {}
        };
        end[0] = () -> {
            if (finished.compareAndSet(false, true)) {
                sm.unregisterListener(holder[0]);
                thread.quitSafely();
                done.accept(-1);
            }
        };
        if (!sm.registerListener(holder[0], s, SensorManager.SENSOR_DELAY_NORMAL, 0, h)) {
            end[0].run();
            return;
        }
        h.postDelayed(end[0], TIMEOUT_MS);
    }

    static String today() {
        return LocalDate.now(ZoneId.systemDefault()).toString();
    }

    /** Anota el valor del contador como punto de partida de hoy (si se leyó). */
    static void saveBase(SharedPreferences p, long value) {
        if (value >= 0) p.edit().putString("baseDay", today()).putLong("baseValue", value).apply();
    }

    /** Toma el punto de partida de hoy si todavía no hay uno (al prender el resumen: cuenta desde ahí el primer día). */
    static void ensureBase(Context c, SharedPreferences p) {
        if (today().equals(p.getString("baseDay", null))) return;
        read(c, v -> saveBase(p, v));
    }

    /**
     * Pasos de hoy según el contador: `value` menos el punto de partida de `baseDay`. Si el valor bajó, el teléfono se reinició: se cuenta
     * desde el reinicio. -1 si no hay lectura o el punto de partida no es de hoy.
     */
    static long stepsToday(String today, String baseDay, long baseValue, long value) {
        if (value < 0 || baseDay == null || !baseDay.equals(today)) return -1;
        return value >= baseValue ? value - baseValue : value;
    }

    /**
     * Qué número va al resumen: Health Connect si dio algo (junta reloj y teléfono); si falló o dio 0 (reloj sin sincronizar), el contador
     * del teléfono. Devuelve {pasos, 1 si salió del teléfono}; pasos -1 si no hay ninguno.
     */
    static long[] choose(long health, long phone) {
        if (health > 0) return new long[] { health, 0 };
        if (phone > 0 || (health < 0 && phone == 0)) return new long[] { phone, 1 };
        return new long[] { health, 0 };
    }
}
