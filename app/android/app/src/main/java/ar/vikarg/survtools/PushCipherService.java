package ar.vikarg.survtools;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Avisos de FCM con el texto real, cifrados (punto 30; server/src/fcm.ts). El servidor manda un mensaje de solo datos `{ v, iv, ct }`
 * cifrado con AES-256-GCM con la clave de este teléfono (la guarda PushKeyPlugin); acá se descifra y se muestra con su título, texto,
 * etiqueta, vibración y pantalla (la misma tabla que la web: `pushNotice` en format.ts). Google solo ve bytes cifrados.
 * Si no se puede descifrar (clave perdida o cambiada), se muestra el aviso genérico, que abre «Avisos recibidos».
 * Lo que no viene cifrado (servidor viejo, APK sin clave) sigue por el servicio del plugin, como antes.
 */
public class PushCipherService extends MessagingService {

    static final String PREFS = "push_cipher";
    private static final String APP_URL = "https://mazzalaialan.github.io/SurvTools/";
    private static final String CHANNEL = "vikarg-avisos";
    private static final String CHANNEL_URGENT = "vikarg-avisos-urgentes";

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        Map<String, String> data = message.getData();
        if (!data.containsKey("ct")) {
            super.onMessageReceived(message);
            return;
        }
        JSONObject notice = open(this, data);
        if (notice == null) notice = generic(this);
        show(this, notice);
    }

    /** `null` si falta la clave o no corresponde (la etiqueta de GCM no coincide). */
    static JSONObject open(Context c, Map<String, String> data) {
        String key = prefs(c).getString("key", null);
        if (key == null || !"1".equals(data.get("v"))) return null;
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(Base64.decode(key, Base64.DEFAULT), "AES"), new GCMParameterSpec(128, Base64.decode(data.get("iv"), Base64.DEFAULT)));
            return new JSONObject(new String(cipher.doFinal(Base64.decode(data.get("ct"), Base64.DEFAULT)), StandardCharsets.UTF_8));
        } catch (Exception e) {
            return null;
        }
    }

    private static JSONObject generic(Context c) {
        try {
            return new JSONObject().put("title", c.getString(R.string.notif_title)).put("body", c.getString(R.string.notif_body_new)).put("url", "#/notifications").put("tag", "vikarg-alerts");
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static void show(Context c, JSONObject n) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        String tag = n.optString("tag", "vikarg-alerts");
        // Dejó de llover: se saca el aviso de esa etiqueta y no se muestra nada.
        if (n.optBoolean("close")) {
            nm.cancel(tag, 0);
            return;
        }
        JSONArray vibrate = n.optJSONArray("vibrate");
        // En Android 8 o más la vibración es del canal: los avisos con vibración (urgentes) van por un canal propio.
        String channel = vibrate != null ? CHANNEL_URGENT : CHANNEL;
        if (Build.VERSION.SDK_INT < 26) {
            // Sin canales: la vibración va en el aviso.
        } else if (vibrate != null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_URGENT, c.getString(R.string.notif_channel_urgent), NotificationManager.IMPORTANCE_HIGH);
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[] { 0, 500, 200, 500, 200, 500 });
            nm.createNotificationChannel(ch);
        } else {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.notif_channel), NotificationManager.IMPORTANCE_DEFAULT));
        }
        String body = n.optString("body");
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(APP_URL + n.optString("url"))).setComponent(new ComponentName(c, MainActivity.class));
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, tag.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_stat_vikarg)
            .setColor(c.getColor(R.color.notification_color))
            .setContentTitle(n.optString("title"))
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(tap)
            .setAutoCancel(true)
            // Como `renotify` en la web: reemplazar un aviso de la misma etiqueta no vuelve a sonar, salvo que se pida.
            .setOnlyAlertOnce(!n.optBoolean("renotify"))
            .setSilent(n.optBoolean("silent"));
        if (vibrate != null) b.setVibrate(new long[] { 0, 500, 200, 500, 200, 500 }).setPriority(NotificationCompat.PRIORITY_HIGH);
        if (n.optBoolean("sticky")) b.setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_MAX);
        nm.notify(tag, 0, b.build());
    }

    /** La clave del teléfono, para PushKeyPlugin. */
    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, MODE_PRIVATE);
    }
}
