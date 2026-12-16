package ar.vikarg.survtools;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import androidx.annotation.NonNull;
import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.AdvertisingOptions;
import com.google.android.gms.nearby.connection.BandwidthInfo;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;
import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import org.json.JSONObject;

/**
 * Celular a celular, etapa 0 (docs/investigaciones/celular-a-celular.md §6): prueba de campo de Nearby Connections. No es la función final:
 * mide alcance, reconexión, batería y si sigue andando con la pantalla apagada o la app cerrada.
 *
 * Cada teléfono anuncia y busca (P2P_CLUSTER), se conecta solo con los otros que corren la prueba y cada 10 s les manda un «ping» con su
 * posición GPS; el otro contesta un «pong» (tiempo de ida y vuelta) y anota la distancia entre los dos. Todo va a un registro CSV en el
 * teléfono (nearby-prueba.csv) que la pantalla de prueba resume y deja compartir.
 *
 * Vive en el proceso (estático), no en la parte web: lo maneja NearbyProbeService, que sigue con la app cerrada.
 */
final class NearbyProbe {

    static final String SERVICE_ID = "ar.vikarg.survtools.prueba";
    static final String LOG_FILE = "nearby-prueba.csv";
    static final String HEADER = "ms,hora,evento,par,dist_m,rtt_ms,bateria,pantalla,doze,conectados,detalle";
    private static final long TICK_MS = 10_000;
    /** Estado general (batería, pantalla, Doze, GPS) cada minuto. */
    private static final long STATE_EVERY_MS = 60_000;
    /** En «ráfagas»: busca 30 s cada 3 min, salvo que no haya nadie conectado (entonces busca siempre). */
    private static final long BURST_ON_MS = 30_000;
    private static final long BURST_EVERY_MS = 180_000;
    /** Si el que tenía que pedir la conexión no la pidió en este tiempo, la pide el otro. */
    private static final long FALLBACK_REQUEST_MS = 30_000;
    /** Una posición más vieja que esto no sirve para medir la distancia. */
    private static final long FIX_MAX_AGE_MS = 60_000;

    static final class Config {
        String name;
        boolean discoverAlways = true;
        boolean lowPower = false;
        boolean wakeLock = false;
    }

    static final class Peer {
        final String endpointId;
        String name;
        long foundAt;
        boolean pending;
        boolean connected;
        long connectedAt;
        long lastRxAt;
        double lastDist = -1;
        long lastRtt = -1;
        String quality = "";

        Peer(String endpointId) {
            this.endpointId = endpointId;
        }
    }

    private static final Object LOCK = new Object();
    private static Context app;
    private static ConnectionsClient client;
    private static Config config;
    private static Handler handler;
    private static boolean running;
    private static boolean discovering;
    private static long discoveryStartedAt;
    private static long lastBurstAt;
    private static long lastStateAt;
    private static int seq;
    private static Location fix;
    private static PowerManager.WakeLock wake;
    private static final Map<String, Peer> peers = new HashMap<>();
    /** Por nombre: cuándo se cortó, para medir cuánto tarda en volver a conectarse. */
    private static final Map<String, Long> lostAt = new HashMap<>();
    /** Las últimas líneas, para la pantalla. */
    private static final ArrayList<String> recent = new ArrayList<>();
    private static Runnable onChange;

    private NearbyProbe() {}

    static boolean isRunning() {
        synchronized (LOCK) {
            return running;
        }
    }

    static void setOnChange(Runnable r) {
        onChange = r;
    }

    // ---------------------------------------------------------------- arranque y parada

    @SuppressLint("MissingPermission")
    /** restarted: Android volvió a crear el servicio (se anota como reinicio, no como una corrida nueva). */
    static void start(Context context, Config c, boolean restarted) {
        synchronized (LOCK) {
            if (running) return;
            app = context.getApplicationContext();
            config = c;
            client = Nearby.getConnectionsClient(app);
            handler = new Handler(Looper.getMainLooper());
            running = true;
            seq = 0;
            peers.clear();
            lostAt.clear();
            lastStateAt = 0;
            lastBurstAt = 0;
        }
        log(restarted ? "reinicio_servicio" : "inicio", "", -1, -1, "nombre=" + c.name + " buscar=" + (c.discoverAlways ? "siempre" : "rafagas") + " bajo_consumo=" + c.lowPower
                + " wakelock=" + c.wakeLock + " modelo=" + Build.MANUFACTURER + " " + Build.MODEL + " android=" + Build.VERSION.SDK_INT);
        if (c.wakeLock) {
            PowerManager pm = (PowerManager) app.getSystemService(Context.POWER_SERVICE);
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VikArg:pruebaGrupo");
            wake.acquire();
        }
        startLocation();
        startAdvertising();
        startDiscovery();
        handler.postDelayed(TICK, TICK_MS);
    }

    @SuppressLint("MissingPermission")
    static void stop() {
        synchronized (LOCK) {
            if (!running) return;
            running = false;
        }
        handler.removeCallbacks(TICK);
        try {
            client.stopAdvertising();
            client.stopDiscovery();
            client.stopAllEndpoints();
        } catch (Exception ignored) {
            // Ya parado.
        }
        discovering = false;
        LocationManager lm = (LocationManager) app.getSystemService(Context.LOCATION_SERVICE);
        if (lm != null) lm.removeUpdates(LOCATION);
        if (wake != null && wake.isHeld()) wake.release();
        wake = null;
        log("fin", "", -1, -1, "");
        synchronized (LOCK) {
            peers.clear();
        }
    }

    private static AdvertisingOptions advertisingOptions() {
        return new AdvertisingOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).setLowPower(config.lowPower).build();
    }

    private static DiscoveryOptions discoveryOptions() {
        return new DiscoveryOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).setLowPower(config.lowPower).build();
    }

    private static void startAdvertising() {
        client.startAdvertising(config.name, SERVICE_ID, LIFECYCLE, advertisingOptions())
                .addOnSuccessListener(v -> log("anunciando", "", -1, -1, ""))
                .addOnFailureListener(e -> log("error", "", -1, -1, "anunciar: " + e.getMessage()));
    }

    private static void startDiscovery() {
        if (discovering || !running) return;
        discovering = true;
        discoveryStartedAt = System.currentTimeMillis();
        lastBurstAt = discoveryStartedAt;
        client.startDiscovery(SERVICE_ID, DISCOVERY, discoveryOptions())
                .addOnSuccessListener(v -> log("buscando", "", -1, -1, ""))
                .addOnFailureListener(e -> {
                    discovering = false;
                    log("error", "", -1, -1, "buscar: " + e.getMessage());
                });
    }

    private static void stopDiscovery() {
        if (!discovering) return;
        client.stopDiscovery();
        discovering = false;
        log("busqueda_pausa", "", -1, -1, "");
    }

    // ---------------------------------------------------------------- ciclo de 10 s

    private static final Runnable TICK = new Runnable() {
        @Override
        public void run() {
            if (!running) return;
            long now = System.currentTimeMillis();
            try {
                tick(now);
            } catch (Exception e) {
                log("error", "", -1, -1, "ciclo: " + e.getMessage());
            }
            handler.postDelayed(this, TICK_MS);
        }
    };

    private static void tick(long now) {
        int connected = connectedCount();
        // Búsqueda: siempre, o en ráfagas cuando ya hay alguien conectado.
        if (config.discoverAlways || connected == 0) {
            startDiscovery();
        } else if (discovering && now - discoveryStartedAt >= BURST_ON_MS) {
            stopDiscovery();
        } else if (!discovering && now - lastBurstAt >= BURST_EVERY_MS) {
            startDiscovery();
        }
        ArrayList<Peer> list;
        synchronized (LOCK) {
            list = new ArrayList<>(peers.values());
        }
        for (Peer p : list) {
            if (p.connected) {
                sendPing(p, now);
            } else if (!p.pending && (shouldRequest(config.name, p.name) || now - p.foundAt >= FALLBACK_REQUEST_MS)) {
                request(p);
            }
        }
        if (now - lastStateAt >= STATE_EVERY_MS) {
            lastStateAt = now;
            String gps = fix == null ? "sin_gps" : "gps_hace_s=" + (now - fix.getTime()) / 1000 + " precision_m=" + Math.round(fix.getAccuracy());
            log("estado", "", -1, -1, gps + (charging() ? " cargando" : "") + (discovering ? " buscando" : ""));
        }
        changed();
    }

    /** Para que no pidan los dos a la vez: pide el de nombre menor (si son iguales, los dos). */
    static boolean shouldRequest(String mine, String theirs) {
        return mine.compareTo(theirs) <= 0;
    }

    private static void request(Peer p) {
        p.pending = true;
        log("conectando", p.name, -1, -1, "");
        client.requestConnection(config.name, p.endpointId, LIFECYCLE)
                .addOnFailureListener(e -> {
                    p.pending = false;
                    log("conexion_fallo", p.name, -1, -1, e.getMessage());
                });
    }

    private static void sendPing(Peer p, long now) {
        try {
            JSONObject o = new JSONObject();
            o.put("k", "ping");
            o.put("n", ++seq);
            o.put("t", now);
            if (fix != null && now - fix.getTime() < FIX_MAX_AGE_MS) {
                o.put("la", fix.getLatitude());
                o.put("lo", fix.getLongitude());
                o.put("ac", Math.round(fix.getAccuracy()));
            }
            o.put("b", battery());
            send(p, o);
        } catch (Exception e) {
            log("error", p.name, -1, -1, "ping: " + e.getMessage());
        }
    }

    private static void send(Peer p, JSONObject o) {
        client.sendPayload(p.endpointId, Payload.fromBytes(o.toString().getBytes(StandardCharsets.UTF_8)))
                .addOnFailureListener(e -> log("envio_fallo", p.name, p.lastDist, -1, e.getMessage()));
    }

    private static void onMessage(Peer p, byte[] bytes) {
        long now = System.currentTimeMillis();
        try {
            JSONObject o = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
            String kind = o.optString("k");
            double dist = -1;
            if (o.has("la") && fix != null && now - fix.getTime() < FIX_MAX_AGE_MS) {
                dist = distance(fix.getLatitude(), fix.getLongitude(), o.getDouble("la"), o.getDouble("lo"));
            }
            p.lastRxAt = now;
            if ("ping".equals(kind)) {
                // Sin posición reciente de los dos, sin distancia: repetir la última engañaba (anotaba «30 m» bajo techo, sin GPS).
                p.lastDist = dist;
                log("ping_rx", p.name, p.lastDist, -1, "n=" + o.optInt("n") + " bateria_par=" + o.optInt("b", -1) + (o.has("ac") ? " precision_par_m=" + o.optInt("ac") : ""));
                JSONObject pong = new JSONObject();
                pong.put("k", "pong");
                pong.put("n", o.optInt("n"));
                pong.put("t", o.optLong("t"));
                send(p, pong);
            } else if ("pong".equals(kind)) {
                p.lastRtt = now - o.optLong("t");
                log("pong_rx", p.name, p.lastDist, p.lastRtt, "n=" + o.optInt("n"));
            }
        } catch (Exception e) {
            log("error", p.name, -1, -1, "mensaje: " + e.getMessage());
        }
        changed();
    }

    // ---------------------------------------------------------------- callbacks de Nearby

    private static final EndpointDiscoveryCallback DISCOVERY = new EndpointDiscoveryCallback() {
        @Override
        public void onEndpointFound(@NonNull String endpointId, @NonNull DiscoveredEndpointInfo info) {
            if (!SERVICE_ID.equals(info.getServiceId())) return;
            Peer p;
            synchronized (LOCK) {
                p = peers.get(endpointId);
                if (p == null) {
                    p = new Peer(endpointId);
                    peers.put(endpointId, p);
                }
                p.name = info.getEndpointName();
                p.foundAt = System.currentTimeMillis();
            }
            log("encontrado", p.name, -1, -1, "");
            if (!p.connected && !p.pending && shouldRequest(config.name, p.name)) request(p);
            changed();
        }

        @Override
        public void onEndpointLost(@NonNull String endpointId) {
            Peer p;
            synchronized (LOCK) {
                p = peers.get(endpointId);
                if (p != null && !p.connected && !p.pending) peers.remove(endpointId);
            }
            log("perdido", p == null ? endpointId : p.name, p == null ? -1 : p.lastDist, -1, "");
            changed();
        }
    };

    private static final ConnectionLifecycleCallback LIFECYCLE = new ConnectionLifecycleCallback() {
        @Override
        public void onConnectionInitiated(@NonNull String endpointId, @NonNull ConnectionInfo info) {
            Peer p;
            synchronized (LOCK) {
                p = peers.get(endpointId);
                if (p == null) {
                    p = new Peer(endpointId);
                    p.foundAt = System.currentTimeMillis();
                    peers.put(endpointId, p);
                }
                p.name = info.getEndpointName();
                p.pending = true;
            }
            // Prueba: se acepta sola, sin comparar el código (en la función final se autentica con la clave del grupo).
            log("aceptando", p.name, -1, -1, (info.isIncomingConnection() ? "entrante" : "saliente") + " codigo=" + info.getAuthenticationDigits());
            client.acceptConnection(endpointId, PAYLOAD);
        }

        @Override
        public void onConnectionResult(@NonNull String endpointId, @NonNull ConnectionResolution result) {
            Peer p;
            synchronized (LOCK) {
                p = peers.get(endpointId);
            }
            if (p == null) return;
            p.pending = false;
            int code = result.getStatus().getStatusCode();
            if (code == ConnectionsStatusCodes.STATUS_OK) {
                long now = System.currentTimeMillis();
                p.connected = true;
                p.connectedAt = now;
                Long lost = lostAt.remove(p.name);
                log("conectado", p.name, -1, -1, lost == null ? "" : "reconexion_s=" + (now - lost) / 1000);
            } else {
                log("rechazado", p.name, -1, -1, "codigo=" + code + " " + ConnectionsStatusCodes.getStatusCodeString(code));
            }
            changed();
        }

        @Override
        public void onDisconnected(@NonNull String endpointId) {
            Peer p;
            synchronized (LOCK) {
                p = peers.remove(endpointId);
            }
            if (p == null) return;
            long now = System.currentTimeMillis();
            lostAt.put(p.name, now);
            log("desconectado", p.name, p.lastDist, -1,
                    "conectado_s=" + (now - p.connectedAt) / 1000 + (p.lastRxAt > 0 ? " ultimo_rx_hace_s=" + (now - p.lastRxAt) / 1000 : ""));
            changed();
        }

        @Override
        public void onBandwidthChanged(@NonNull String endpointId, @NonNull BandwidthInfo info) {
            Peer p;
            synchronized (LOCK) {
                p = peers.get(endpointId);
            }
            if (p == null) return;
            int q = info.getQuality();
            p.quality = q == BandwidthInfo.Quality.HIGH ? "alta" : q == BandwidthInfo.Quality.MEDIUM ? "media" : q == BandwidthInfo.Quality.LOW ? "baja" : "?";
            log("ancho_de_banda", p.name, p.lastDist, -1, p.quality);
            changed();
        }
    };

    private static final PayloadCallback PAYLOAD = new PayloadCallback() {
        @Override
        public void onPayloadReceived(@NonNull String endpointId, @NonNull Payload payload) {
            Peer p;
            synchronized (LOCK) {
                p = peers.get(endpointId);
            }
            if (p == null || payload.getType() != Payload.Type.BYTES || payload.asBytes() == null) return;
            onMessage(p, payload.asBytes());
        }

        @Override
        public void onPayloadTransferUpdate(@NonNull String endpointId, @NonNull PayloadTransferUpdate update) {
            // Mensajes chicos: llegan enteros en onPayloadReceived.
        }
    };

    // ---------------------------------------------------------------- posición, batería, pantalla

    private static final LocationListener LOCATION = new LocationListener() {
        @Override
        public void onLocationChanged(@NonNull Location location) {
            fix = location;
        }

        @Override
        public void onStatusChanged(String provider, int status, Bundle extras) {}

        @Override
        public void onProviderEnabled(@NonNull String provider) {}

        @Override
        public void onProviderDisabled(@NonNull String provider) {}
    };

    @SuppressLint("MissingPermission")
    private static void startLocation() {
        LocationManager lm = (LocationManager) app.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return;
        try {
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 5000, 0, LOCATION, Looper.getMainLooper());
        } catch (Exception e) {
            log("error", "", -1, -1, "gps: " + e.getMessage());
        }
    }

    private static int battery() {
        Intent i = app.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (i == null) return -1;
        int level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        return level < 0 ? -1 : Math.round(level * 100f / scale);
    }

    private static boolean charging() {
        Intent i = app.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        return i != null && i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
    }

    private static int connectedCount() {
        int n = 0;
        synchronized (LOCK) {
            for (Peer p : peers.values()) if (p.connected) n++;
        }
        return n;
    }

    /** Distancia en metros entre dos puntos (haversine). */
    static double distance(double lat1, double lon1, double lat2, double lon2) {
        double r = 6_371_000;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
    }

    // ---------------------------------------------------------------- registro

    /** Una línea del CSV. Las comas del detalle pasan a «;» para no romper las columnas. */
    static String line(long ms, String event, String peer, double dist, long rtt, int battery, boolean screenOn, boolean doze, int connected, String detail) {
        String hora = new SimpleDateFormat("HH:mm:ss", Locale.ROOT).format(new Date(ms));
        return ms + "," + hora + "," + event + "," + clean(peer) + "," + (dist < 0 ? "" : String.valueOf(Math.round(dist))) + ","
                + (rtt < 0 ? "" : String.valueOf(rtt)) + "," + (battery < 0 ? "" : String.valueOf(battery)) + "," + (screenOn ? "on" : "off") + ","
                + (doze ? "si" : "no") + "," + connected + "," + clean(detail);
    }

    private static String clean(String s) {
        return s == null ? "" : s.replace(',', ';').replace('\n', ' ');
    }

    static void log(String event, String peer, double dist, long rtt, String detail) {
        if (app == null) return;
        PowerManager pm = (PowerManager) app.getSystemService(Context.POWER_SERVICE);
        boolean screenOn = pm != null && pm.isInteractive();
        boolean doze = pm != null && Build.VERSION.SDK_INT >= 23 && pm.isDeviceIdleMode();
        String l = line(System.currentTimeMillis(), event, peer, dist, rtt, battery(), screenOn, doze, connectedCount(), detail);
        synchronized (LOCK) {
            recent.add(l);
            if (recent.size() > 200) recent.remove(0);
            File f = new File(app.getFilesDir(), LOG_FILE);
            boolean fresh = !f.exists();
            try (FileWriter w = new FileWriter(f, true)) {
                if (fresh) w.write(HEADER + "\n");
                w.write(l + "\n");
            } catch (IOException ignored) {
                // Sin espacio: queda en memoria para la pantalla.
            }
        }
    }

    static File logFile(Context context) {
        return new File(context.getFilesDir(), LOG_FILE);
    }

    static ArrayList<String> recentLines() {
        synchronized (LOCK) {
            return new ArrayList<>(recent);
        }
    }

    static void clearRecent() {
        synchronized (LOCK) {
            recent.clear();
        }
    }

    static ArrayList<Peer> peerList() {
        synchronized (LOCK) {
            return new ArrayList<>(peers.values());
        }
    }

    static boolean isDiscovering() {
        return discovering;
    }

    private static void changed() {
        Runnable r = onChange;
        if (r != null) r.run();
    }
}
