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
 */
public class GroupLinkService extends Service {

    static final String PREFS = "group_link";
    private static final String CHANNEL = "modo-grupo";
    private static final String CHANNEL_MESSAGES = "modo-grupo-mensajes";
    private static final String CHANNEL_HELP = "modo-grupo-ayuda";
    private static final String HELP_TAG = "group-help-";
    private static final long[] HELP_VIBRATION = { 0, 800, 400, 800, 400, 800 };
    private static final int NOTIFICATION_ID = 7302;
    private static final String APP_URL = "https://mazzalaialan.github.io/SurvTools/";
    private static final String GROUP_URL = "#/first-aid/group";
    /** Tope de identificadores ya notificados (el reenvío al reconectarse repite paquetes). */
    private static final int MAX_SEEN = 300;
    private static GroupLink.Listener webListener;
    private static GroupLinkService instance;
    private int connected;
    /** Cada cuánto se manda la posición propia; la posición más vieja que esto no se manda (puede ser otro lugar). */
    private static final long BEACON_EVERY_MS = 3 * 60_000;
    private static final long FIX_MAX_AGE_MS = 15 * 60_000;
    /** Cuánto se espera al GPS antes de usar la última conocida (bajo techo no responde). */
    private static final long FIX_TIMEOUT_MS = 30_000;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final SecureRandom random = new SecureRandom();
    private final Runnable beaconTick = new Runnable() {
        @Override
        public void run() {
            requestBeacon();
            handler.postDelayed(this, BEACON_EVERY_MS);
        }
    };
    private LocationListener pendingFix;
    private Set<String> lastPeers = new HashSet<>();

    /** key: la clave AES del grupo en base64 (vacía si la web no la mandó); group: el nombre del grupo para las notificaciones. */
    static void save(Context c, GroupLink.Config config, String key, String group) {
        SharedPreferences p = c.getSharedPreferences(PREFS, MODE_PRIVATE);
        SharedPreferences.Editor e = p.edit();
        if (!key.equals(p.getString("key", ""))) {
            // Otro grupo: lo guardado y los nombres del anterior no sirven.
            for (String k : p.getAll().keySet()) if (k.startsWith("member:")) e.remove(k);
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
                // Alguien nuevo: que vea enseguida dónde estamos; después, cada 3 minutos mientras haya alguien.
                handler.removeCallbacks(beaconTick);
                if (fresh) handler.post(beaconTick);
                else if (connected > 0) handler.postDelayed(beaconTick, BEACON_EVERY_MS);
                GroupLink.Listener l = webListener;
                if (l != null) l.onPeers(peers);
            }
        });
        GroupLink.start(this, config);
        startRelay(this);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(beaconTick);
        stopFix();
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
        if (connected == 0 || pendingFix != null || !prefs().getBoolean("share", true) || !hasLocation() || prefs().getString("hello", "").isEmpty()) return;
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
            if (best != null && System.currentTimeMillis() - best.getTime() <= FIX_MAX_AGE_MS) sendBeacon(best);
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
        SharedPreferences p = prefs();
        if (!p.getBoolean("share", true)) return; // se apagó mientras se esperaba al GPS
        byte[] key = Base64.decode(p.getString("key", ""), Base64.NO_WRAP);
        byte[] hello = Base64.decode(p.getString("hello", ""), Base64.NO_WRAP);
        if (key.length != 32 || hello.length < GroupInbox.HEADER) return;
        long now = System.currentTimeMillis() / 1000;
        BatteryManager bm = (BatteryManager) getSystemService(BATTERY_SERVICE);
        int battery = bm == null ? -1 : bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
        byte[] body = GroupInbox.positionBody(l.getLatitude(), l.getLongitude(), l.hasAltitude() ? l.getAltitude() : null, l.hasAccuracy() ? l.getAccuracy() : 0, l.getTime() / 1000, battery);
        byte[] iv = new byte[12];
        random.nextBytes(iv);
        try {
            GroupLink.send(GroupInbox.seal(key, hello, GroupInbox.BEACON, now, now, body, iv));
        } catch (Exception ignored) {
            // Sin clave válida: no sale; los mensajes siguen andando.
        }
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
        if (o.type == GroupInbox.POSITION || o.type == GroupInbox.BEACON || o.type == GroupInbox.ACK || (o.expires > 0 && o.expires < System.currentTimeMillis() / 1000)) return;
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
            title = getString(R.string.group_notify_help, name);
            body = getString(R.string.group_notify_help_body);
            tag = HELP_TAG + o.id();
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
