package ar.vikarg.survtools;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.RingtoneManager;
import android.service.notification.StatusBarNotification;
import android.os.Build;
import android.os.IBinder;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import java.nio.ByteBuffer;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/**
 * Servicio en primer plano del modo grupo (GroupLink): mantiene Nearby andando con la pantalla apagada. La configuración queda en
 * SharedPreferences: en la etapa 0, MIUI cerró la app aunque estuviera en «Sin restricciones», y Android volvió a crear el servicio
 * (START_STICKY), que sigue con la misma configuración.
 *
 * Con la app cerrada (sin la web, etapa 2) guarda lo que llega en GroupInbox y avisa con una notificación propia. Lo perdido en un corte
 * lo trae GroupLink al reconectarse (guardar y reenviar, etapa 4).
 *
 * Etapa 3: con alguien conectado, manda la posición propia cada 3 minutos (y enseguida al conectarse alguien nuevo) como «beacon»,
 * con la app abierta o cerrada; los compañeros la ven en el mapa.
 *
 * Etapa 4b: si la web pasó la dirección del relevo (setRelay), GroupRelay usa internet cuando hay señal.
 *
 * Caídas y choques (si la persona lo prendió en el grupo): ImpactDetector mira el acelerómetro; ante un golpe fuerte seguido de quietud,
 * suena una alarma «¿Estás bien?» con «Estoy bien» y «Pedir ayuda ya», y si nadie responde en un minuto avisa al grupo como un pedido de
 * ayuda («posible caída o choque»), con la ubicación.
 */
public class GroupLinkService extends Service {

    static final String PREFS = "group_link";
    private static final String CHANNEL = "modo-grupo";
    private static final String CHANNEL_MESSAGES = "modo-grupo-mensajes";
    private static final String CHANNEL_HELP = "modo-grupo-ayuda";
    private static final String HELP_TAG = "group-help-";
    private static final long[] HELP_VIBRATION = { 0, 800, 400, 800, 400, 800 };
    private static final int NOTIFICATION_ID = 7302;
    static final String APP_URL = "https://mazzalaialan.github.io/SurvTools/";
    private static final String GROUP_URL = "#/first-aid/group";
    /** Tope de identificadores ya notificados (el reenvío al reconectarse repite paquetes). */
    private static final int MAX_SEEN = 300;
    private static GroupLink.Listener webListener;
    private static GroupLinkService instance;
    private int connected;
    /** Cada cuánto se manda la posición propia; la posición más vieja que esto no se manda (puede ser otro lugar). */
    private static final long BEACON_EVERY_MS = 3 * 60_000;
    /** En un vehículo (VehicleReceiver) se avanza ~1 km por minuto: la posición sale más seguido. */
    private static final long BEACON_VEHICLE_MS = 30_000;
    /** Alguien mira el mapa de compañeros (WATCH, wire.ts): la posición sale cada 15 s mientras siga llegando, y 90 s después. */
    private static final long BEACON_FAST_MS = 15_000;
    private static final long FAST_FOR_MS = 90_000;
    private long fastUntil;
    /** Moverse menos que esto (o que la precisión) es quedarse en el lugar: no se manda (STILL_M de session.ts); una cada 20 min igual. */
    private static final float STILL_M = 100;
    private static final long STILL_KEEPALIVE_MS = 20 * 60_000;
    private Location lastSent;
    private long lastSentAt;
    /** La próxima sale aunque no se haya movido: alguien nuevo cerca, el relevo que arranca o alguien mirando el mapa. */
    private boolean forceNext = true;
    private boolean inVehicle;
    /** Avisos de llegada (TripWatch): el estado del viaje queda guardado, Android puede reiniciar el servicio en medio de un viaje. */
    private TripWatch trip = new TripWatch();
    private final Runnable tripCheck = () -> checkTrip(System.currentTimeMillis());
    private static final long FIX_MAX_AGE_MS = 15 * 60_000;
    /** Cuánto se espera al GPS antes de usar la última conocida (bajo techo no responde). */
    private static final long FIX_TIMEOUT_MS = 30_000;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final SecureRandom random = new SecureRandom();
    private final Runnable beaconTick = new Runnable() {
        @Override
        public void run() {
            requestBeacon();
            handler.postDelayed(this, beaconDelay());
        }
    };
    private LocationListener pendingFix;
    static final String ACTION_IMPACT_OK = "ar.vikarg.survtools.IMPACT_OK";
    static final String ACTION_IMPACT_HELP = "ar.vikarg.survtools.IMPACT_HELP";
    private static final String IMPACT_TAG = "group-impact";
    private static final long IMPACT_COUNTDOWN_MS = 60_000;
    /** El acelerómetro se lee a 50 Hz pero se entrega por lotes: el procesador duerme entre lotes (gasta menos batería). */
    private static final int SENSOR_PERIOD_US = 20_000;
    private static final int SENSOR_BATCH_US = 10_000_000;
    private final ImpactDetector impact = new ImpactDetector();
    private boolean impactListening;
    private final Runnable impactTimeout = () -> sendImpact();
    private final SensorEventListener impactListener = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent e) {
            float x = e.values[0], y = e.values[1], z = e.values[2];
            if (impact.feed(e.timestamp / 1_000_000L, Math.sqrt(x * x + y * y + z * z))) handler.post(() -> askAreYouOk());
        }

        @Override
        public void onAccuracyChanged(Sensor s, int accuracy) {}
    };
    private Set<String> lastPeers = new HashSet<>();

    /** key: la clave AES del grupo en base64 (vacía si la web no la mandó); group: el nombre del grupo para las notificaciones. */
    static void save(Context c, GroupLink.Config config, String key, String group) {
        SharedPreferences p = c.getSharedPreferences(PREFS, MODE_PRIVATE);
        SharedPreferences.Editor e = p.edit();
        if (!key.equals(p.getString("key", ""))) {
            // Otro grupo: lo guardado y los nombres del anterior no sirven.
            for (String k : p.getAll().keySet()) if (k.startsWith("member:") || k.startsWith("place:") || k.startsWith("near:")) e.remove(k);
            e.remove("seen").remove("hello");
            GroupInbox.clear(c);
            GroupLink.forgetStore(c);
        }
        e.putString("key", key).putString("group", group)
                .putString("name", config.name)
                .putStringSet("accept", config.accept)
                .putBoolean("lowPower", config.lowPower)
                .putBoolean("active", true)
                .apply();
    }

    static GroupLink.Config load(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, MODE_PRIVATE);
        GroupLink.Config config = new GroupLink.Config();
        config.name = p.getString("name", "");
        config.accept = new HashSet<>(p.getStringSet("accept", new HashSet<>()));
        config.lowPower = p.getBoolean("lowPower", true);
        return config;
    }

    static boolean isActive(Context c) {
        return c.getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean("active", false);
    }

    /** Al salir del grupo: se borran la clave, los nombres y lo guardado. */
    static void forget(Context c) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().clear().apply();
        GroupInbox.clear(c);
        GroupLink.forgetStore(c);
    }

    /** El último «hola» que mandó la web: de su cabecera salen la etiqueta y el origen de la posición periódica. */
    static void saveHello(Context c, byte[] packet) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("hello", Base64.encodeToString(packet, Base64.NO_WRAP)).apply();
    }

    /** Privacidad: sin compartir, no se prende el GPS ni sale la posición periódica. */
    static void setShareLocation(Context c, boolean share) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("share", share).apply();
    }

    /** Internet como complemento (etapa 4b): url del relevo, vacía = sin internet. Se aplica enseguida si el servicio está andando. */
    static void setRelay(Context c, String url) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("relay", url).apply();
        if (GroupLink.isRunning()) startRelay(c);
    }

    private static void startRelay(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, MODE_PRIVATE);
        GroupRelay.start(p.getString("relay", ""), Base64.decode(p.getString("key", ""), Base64.NO_WRAP), GroupLink.MESH.stored(System.currentTimeMillis() / 1000));
        // Con internet la posición sale aunque no haya nadie cerca: el grupo la ve por el relevo.
        GroupLinkService s = instance;
        if (s != null) s.handler.post(() -> s.restartBeacons(GroupRelay.isOn()));
    }

    /** La posición periódica: ahora (now) o en 3 minutos, mientras haya alguien conectado por Nearby o el relevo esté andando. */
    private void restartBeacons(boolean now) {
        handler.removeCallbacks(beaconTick);
        if (now) forceNext = true;
        if (now) handler.post(beaconTick);
        else if (connected > 0 || GroupRelay.isOn()) handler.postDelayed(beaconTick, beaconDelay());
    }

    private long beaconDelay() {
        return System.currentTimeMillis() < fastUntil ? BEACON_FAST_MS : inVehicle ? BEACON_VEHICLE_MS : BEACON_EVERY_MS;
    }

    /** Llegó un «mirando el mapa»: si no estaba en el ritmo rápido, la posición sale ya y después cada 15 s. */
    private void onWatch() {
        boolean wasFast = System.currentTimeMillis() < fastUntil;
        fastUntil = System.currentTimeMillis() + FAST_FOR_MS;
        if (!wasFast) restartBeacons(true);
    }

    /** Subió o bajó de un vehículo: la posición sale enseguida y después con el ritmo nuevo. */
    static void onVehicle(boolean in) {
        GroupLinkService s = instance;
        if (s == null) return;
        s.handler.post(() -> {
            if (s.inVehicle == in) return;
            s.inVehicle = in;
            s.trip.onVehicle(in, System.currentTimeMillis());
            s.saveTrip();
            s.restartBeacons(true);
        });
    }

    /** Detectar caídas y choques en este teléfono y avisar al grupo; se guarda y se aplica enseguida si el servicio está andando. */
    static void setImpactDetection(Context c, boolean on) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("impact", on).apply();
        if (instance != null) instance.applyImpact();
    }

    static void setActive(Context c, boolean active) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("active", active).apply();
    }

    /** La web (el plugin) escucha a través del servicio, que además cuenta los conectados para la notificación. */
    static void setWebListener(GroupLink.Listener l) {
        webListener = l;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (instance != null && ACTION_IMPACT_OK.equals(action)) {
            cancelImpact();
            return START_STICKY;
        }
        if (instance != null && ACTION_IMPACT_HELP.equals(action)) {
            sendImpact();
            return START_STICKY;
        }
        GroupLink.Config config = load(this);
        if (config.name.isEmpty() || !isActive(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        createChannel();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startTyped();
            } else {
                startForeground(NOTIFICATION_ID, notification());
            }
        } catch (Exception e) {
            // Android no deja arrancarlo (recreado desde segundo plano sin permiso): se para; la web lo vuelve a pedir al abrirse.
            stopSelf();
            return START_NOT_STICKY;
        }
        instance = this;
        GroupLink.setListener(new GroupLink.Listener() {
            @Override
            public void onMessage(String endpointId, byte[] packet) {
                GroupLink.Listener l = webListener;
                if (l != null) l.onMessage(endpointId, packet);
                else GroupInbox.add(GroupLinkService.this, packet);
                handle(packet, l != null);
            }

            @Override
            public void onPeers(ArrayList<String> peers) {
                connected = peers.size();
                refresh();
                boolean fresh = !lastPeers.containsAll(peers);
                lastPeers = new HashSet<>(peers);
                // Alguien nuevo: que vea enseguida dónde estamos; después, cada 3 minutos mientras haya alguien (o internet).
                restartBeacons(fresh);
                GroupLink.Listener l = webListener;
                if (l != null) l.onPeers(peers);
            }
        });
        GroupLink.start(this, config);
        startRelay(this);
        applyImpact();
        trip = TripWatch.load(prefs().getString("trip", ""));
        inVehicle = trip.inVehicle;
        saveTrip();
        VehicleReceiver.start(this);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(beaconTick);
        handler.removeCallbacks(impactTimeout);
        handler.removeCallbacks(tripCheck);
        stopFix();
        stopImpact();
        GroupRelay.stop();
        GroupLink.stop();
        GroupLink.setListener(null);
        instance = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, getString(R.string.group_channel), NotificationManager.IMPORTANCE_LOW));
        }
        if (nm.getNotificationChannel(CHANNEL_MESSAGES) == null) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL_MESSAGES, getString(R.string.group_messages_channel), NotificationManager.IMPORTANCE_HIGH));
        }
        if (nm.getNotificationChannel(CHANNEL_HELP) == null) {
            // Sonido de alarma por el canal de alarmas: suena aunque el teléfono esté en silencio o vibración. «No molestar» lo deja pasar
            // solo si la persona le da a la app el acceso a «No molestar» (setBypassDnd lo pide, no lo fuerza).
            NotificationChannel ch = new NotificationChannel(CHANNEL_HELP, getString(R.string.group_help_channel), NotificationManager.IMPORTANCE_HIGH);
            ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
                    new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            ch.enableVibration(true);
            ch.setVibrationPattern(HELP_VIBRATION);
            ch.setBypassDnd(true);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
    }

    /** Apaga la alarma de los pedidos de ayuda (la web los vio: pantalla Grupo o «Visto»). */
    static void clearHelp(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        for (StatusBarNotification n : nm.getActiveNotifications()) if (n.getTag() != null && n.getTag().startsWith(HELP_TAG)) nm.cancel(n.getTag(), n.getId());
    }

    /** Con permiso de ubicación, el servicio es también de ubicación (con la app cerrada, Android solo le da la posición así). */
    private void startTyped() {
        if (hasLocation()) {
            try {
                startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE | ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
                return;
            } catch (Exception e) {
                // Recreado desde segundo plano sin «ubicación todo el tiempo»: sigue solo con los mensajes.
            }
        }
        startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
    }

    private boolean hasLocation() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    /** Una posición del GPS (o de la red); si no llega en 30 s, la última conocida si tiene 15 minutos o menos. */
    @SuppressWarnings("deprecation")
    private void requestBeacon() {
        if ((connected == 0 && !GroupRelay.isOn()) || pendingFix != null || !prefs().getBoolean("share", true) || !hasLocation() || prefs().getString("hello", "").isEmpty()) return;
        LocationManager lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        if (lm == null) return;
        String provider = lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ? LocationManager.GPS_PROVIDER
                : lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) ? LocationManager.NETWORK_PROVIDER : null;
        if (provider == null) return;
        pendingFix = new LocationListener() {
            @Override
            public void onLocationChanged(Location l) {
                stopFix();
                sendBeacon(l);
            }

            @Override
            public void onStatusChanged(String p, int status, Bundle extras) {}

            @Override
            public void onProviderEnabled(String p) {}

            @Override
            public void onProviderDisabled(String p) {}
        };
        try {
            lm.requestSingleUpdate(provider, pendingFix, Looper.getMainLooper());
        } catch (SecurityException e) {
            pendingFix = null;
            return;
        }
        handler.postDelayed(fixTimeout, FIX_TIMEOUT_MS);
    }

    private final Runnable fixTimeout = new Runnable() {
        @Override
        public void run() {
            stopFix();
            LocationManager lm = (LocationManager) getSystemService(LOCATION_SERVICE);
            if (lm == null) return;
            Location best = null;
            try {
                for (String p : lm.getProviders(true)) {
                    Location l = lm.getLastKnownLocation(p);
                    if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
                }
            } catch (SecurityException ignored) {
                return;
            }
            // En el subte no hay GPS: sigue saliendo la última posición (la de la boca) mientras dure el viaje.
            long now = System.currentTimeMillis();
            long maxAge = trip.railMode(now) == GroupInbox.ON_SUBWAY ? TripWatch.SUBWAY_MAX_MS : FIX_MAX_AGE_MS;
            if (best != null && now - best.getTime() <= maxAge) sendBeacon(best);
        }
    };

    private void stopFix() {
        handler.removeCallbacks(fixTimeout);
        if (pendingFix == null) return;
        LocationManager lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        if (lm != null) lm.removeUpdates(pendingFix);
        pendingFix = null;
    }

    /** La posición propia como «beacon» (wire.ts), sellada con la clave del grupo; el contador son los segundos (no choca con el de la web). */
    private void sendBeacon(Location l) {
        if (!prefs().getBoolean("share", true)) return; // se apagó mientras se esperaba al GPS
        long now = System.currentTimeMillis() / 1000;
        GroupPlaces places = GroupPlaces.load(this);
        trip.onRailFix(l.getLatitude(), l.getLongitude(), l.hasAccuracy() ? l.getAccuracy() : 0, l.getTime(), places);
        myFix = l;
        for (String origin : new ArrayList<>(mateFix.keySet())) checkNear(origin);
        int rail = trip.railMode(System.currentTimeMillis());
        // Quieto a pie (menos de 100 m de la última mandada): no sale; el grupo ve «está aquí desde…». En un vehículo, tren o subte, siempre.
        boolean still = !forceNext && !inVehicle && rail == 0 && lastSent != null && lastSent.distanceTo(l) <= Math.max(STILL_M, l.hasAccuracy() ? l.getAccuracy() : 0)
                && System.currentTimeMillis() - lastSentAt < STILL_KEEPALIVE_MS;
        if (!still) {
            sendPosition(l, GroupInbox.BEACON, now);
            lastSent = l;
            lastSentAt = System.currentTimeMillis();
            forceNext = false;
        }
        // Tren o subte: aparte de la posición (que dice «vehículo»), para que las APK de antes no la descarten. Contador impar: no choca con el de la llegada.
        if (rail != 0) sendSealed(GroupInbox.TRANSIT, 0x80000000L + (now & 0x3fffffffL) * 2 + 1, now, new byte[] {(byte) rail});
        TripWatch.Arrival a = prefs().getBoolean("arrivals", true) ? trip.onFix(l.getLatitude(), l.getLongitude(), l.getTime(), places) : null;
        saveTrip();
        if (a != null) sendArrival(a);
    }

    /**
     * Mis waypoints para «Alan llegó a Casa» con la app cerrada (GroupMyPlaces); apagados, se borran: son lugares privados (la casa) y
     * acá no van cifrados como en la bóveda, solo en el almacenamiento privado de la app.
     */
    static void setMyPlaces(Context c, String text, boolean on) {
        SharedPreferences.Editor e = c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("placeAlerts", on);
        if (on) e.putString("myPlaces", text);
        else e.remove("myPlaces");
        e.apply();
    }

    /**
     * Una posición nueva de un compañero: ¿llegó a uno de mis waypoints o se fue? El estado de cada uno queda guardado («place:origen»,
     * vacío = en ninguno; sin la clave = todavía no se lo miró, y la primera vez no avisa). Con la web abierta avisa ella (places.ts).
     */
    /** Más vieja que esto, una posición (propia o del compañero) no sirve para decir que están cerca. */
    private static final long NEAR_MAX_AGE_MS = 10 * 60_000;
    /** La última posición de cada compañero (lat, lon, hora en ms) y la propia, para «estás cerca de…». */
    private final java.util.HashMap<String, double[]> mateFix = new java.util.HashMap<>();
    private Location myFix;

    static void setNearAlerts(Context c, boolean on) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("nearAlerts", on).apply();
    }

    /**
     * ¿Quedé a menos de 300 m de este compañero? Con cada posición suya y con cada GPS propio (aunque quieto no se mande). El estado va en
     * «near:origen» y avisa aunque la web esté abierta: en la APK lo da siempre el servicio.
     */
    private void checkNear(String origin) {
        double[] m = mateFix.get(origin);
        long now = System.currentTimeMillis();
        if (m == null || myFix == null || now - (long) m[2] > NEAR_MAX_AGE_MS || now - myFix.getTime() > NEAR_MAX_AGE_MS) return;
        double meters = GroupMyPlaces.meters(myFix.getLatitude(), myFix.getLongitude(), m[0], m[1]);
        SharedPreferences p = prefs();
        String key = "near:" + origin;
        boolean[] ev = GroupMyPlaces.nearEvent(p.contains(key) ? p.getBoolean(key, false) : null, meters);
        p.edit().putBoolean(key, ev[0]).apply();
        if (!ev[1] || !p.getBoolean("nearAlerts", true)) return;
        String name = p.getString("member:" + origin, getString(R.string.group_someone));
        notifyGroup("group-near-" + origin, getString(R.string.group_notify_near, name, Math.round(meters / 10) * 10));
    }

    /** Una notificación común del grupo («Grupo Cumbre»), que abre la pantalla Grupo. */
    private void notifyGroup(String tag, String title) {
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(APP_URL + GROUP_URL)).setComponent(new ComponentName(this, MainActivity.class));
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(this, tag.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(tag, 0, new NotificationCompat.Builder(this, CHANNEL_MESSAGES).setSmallIcon(R.drawable.ic_stat_vikarg)
                .setContentTitle(title).setContentText(getString(R.string.group_notify_message, prefs().getString("group", "")))
                .setPriority(NotificationCompat.PRIORITY_HIGH).setContentIntent(tap).setAutoCancel(true).build());
    }

    private void checkMyPlace(GroupInbox.Opened o, boolean webOpen) {
        SharedPreferences p = prefs();
        String text = p.getString("myPlaces", null);
        if (text == null || o.body.length < 8) return;
        ByteBuffer b = ByteBuffer.wrap(o.body);
        double lat = b.getInt(0) / 1e5, lon = b.getInt(4) / 1e5;
        GroupMyPlaces mine = GroupMyPlaces.parse(text);
        String key = "place:" + o.origin;
        boolean checked = p.contains(key);
        String prevId = p.getString(key, "");
        GroupMyPlaces.Place now = mine.placeFor(lat, lon, prevId.isEmpty() ? null : prevId);
        String nowId = now == null ? "" : now.id;
        if (checked && nowId.equals(prevId)) return;
        p.edit().putString(key, nowId).apply();
        if (!checked || webOpen || !p.getBoolean("placeAlerts", true)) return;
        String name = p.getString("member:" + o.origin, getString(R.string.group_someone));
        GroupMyPlaces.Place prev = mine.byId(prevId);
        String title = now != null ? getString(R.string.group_notify_place_arrived, name, now.name)
                : getString(R.string.group_notify_place_left, name, prev != null ? prev.name : "");
        notifyGroup("group-place-" + o.origin, title);
    }

    /** Avisos de llegada del grupo (prendidos por defecto); se guarda y vale con la app cerrada. */
    static void setArrivals(Context c, boolean on) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("arrivals", on).apply();
    }

    private void checkTrip(long now) {
        if (!prefs().getBoolean("arrivals", true)) return;
        TripWatch.Arrival a = trip.check(now, GroupPlaces.load(this));
        saveTrip();
        if (a != null) sendArrival(a);
    }

    /** Guarda el viaje y programa la próxima mirada (al cumplirse la espera después de bajar). */
    private void saveTrip() {
        prefs().edit().putString("trip", trip.save()).apply();
        handler.removeCallbacks(tripCheck);
        long at = trip.nextCheck(System.currentTimeMillis());
        if (at > 0) handler.postDelayed(tripCheck, Math.max(at - System.currentTimeMillis(), 1000));
    }

    private void sendArrival(TripWatch.Arrival a) {
        long now = System.currentTimeMillis() / 1000;
        sendSealed(GroupInbox.ARRIVAL, 0x80000000L + (now & 0x3fffffffL) * 2, now, a.body());
    }

    private void sendSealed(int type, long counter, long now, byte[] body) {
        SharedPreferences p = prefs();
        try {
            byte[] key = Base64.decode(p.getString("key", ""), Base64.NO_WRAP);
            byte[] hello = Base64.decode(p.getString("hello", ""), Base64.NO_WRAP);
            GroupLink.send(GroupInbox.seal(key, hello, type, counter, now, body, iv()));
        } catch (Exception ignored) {
            // sin clave o sin «hola»: el grupo nunca arrancó del todo
        }
    }

    /** Una posición sellada con la clave del grupo: la periódica (BEACON) o la que acompaña a un pedido de ayuda (POSITION). */
    private void sendPosition(Location l, int type, long counter) {
        SharedPreferences p = prefs();
        byte[] key = Base64.decode(p.getString("key", ""), Base64.NO_WRAP);
        byte[] hello = Base64.decode(p.getString("hello", ""), Base64.NO_WRAP);
        if (key.length != 32 || hello.length < GroupInbox.HEADER) return;
        long now = System.currentTimeMillis() / 1000;
        BatteryManager bm = (BatteryManager) getSystemService(BATTERY_SERVICE);
        int battery = bm == null ? -1 : bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
        // Más de 60 m/s (216 km/h) solo en avión; si no, lo que dice la actividad (barco: TripWatch, entre dos terminales de ferry).
        int mode = l.hasSpeed() && l.getSpeed() >= 60 ? GroupInbox.IN_PLANE : trip.onBoat() ? GroupInbox.ON_BOAT : inVehicle || trip.railMode(System.currentTimeMillis()) != 0 ? GroupInbox.IN_VEHICLE : GroupInbox.ON_FOOT;
        byte[] body = GroupInbox.positionBody(l.getLatitude(), l.getLongitude(), l.hasAltitude() ? l.getAltitude() : null, l.hasAccuracy() ? l.getAccuracy() : 0, l.getTime() / 1000, battery, mode);
        try {
            GroupLink.send(GroupInbox.seal(key, hello, type, counter, now, body, iv()));
        } catch (Exception ignored) {
            // Sin clave válida: no sale; los mensajes siguen andando.
        }
    }

    private void applyImpact() {
        if (prefs().getBoolean("impact", false)) startImpact();
        else {
            stopImpact();
            cancelImpact();
        }
    }

    private void startImpact() {
        if (impactListening) return;
        SensorManager sm = (SensorManager) getSystemService(SENSOR_SERVICE);
        if (sm == null) return;
        // El que despierta al procesador, si el teléfono lo tiene: el común puede perder muestras con la pantalla apagada.
        Sensor s = Build.VERSION.SDK_INT >= 21 ? sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER, true) : null;
        if (s == null) s = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        if (s == null) return;
        impactListening = sm.registerListener(impactListener, s, SENSOR_PERIOD_US, SENSOR_BATCH_US, handler);
    }

    private void stopImpact() {
        if (!impactListening) return;
        SensorManager sm = (SensorManager) getSystemService(SENSOR_SERVICE);
        if (sm != null) sm.unregisterListener(impactListener);
        impactListening = false;
    }

    /** Alarma «¿Estás bien?»: si en un minuto nadie toca «Estoy bien», se avisa al grupo. */
    private void askAreYouOk() {
        handler.removeCallbacks(impactTimeout);
        handler.postDelayed(impactTimeout, IMPACT_COUNTDOWN_MS);
        PendingIntent ok = PendingIntent.getService(this, 1, new Intent(this, GroupLinkService.class).setAction(ACTION_IMPACT_OK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent help = PendingIntent.getService(this, 2, new Intent(this, GroupLinkService.class).setAction(ACTION_IMPACT_HELP), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new NotificationCompat.Builder(this, CHANNEL_HELP)
                .setSmallIcon(R.drawable.ic_stat_vikarg)
                .setContentTitle(getString(R.string.group_impact_ask))
                .setContentText(getString(R.string.group_impact_ask_body))
                .setStyle(new NotificationCompat.BigTextStyle().bigText(getString(R.string.group_impact_ask_body)))
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setVibrate(HELP_VIBRATION)
                .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), AudioManager.STREAM_ALARM)
                .setOngoing(true)
                .addAction(0, getString(R.string.group_impact_ok), ok)
                .addAction(0, getString(R.string.group_impact_help), help)
                .build();
        n.flags |= Notification.FLAG_INSISTENT;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(IMPACT_TAG, 0, n);
    }

    private void cancelImpact() {
        handler.removeCallbacks(impactTimeout);
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(IMPACT_TAG, 0);
    }

    /**
     * Avisa al grupo «posible caída o choque» (mensaje rápido de wire.ts) y atrás la ubicación: la última conocida de 15 minutos o menos
     * y la del GPS si llega. Contadores desde 2^31 + segundos: no chocan con los de la web ni con los de la posición periódica.
     * shortcut: el aviso propio no aparece en la lista de la web de este teléfono (la web no recibe lo que sale del servicio); lo dice la notificación.
     */
    private void sendImpact() {
        handler.removeCallbacks(impactTimeout);
        SharedPreferences p = prefs();
        byte[] key = Base64.decode(p.getString("key", ""), Base64.NO_WRAP);
        byte[] hello = Base64.decode(p.getString("hello", ""), Base64.NO_WRAP);
        long now = System.currentTimeMillis() / 1000;
        long counter = 0x80000000L + (now & 0x3fffffffL) * 2;
        try {
            GroupLink.send(GroupInbox.seal(key, hello, GroupInbox.QUICK, counter, now, new byte[] { GroupInbox.IMPACT }, iv()));
        } catch (Exception e) {
            return; // sin clave o sin «hola»: el grupo nunca arrancó del todo
        }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(IMPACT_TAG, 0);
            nm.notify(IMPACT_TAG, 0, new NotificationCompat.Builder(this, CHANNEL_MESSAGES).setSmallIcon(R.drawable.ic_stat_vikarg)
                    .setContentTitle(getString(R.string.group_impact_sent)).setAutoCancel(true).build());
        }
        LocationManager lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        if (lm == null || !hasLocation()) return;
        try {
            Location best = null;
            for (String prov : lm.getProviders(true)) {
                Location l = lm.getLastKnownLocation(prov);
                if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
            }
            if (best != null && System.currentTimeMillis() - best.getTime() <= FIX_MAX_AGE_MS) sendPosition(best, GroupInbox.POSITION, counter + 1);
            String prov = lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ? LocationManager.GPS_PROVIDER : LocationManager.NETWORK_PROVIDER;
            lm.requestSingleUpdate(prov, new LocationListener() {
                @Override
                public void onLocationChanged(Location l) {
                    sendPosition(l, GroupInbox.POSITION, counter + 3);
                }

                @Override
                public void onStatusChanged(String s, int status, Bundle extras) {}

                @Override
                public void onProviderEnabled(String s) {}

                @Override
                public void onProviderDisabled(String s) {}
            }, Looper.getMainLooper());
        } catch (Exception ignored) {
            // Sin permiso o sin proveedor: el aviso ya salió.
        }
    }

    private byte[] iv() {
        byte[] iv = new byte[12];
        random.nextBytes(iv);
        return iv;
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    /**
     * Lo que se lee con la clave: los «hola» dan el nombre de cada compañero (siempre); con la web cerrada, cada mensaje nuevo sale como
     * notificación (con la web abierta la arma la web, que sabe si la pantalla Grupo está a la vista). «Necesito ayuda» suena como alarma
     * siempre, también con la app abierta: la web puede estar en segundo plano con la pantalla apagada.
     */
    private void handle(byte[] packet, boolean webOpen) {
        SharedPreferences p = prefs();
        GroupInbox.Opened o = GroupInbox.open(Base64.decode(p.getString("key", ""), Base64.NO_WRAP), packet);
        if (o == null) return;
        if (o.type == GroupInbox.HELLO) {
            p.edit().putString("member:" + o.origin, o.text()).apply();
            return;
        }
        if (o.type == GroupInbox.WATCH) {
            if (o.expires == 0 || o.expires >= System.currentTimeMillis() / 1000) onWatch();
            return;
        }
        if (o.type == GroupInbox.POSITION || o.type == GroupInbox.BEACON) {
            checkMyPlace(o, webOpen);
            if (o.body.length >= 16) {
                ByteBuffer b = ByteBuffer.wrap(o.body);
                double[] prev = mateFix.get(o.origin);
                long at = (b.getInt(12) & 0xffffffffL) * 1000;
                if (prev == null || at > prev[2]) mateFix.put(o.origin, new double[] {b.getInt(0) / 1e5, b.getInt(4) / 1e5, at});
                checkNear(o.origin);
            }
        }
        if (o.type == GroupInbox.POSITION || o.type == GroupInbox.BEACON || o.type == GroupInbox.TRANSIT || o.type == GroupInbox.ACK || (o.expires > 0 && o.expires < System.currentTimeMillis() / 1000)) return;
        // También lo que llega con la web abierta: lo guardado que trae un compañero al reconectarse no tiene que volver a avisar lo ya visto.
        Set<String> seen = new HashSet<>(p.getStringSet("seen", new HashSet<>()));
        if (!seen.add(o.id())) return;
        // shortcut: al pasar el tope se olvida todo (un repetido podría volver a sonar); con más tráfico, guardar con orden.
        if (seen.size() > MAX_SEEN) seen = new HashSet<>(Collections.singleton(o.id()));
        p.edit().putStringSet("seen", seen).apply();
        if (webOpen && !o.isHelp()) return;
        notifyMessage(o, p.getString("member:" + o.origin, getString(R.string.group_someone)), p.getString("group", ""));
    }

    private void notifyMessage(GroupInbox.Opened o, String name, String group) {
        String title;
        String body;
        String tag;
        if (o.isHelp()) {
            title = getString(helpTitle(o.body[0]), name);
            body = getString(R.string.group_notify_help_body);
            tag = HELP_TAG + o.id();
        } else if (o.type == GroupInbox.ARRIVAL && o.body.length > 1) {
            String text = new String(o.body, 1, o.body.length - 1, java.nio.charset.StandardCharsets.UTF_8);
            String[] fromTo = text.split("\n", 3);
            if (o.body[0] == TripWatch.BOAT) {
                String place = fromTo.length == 2 ? fromTo[0] + ", " + new java.util.Locale("", fromTo[1]).getDisplayCountry() : text;
                title = getString(R.string.group_notify_boat, name, place);
            } else if (o.body[0] == TripWatch.CITY && fromTo.length == 2) {
                title = getString(R.string.group_notify_arrived, name, fromTo[0] + ", " + new java.util.Locale("", fromTo[1]).getDisplayCountry());
            } else if (o.body[0] == TripWatch.LANDED && fromTo.length >= 2) {
                // El país en el idioma del teléfono que recibe: «España», «Spain».
                String country = new java.util.Locale("", fromTo[1]).getDisplayCountry();
                title = fromTo.length == 3 ? getString(R.string.group_notify_landed_city, name, fromTo[2], fromTo[0], country) : getString(R.string.group_notify_landed, name, country, fromTo[0]);
            } else {
                title = o.body[0] == TripWatch.FLIGHT && fromTo.length >= 2 ? getString(R.string.group_notify_flight, name, fromTo[0], fromTo[1]) : getString(R.string.group_notify_arrived, name, text);
            }
            body = getString(R.string.group_notify_message, group);
            tag = "group-arrival-" + o.origin; // la llegada nueva de alguien reemplaza la anterior
        } else if (o.type == GroupInbox.ALERT) {
            title = getString(R.string.group_notify_alert, name);
            body = o.text();
            tag = "group-" + o.id();
        } else {
            title = getString(R.string.group_notify_message, group);
            body = name + ": " + (o.type == GroupInbox.QUICK ? quickText(o.body[0]) : o.text());
            tag = "group"; // los comunes se reemplazan entre sí, como en la web
        }
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(APP_URL + GROUP_URL)).setComponent(new ComponentName(this, MainActivity.class));
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(this, tag.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, o.isHelp() ? CHANNEL_HELP : CHANNEL_MESSAGES)
                .setSmallIcon(R.drawable.ic_stat_vikarg)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(tap)
                .setAutoCancel(true);
        Notification n;
        if (o.isHelp()) {
            // Android 7 o menos, sin canales: el sonido y la vibración van en la notificación.
            b.setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_MAX).setVibrate(HELP_VIBRATION)
                    .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), AudioManager.STREAM_ALARM)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
            n = b.build();
            n.flags |= Notification.FLAG_INSISTENT; // suena hasta que se la toque, se la descarte o se abra la pantalla Grupo
        } else {
            n = b.build();
        }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(tag, 0, n);
    }

    /** «Alan pide ayuda» o «Alan llamó a emergencias / a una ambulancia / a los bomberos». */
    private static int helpTitle(byte code) {
        switch (code) {
            case GroupInbox.CALLED_EMERGENCY:
                return R.string.group_notify_called_emergency;
            case GroupInbox.CALLED_HEALTH:
                return R.string.group_notify_called_health;
            case GroupInbox.CALLED_FIRE:
                return R.string.group_notify_called_fire;
            case GroupInbox.IMPACT:
                return R.string.group_notify_impact;
            default:
                return R.string.group_notify_help;
        }
    }

    private String quickText(byte code) {
        switch (code) {
            case GroupInbox.OK:
                return getString(R.string.group_quick_ok);
            case GroupInbox.STOP_HERE:
                return getString(R.string.group_quick_stop_here);
            case GroupInbox.COMING_BACK:
                return getString(R.string.group_quick_coming_back);
            default:
                return getString(R.string.group_quick_need_help);
        }
    }

    private Notification notification() {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pi = open == null ? null : PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_vikarg)
                .setContentTitle(getString(R.string.group_title))
                .setContentText(getResources().getQuantityString(R.plurals.group_nearby, connected, connected))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(pi)
                .build();
    }

    private void refresh() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null && instance != null) nm.notify(NOTIFICATION_ID, notification());
    }
}
