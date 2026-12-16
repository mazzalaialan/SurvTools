package ar.vikarg.survtools;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;
import androidx.annotation.NonNull;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.AdvertisingOptions;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionOptions;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionType;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Modo grupo, celular a celular (etapa 1, docs/investigaciones/celular-a-celular.md §5): un caño de paquetes ya cifrados por Nearby
 * Connections. No lee los paquetes; el formato, el cifrado y los duplicados son de la web (modules/group).
 *
 * Cada teléfono se anuncia como «<nombre del día>-<sufijo al azar>» y se conecta solo con quien anuncie un nombre del día aceptado
 * (hoy, ayer y mañana, por los relojes corridos). El sufijo desempata quién pide la conexión, porque todos los del grupo comparten el nombre.
 *
 * Arranca en lowPower (solo Bluetooth de bajo consumo, lo que menos gasta) y, si no alcanza, escala solo al modo común (Bluetooth clásico
 * y, si comparten un Wi-Fi, esa red): en la prueba del 2026-12-16 el bajo consumo tardó 16 s en conectar, se cortó a los 3,5 min y a veces
 * uno veía al otro y el otro no; el común aguantó sin cortes y no apareció la «Solicitud de vinculación Bluetooth». Nearby no deja elegir
 * los medios uno por uno: son esos dos escalones. Vuelve a bajo consumo en el próximo start.
 *
 * Malla (etapa 4): lo nuevo que llega se reenvía a los demás conectados con un salto menos (GroupMesh); lo propio se anota al mandarlo
 * para no reenviar su eco. Los repetidos no pasan al Listener. Lo vigente se guarda (archivo group-mesh.txt) y se le da a cada
 * compañero que se conecta: así llega lo que se perdió en un corte o mientras el grupo estuvo separado (guardar y reenviar).
 *
 * Vive en el proceso (estático), como NearbyProbe: lo maneja GroupLinkService, que lo vuelve a levantar si Android mata la app.
 */
final class GroupLink {

    static final String SERVICE_ID = "ar.vikarg.survtools.grupo";
    private static final String TAG = "GroupLink";
    private static final long TICK_MS = 10_000;
    /** Si el que tenía que pedir la conexión no la pidió en este tiempo, la pide el otro. */
    private static final long FALLBACK_REQUEST_MS = 120_000;
    /** En bajo consumo: si alguien del grupo se ve y no se conecta en este tiempo, o la conexión se corta estas veces, se pasa al modo común. */
    private static final long ESCALATE_UNCONNECTED_MS = 45_000;
    private static final int ESCALATE_CUTS = 1;
    private static int cuts;

    interface Listener {
        void onMessage(String endpointId, byte[] packet);

        void onPeers(ArrayList<String> connected);
    }

    static final class Config {
        String name = "";
        Set<String> accept = new HashSet<>();
        boolean lowPower = true;
    }

    private static final class Peer {
        String name = "";
        long foundAt;
        long triedAt;
        boolean pending;
        boolean connected;
    }

    private static final Object LOCK = new Object();
    private static ConnectionsClient client;
    private static Config config;
    private static Handler handler;
    private static boolean running;
    private static final Map<String, Peer> peers = new HashMap<>();
    private static Listener listener;
    static final GroupMesh MESH = new GroupMesh();
    private static final String STORE_FILE = "group-mesh.txt";
    private static Context appContext;

    private GroupLink() {}

    static boolean isRunning() {
        synchronized (LOCK) {
            return running;
        }
    }

    static void setListener(Listener l) {
        listener = l;
    }

    /** El nombre del día de un anuncio («ABC-x7k2» → «ABC»). */
    static String dayPart(String endpointName) {
        int dash = endpointName.lastIndexOf('-');
        return dash < 0 ? endpointName : endpointName.substring(0, dash);
    }

    static boolean accepted(Set<String> accept, String endpointName) {
        return accept.contains(dayPart(endpointName));
    }

    /** Para que no pidan los dos a la vez: pide el de nombre menor. */
    static boolean shouldRequest(String mine, String theirs) {
        return mine.compareTo(theirs) < 0;
    }

    /**
     * El de nombre menor reintenta en cada vuelta; el otro pide solo de respaldo (por si el menor no lo ve), cada 2 minutos.
     * Si reintentan los dos a la vez se cruzan los pedidos y Nearby corta los dos (pasó con solo BLE, el 2026-12-16).
     */
    static boolean mayRequest(String mine, String theirs, long now, long foundAt, long triedAt) {
        return shouldRequest(mine, theirs) || (now - foundAt >= FALLBACK_REQUEST_MS && now - triedAt >= FALLBACK_REQUEST_MS);
    }

    /** oldestUnconnected: desde cuándo se ve sin conectar el compañero que espera hace más (0 si no hay ninguno). */
    static boolean shouldEscalate(boolean lowPower, int cuts, long now, long oldestUnconnected) {
        return lowPower && (cuts >= ESCALATE_CUTS || (oldestUnconnected > 0 && now - oldestUnconnected >= ESCALATE_UNCONNECTED_MS));
    }

    static void start(Context context, Config c) {
        synchronized (LOCK) {
            if (running) return;
            config = c;
            client = Nearby.getConnectionsClient(context.getApplicationContext());
            handler = new Handler(Looper.getMainLooper());
            running = true;
            peers.clear();
            cuts = 0;
        }
        appContext = context.getApplicationContext();
        ArrayList<byte[]> saved = new ArrayList<>();
        for (String l : GroupInbox.read(appContext, STORE_FILE)) saved.add(Base64.decode(l, Base64.NO_WRAP));
        MESH.load(saved, nowSec());
        advertise();
        startDiscovery();
        handler.postDelayed(TICK, TICK_MS);
    }

    private static void advertise() {
        AdvertisingOptions adv = new AdvertisingOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).setLowPower(config.lowPower)
                .setConnectionType(ConnectionType.NON_DISRUPTIVE).build();
        client.startAdvertising(config.name, SERVICE_ID, LIFECYCLE, adv)
                .addOnFailureListener(e -> Log.w(TAG, "anunciar: " + e.getMessage()));
    }

    /** De bajo consumo al modo común: se corta todo y se vuelve a anunciar y buscar con las opciones nuevas. */
    private static void escalate() {
        Log.i(TAG, "modo común: el bajo consumo no alcanzó (cortes: " + cuts + ")");
        config.lowPower = false;
        synchronized (LOCK) {
            peers.clear();
        }
        client.stopAdvertising();
        client.stopDiscovery();
        client.stopAllEndpoints();
        advertise();
        startDiscovery();
        peersChanged();
    }

    static void stop() {
        synchronized (LOCK) {
            if (!running) return;
            running = false;
            peers.clear();
        }
        handler.removeCallbacks(TICK);
        try {
            client.stopAdvertising();
            client.stopDiscovery();
            client.stopAllEndpoints();
        } catch (Exception ignored) {
            // Ya parado.
        }
        peersChanged();
    }

    private static void startDiscovery() {
        client.startDiscovery(SERVICE_ID, DISCOVERY, new DiscoveryOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).setLowPower(config.lowPower).build())
                .addOnFailureListener(e -> {
                    // STATUS_ALREADY_DISCOVERING no es un error: ya está buscando.
                    if (!String.valueOf(e.getMessage()).contains(String.valueOf(ConnectionsStatusCodes.STATUS_ALREADY_DISCOVERING))) Log.w(TAG, "buscar: " + e.getMessage());
                });
    }

    /** Manda el paquete a todos los conectados; devuelve a cuántos. */
    static int send(byte[] packet) {
        if (MESH.fresh(packet)) keep(packet, true);
        return sendExcept(packet, null);
    }

    private static long nowSec() {
        return System.currentTimeMillis() / 1000;
    }

    /** upload: también al relevo por internet (lo que bajó de ahí ya está). */
    private static void keep(byte[] packet, boolean upload) {
        MESH.keep(packet, nowSec());
        if (upload) GroupRelay.queue(packet);
        ArrayList<String> lines = new ArrayList<>();
        for (byte[] p : MESH.stored(nowSec())) lines.add(Base64.encodeToString(p, Base64.NO_WRAP));
        if (appContext != null) GroupInbox.write(appContext, STORE_FILE, lines);
    }

    /**
     * Un paquete que llegó de un vecino o del relevo por internet (from = GroupRelay.FROM): si es nuevo se guarda, se reenvía a los vecinos
     * con un salto menos y pasa a la web o al servicio. Tope del formato (wire.ts, MAX_PACKET): lo más grande no es del grupo.
     */
    private static void receive(byte[] b, String from) {
        if (b.length > 200 || !MESH.fresh(b)) return;
        boolean internet = GroupRelay.FROM.equals(from);
        keep(b, !internet);
        byte[] next = GroupMesh.hop(b, nowSec());
        if (next != null && isRunning()) sendExcept(next, internet ? null : from);
        Listener l = listener;
        if (l != null) l.onMessage(from, Arrays.copyOf(b, b.length));
    }

    /** Lo que bajó del relevo por internet (GroupRelay, en el hilo principal). */
    static void fromRelay(byte[] b) {
        receive(b, GroupRelay.FROM);
    }

    /** Al salir del grupo o cambiar de grupo. */
    static void forgetStore(Context c) {
        MESH.clear();
        new java.io.File(c.getFilesDir(), STORE_FILE).delete();
    }

    /** A todos los conectados menos a `except` (el vecino que lo trajo). */
    private static int sendExcept(byte[] packet, String except) {
        ArrayList<String> to = connected();
        to.remove(except);
        if (to.isEmpty() || !isRunning()) return 0;
        client.sendPayload(to, Payload.fromBytes(packet)).addOnFailureListener(e -> Log.w(TAG, "enviar: " + e.getMessage()));
        return to.size();
    }

    static ArrayList<String> connected() {
        ArrayList<String> out = new ArrayList<>();
        synchronized (LOCK) {
            for (Map.Entry<String, Peer> e : peers.entrySet()) if (e.getValue().connected) out.add(e.getKey());
        }
        return out;
    }

    /** Cada 10 s: vuelve a buscar (por si Nearby la cortó) y reintenta las conexiones (ver mayRequest). */
    private static final Runnable TICK = new Runnable() {
        @Override
        public void run() {
            if (!isRunning()) return;
            startDiscovery();
            long now = System.currentTimeMillis();
            ArrayList<Map.Entry<String, Peer>> list;
            synchronized (LOCK) {
                list = new ArrayList<>(peers.entrySet());
            }
            long oldest = 0;
            for (Map.Entry<String, Peer> e : list) {
                Peer p = e.getValue();
                if (!p.connected && (oldest == 0 || p.foundAt < oldest)) oldest = p.foundAt;
            }
            if (shouldEscalate(config.lowPower, cuts, now, oldest)) {
                escalate();
                handler.postDelayed(this, TICK_MS);
                return;
            }
            for (Map.Entry<String, Peer> e : list) {
                Peer p = e.getValue();
                if (!p.connected && !p.pending && mayRequest(config.name, p.name, now, p.foundAt, p.triedAt)) request(e.getKey(), p);
            }
            handler.postDelayed(this, TICK_MS);
        }
    };

    private static void request(String endpointId, Peer p) {
        p.pending = true;
        p.triedAt = System.currentTimeMillis();
        ConnectionOptions o = new ConnectionOptions.Builder().setLowPower(config.lowPower).setConnectionType(ConnectionType.NON_DISRUPTIVE).build();
        client.requestConnection(config.name, endpointId, LIFECYCLE, o).addOnFailureListener(e -> {
            p.pending = false;
            Log.w(TAG, "conectar: " + e.getMessage());
            // Nearby ya no conoce ese identificador (lo perdió de vista): se olvida hasta que lo vuelva a encontrar.
            if (e instanceof ApiException && ((ApiException) e).getStatusCode() == ConnectionsStatusCodes.STATUS_ENDPOINT_UNKNOWN) {
                synchronized (LOCK) {
                    peers.remove(endpointId);
                }
            }
        });
    }

    private static final EndpointDiscoveryCallback DISCOVERY = new EndpointDiscoveryCallback() {
        @Override
        public void onEndpointFound(@NonNull String endpointId, @NonNull DiscoveredEndpointInfo info) {
            if (!SERVICE_ID.equals(info.getServiceId()) || !accepted(config.accept, info.getEndpointName())) return;
            Peer p;
            synchronized (LOCK) {
                p = peers.get(endpointId);
                if (p == null) {
                    p = new Peer();
                    peers.put(endpointId, p);
                }
                p.name = info.getEndpointName();
                p.foundAt = System.currentTimeMillis();
            }
            if (!p.connected && !p.pending && shouldRequest(config.name, p.name)) request(endpointId, p);
        }

        @Override
        public void onEndpointLost(@NonNull String endpointId) {
            synchronized (LOCK) {
                Peer p = peers.get(endpointId);
                if (p != null && !p.connected && !p.pending) peers.remove(endpointId);
            }
        }
    };

    private static final ConnectionLifecycleCallback LIFECYCLE = new ConnectionLifecycleCallback() {
        @Override
        public void onConnectionInitiated(@NonNull String endpointId, @NonNull ConnectionInfo info) {
            // Un teléfono de otro grupo (o un extraño) que pide conectarse: se rechaza. Los del grupo se aceptan solos; quien sepa el nombre
            // del día puede conectarse, pero sin la clave no lee ni escribe nada (lo cifrado lo rechaza la web).
            if (!accepted(config.accept, info.getEndpointName())) {
                client.rejectConnection(endpointId);
                return;
            }
            synchronized (LOCK) {
                Peer p = peers.get(endpointId);
                if (p == null) {
                    p = new Peer();
                    p.foundAt = System.currentTimeMillis();
                    peers.put(endpointId, p);
                }
                p.name = info.getEndpointName();
                p.pending = true;
            }
            client.acceptConnection(endpointId, PAYLOAD);
        }

        @Override
        public void onConnectionResult(@NonNull String endpointId, @NonNull ConnectionResolution result) {
            synchronized (LOCK) {
                Peer p = peers.get(endpointId);
                if (p == null) return;
                p.pending = false;
                p.connected = result.getStatus().getStatusCode() == ConnectionsStatusCodes.STATUS_OK;
            }
            if (result.getStatus().getStatusCode() == ConnectionsStatusCodes.STATUS_OK) {
                // Guardar y reenviar: lo vigente, al que llega (lo que ya tiene lo descarta por repetido).
                for (byte[] p : MESH.stored(nowSec())) client.sendPayload(endpointId, Payload.fromBytes(p));
            }
            peersChanged();
        }

        @Override
        public void onDisconnected(@NonNull String endpointId) {
            // Se queda en la lista para reintentar: Nearby no vuelve a avisar onEndpointFound mientras lo siga viendo, y si se lo borraba
            // no se reconectaban nunca (2026-12-16, corte del enlace BLE). Si ya no está, el pedido falla con ENDPOINT_UNKNOWN y ahí se borra.
            synchronized (LOCK) {
                cuts++;
                Peer p = peers.get(endpointId);
                if (p != null) {
                    p.connected = false;
                    p.pending = false;
                    p.foundAt = System.currentTimeMillis();
                }
            }
            peersChanged();
        }
    };

    private static final PayloadCallback PAYLOAD = new PayloadCallback() {
        @Override
        public void onPayloadReceived(@NonNull String endpointId, @NonNull Payload payload) {
            byte[] b = payload.getType() == Payload.Type.BYTES ? payload.asBytes() : null;
            if (b != null) receive(b, endpointId);
        }

        @Override
        public void onPayloadTransferUpdate(@NonNull String endpointId, @NonNull PayloadTransferUpdate update) {
            // Paquetes chicos: llegan enteros en onPayloadReceived.
        }
    };

    private static void peersChanged() {
        Listener l = listener;
        if (l != null) l.onPeers(connected());
    }
}
