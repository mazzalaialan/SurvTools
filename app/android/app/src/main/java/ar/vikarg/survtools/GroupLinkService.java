package ar.vikarg.survtools;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import java.util.ArrayList;
import java.util.HashSet;

/**
 * Servicio en primer plano del modo grupo (GroupLink): mantiene Nearby andando con la pantalla apagada. La configuración queda en
 * SharedPreferences: en la etapa 0, MIUI cerró la app aunque estuviera en «Sin restricciones», y Android volvió a crear el servicio
 * (START_STICKY), que sigue con la misma configuración.
 */
public class GroupLinkService extends Service {

    static final String PREFS = "group_link";
    private static final String CHANNEL = "modo-grupo";
    private static final int NOTIFICATION_ID = 7302;
    private static GroupLink.Listener webListener;
    private static GroupLinkService instance;
    private int connected;

    static void save(Context c, GroupLink.Config config) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit()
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
                startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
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
            }

            @Override
            public void onPeers(ArrayList<String> peers) {
                connected = peers.size();
                refresh();
                GroupLink.Listener l = webListener;
                if (l != null) l.onPeers(peers);
            }
        });
        GroupLink.start(this, config);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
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
