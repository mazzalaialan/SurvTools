package ar.vikarg.survtools;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.UUID;

/**
 * Pulso con la app cerrada (prueba del dueño, 2026-12-03, con una JetBlack): al cerrar la app (deslizarla de «recientes») la parte web se
 * destruye y las lecturas de la banda se pierden, aunque el proceso sigue vivo por el servicio en primer plano que graba las posiciones.
 * Esto guarda las lecturas del lado nativo mientras se graba: su propia conexión con la banda (independiente de la web, así sobrevive a que
 * se cierre la app), una muestra cada 5 s en memoria, y la web las pide (`drain`) al volver y al terminar para juntarlas con las suyas.
 *
 * Solo el perfil estándar de frecuencia cardíaca (servicio 0x180D, dato 0x2A37). Con la app abierta las dos conexiones reciben lo mismo y la
 * web descarta lo repetido.
 */
@CapacitorPlugin(name = "HeartLog")
public class HeartLogPlugin extends Plugin {

    private static final UUID HR_SERVICE = UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb");
    private static final UUID HR_MEASUREMENT = UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb");
    private static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    /** Una muestra cada 5 s, como la web (src/modules/training/heart/hr.ts); con ahorro de batería, cada 10 s (SAVER_HEART_EVERY_S). */
    private static final long EVERY_MS = 5000;
    private static final long SAVER_EVERY_MS = 10000;
    /** Tope de muestras guardadas (5 s cada una: unas 14 horas). */
    private static final int MAX_SAMPLES = 10000;

    // Del proceso, no del plugin: el plugin se vuelve a crear con la web y la conexión tiene que seguir.
    private static final Object LOCK = new Object();
    private static BluetoothGatt gatt;
    private static String deviceId;
    private static boolean running;
    private static long lastAt;
    /** Ahorro de batería: conexión de bajo consumo y menos muestras. */
    private static boolean lowPower;
    private static final ArrayList<long[]> samples = new ArrayList<>();

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void start(PluginCall call) {
        String id = call.getString("deviceId");
        boolean saver = Boolean.TRUE.equals(call.getBoolean("lowPower", false));
        if (id == null || id.isEmpty()) {
            call.reject("Falta la banda");
            return;
        }
        synchronized (LOCK) {
            lowPower = saver;
            if (running && id.equals(deviceId)) {
                call.resolve();
                return;
            }
            closeGatt();
            samples.clear();
            lastAt = 0;
            try {
                BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
                BluetoothAdapter adapter = bm == null ? null : bm.getAdapter();
                if (adapter == null) {
                    call.reject("Sin Bluetooth");
                    return;
                }
                BluetoothDevice device = adapter.getRemoteDevice(id);
                Context app = getContext().getApplicationContext();
                // autoConnect: si la banda se aleja o se apaga, Android la vuelve a conectar sola cuando aparece.
                gatt = device.connectGatt(app, true, CALLBACK, BluetoothDevice.TRANSPORT_LE);
                deviceId = id;
                running = true;
            } catch (Exception e) {
                running = false;
                call.reject("No se pudo conectar: " + e.getMessage());
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        synchronized (LOCK) {
            closeGatt();
            samples.clear();
            running = false;
            deviceId = null;
        }
        call.resolve();
    }

    /** Las muestras guardadas ([ms, lpm, ms, lpm…]) y las borra. */
    @PluginMethod
    public void drain(PluginCall call) {
        JSArray out = new JSArray();
        synchronized (LOCK) {
            for (long[] s : samples) {
                out.put(s[0]);
                out.put(s[1]);
            }
            samples.clear();
        }
        JSObject ret = new JSObject();
        ret.put("samples", out);
        ret.put("running", running);
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    private static void closeGatt() {
        if (gatt != null) {
            try {
                gatt.disconnect();
                gatt.close();
            } catch (Exception ignored) {
                // Sin permiso o ya cerrada: no hay nada más que hacer.
            }
            gatt = null;
        }
    }

    /** Pulso de un dato 0x2A37, o -1 si no sirve (sin contacto o 0, como hace la JetBlack cuando no lee el corazón). */
    static int parse(byte[] v) {
        if (v == null || v.length < 2) return -1;
        int flags = v[0] & 0xff;
        boolean wide = (flags & 0x01) != 0;
        if (wide && v.length < 3) return -1;
        int bpm = wide ? ((v[1] & 0xff) | ((v[2] & 0xff) << 8)) : (v[1] & 0xff);
        boolean contactSupported = (flags & 0x04) != 0;
        boolean contact = (flags & 0x02) != 0;
        if (contactSupported && !contact) return -1;
        return bpm >= 25 && bpm <= 250 ? bpm : -1;
    }

    private static void onValue(byte[] v) {
        int bpm = parse(v);
        if (bpm < 0) return;
        long now = System.currentTimeMillis();
        synchronized (LOCK) {
            if (!running || now - lastAt < (lowPower ? SAVER_EVERY_MS : EVERY_MS)) return;
            lastAt = now;
            if (samples.size() >= MAX_SAMPLES) samples.remove(0);
            samples.add(new long[] { now, bpm });
        }
    }

    private static final BluetoothGattCallback CALLBACK = new BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(BluetoothGatt g, int status, int newState) {
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                // Con ahorro: la radio se despierta menos veces (el pulso llega igual, una vez por segundo).
                if (lowPower) g.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_LOW_POWER);
                g.discoverServices();
            }
            // Desconectada: con autoConnect, Android la reconecta sola cuando vuelve.
        }

        @SuppressLint("MissingPermission")
        @SuppressWarnings("deprecation")
        @Override
        public void onServicesDiscovered(BluetoothGatt g, int status) {
            BluetoothGattService service = g.getService(HR_SERVICE);
            if (service == null) return;
            BluetoothGattCharacteristic c = service.getCharacteristic(HR_MEASUREMENT);
            if (c == null) return;
            g.setCharacteristicNotification(c, true);
            BluetoothGattDescriptor d = c.getDescriptor(CCCD);
            if (d == null) return;
            if (Build.VERSION.SDK_INT >= 33) {
                g.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
            } else {
                d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                g.writeDescriptor(d);
            }
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] value) {
            if (HR_MEASUREMENT.equals(c.getUuid())) onValue(value);
        }

        @SuppressWarnings("deprecation")
        @Override
        public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
            // Android 12 o menos.
            if (Build.VERSION.SDK_INT < 33 && HR_MEASUREMENT.equals(c.getUuid())) onValue(c.getValue());
        }
    };
}
