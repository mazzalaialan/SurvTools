package ar.vikarg.survtools;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.StepsRecord;
import android.net.Uri;
import android.os.Build;
import android.os.OutcomeReceiver;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Resumen del día (pedido del dueño, 2026-12-08), etapa 1: a la hora elegida (21 por defecto, hora del teléfono) lee de Health Connect los
 * pasos del día y manda una notificación local. Corre del lado nativo porque a esa hora la app suele estar cerrada: una alarma del sistema
 * despierta a DailySummaryReceiver, que lee, avisa y deja programada la del día siguiente. Sin red ni servidor.
 *
 * Los pasos salen de Health Connect sumados (aggregate de STEPS_COUNT_TOTAL): junta lo del reloj y lo del teléfono sin contar dos veces.
 * Leer con la app cerrada pide el permiso de segundo plano (Android 15, o Health Connect actualizado en Android 14): sin él la lectura falla y
 * la notificación lo dice. Los textos llegan ya traducidos desde la app (configure), con {steps}, {pct} y {goal} para completar acá.
 *
 * Respaldo (etapa 2): si Health Connect falla o da 0, el contador de pasos del teléfono (PhoneSteps), con su punto de partida anotado a
 * la medianoche.
 *
 * Etapa 4: «Mañana en casa» (HomeForecast), la mínima, la máxima y la alerta vigente en el waypoint «Casa», bajadas en paralelo con la
 * lectura de los pasos.
 *
 * La alarma es inexacta (una ventana de 10 minutos): no hace falta el permiso de alarmas exactas y Android la junta con otras para gastar menos.
 */
final class DailySummary {

    static final String BACKGROUND_PERMISSION = "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND";
    static final String ACTION_FIRE = "ar.vikarg.survtools.DAILY_SUMMARY";
    /** Alarma de la medianoche: anota cuánto marca el contador de pasos del teléfono al empezar el día (respaldo, ver PhoneSteps). */
    static final String ACTION_BASELINE = "ar.vikarg.survtools.DAILY_SUMMARY_BASELINE";
    private static final String PREFS = "daily_summary";
    private static final String CHANNEL = "daily-summary";
    /** Fuera de los números de los avisos locales de la app (idForTag llega a 2.000.000.000; los diarios, desde 2.100.000.000). */
    private static final int NOTIFICATION_ID = 2_140_000_000;
    private static final int REQUEST_DAILY = 7301, REQUEST_TEST = 7302, REQUEST_OPEN = 7303, REQUEST_MIDNIGHT = 7304;
    private static final long WINDOW_MS = 10 * 60 * 1000L;
    /** Adónde lleva tocar la notificación: la ficha «Hoy» de Entrenamiento y Salud (incomingLink.ts la atiende). */
    private static final String OPEN_URL = "https://mazzalaialan.github.io/SurvTools/#/training/today";

    private DailySummary() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static PendingIntent alarmIntent(Context c, int request) {
        Intent i = new Intent(c, DailySummaryReceiver.class).setAction(ACTION_FIRE);
        // La de prueba no reprograma: si no, mover la del día siguiente dependería de cuándo se probó.
        i.putExtra("test", request == REQUEST_TEST);
        return PendingIntent.getBroadcast(c, request, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** La próxima vez que toca la hora `hour`:00 del teléfono (hoy si todavía no pasó, si no mañana). */
    static long nextAt(int hour, ZonedDateTime now) {
        ZonedDateTime t = now.toLocalDate().atTime(hour, 0).atZone(now.getZone());
        if (!t.isAfter(now)) t = now.toLocalDate().plusDays(1).atTime(hour, 0).atZone(now.getZone());
        return t.toInstant().toEpochMilli();
    }

    private static PendingIntent midnightIntent(Context c) {
        Intent i = new Intent(c, DailySummaryReceiver.class).setAction(ACTION_BASELINE);
        return PendingIntent.getBroadcast(c, REQUEST_MIDNIGHT, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * Programa (o saca, si está apagado) la alarma del próximo resumen y la de la medianoche del respaldo. Se llama al configurar, al
     * reiniciar el teléfono y al cambiar la hora.
     */
    static void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent pi = alarmIntent(c, REQUEST_DAILY);
        PendingIntent mid = midnightIntent(c);
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("enabled", false)) {
            am.cancel(pi);
            am.cancel(mid);
            return;
        }
        ZonedDateTime now = ZonedDateTime.now(ZoneId.systemDefault());
        long at = nextAt(p.getInt("hour", 21), now);
        am.setWindow(AlarmManager.RTC_WAKEUP, at, WINDOW_MS, pi);
        // Despierta al teléfono: cierra el día que terminó (su total y la meta, para la racha) y arranca el contador del nuevo.
        am.setWindow(AlarmManager.RTC_WAKEUP, nextAt(0, now), WINDOW_MS, mid);
        p.edit().putLong("nextAt", at).apply();
    }

    /**
     * La alarma de la medianoche (pedido del dueño, 2026-12-08: la meta se cumple o no hasta las 00, aunque el aviso sea a las 21): cierra
     * el día que terminó con su total (Health Connect o, de respaldo, el teléfono) y la meta de ese momento en el historial `days`, y anota
     * el punto de partida del contador del teléfono para el día nuevo. El historial es la base de la racha (lo lee la app con `status`).
     */
    static void baseline(Context c, Done done) {
        SharedPreferences p = prefs(c);
        ZoneId zone = ZoneId.systemDefault();
        LocalDate today = LocalDate.now(zone);
        LocalDate yesterday = today.minusDays(1);
        Instant from = yesterday.atStartOfDay(zone).toInstant(), to = today.atStartOfDay(zone).toInstant();
        readHealth(c, from, to, (health, error) -> PhoneSteps.read(c, value -> {
            try {
                long phone = PhoneSteps.stepsToday(yesterday.toString(), p.getString("baseDay", null), p.getLong("baseValue", 0), value);
                long[] pick = PhoneSteps.choose(health, phone);
                if (pick[0] >= 0) {
                    String days = DayLog.put(p.getString("days", null), yesterday.toString(), pick[0], pick[1] == 1, p.getInt("goal", 7500));
                    p.edit().putString("days", days).apply();
                }
                PhoneSteps.saveBase(p, value);
            } finally {
                done.run();
            }
        }));
    }

    /** Para probar con la app cerrada: un resumen dentro de `seconds` segundos (sin tocar el de todos los días). */
    static void scheduleTest(Context c, int seconds) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        long at = System.currentTimeMillis() + seconds * 1000L;
        am.setWindow(AlarmManager.RTC_WAKEUP, at, 60 * 1000L, alarmIntent(c, REQUEST_TEST));
    }

    interface Done {
        void run();
    }

    interface HealthResult {
        void accept(long steps, String error);
    }

    /**
     * Lee los pasos desde la medianoche del teléfono hasta ahora (Health Connect y, de respaldo, el contador del teléfono) y manda la
     * notificación (`test`: también con 0 pasos); `done` se llama siempre al final.
     */
    static void run(Context c, boolean test, Done done) {
        ZoneId zone = ZoneId.systemDefault();
        long started = System.currentTimeMillis();
        Future<HomeForecast.Fetched> forecast = HomeForecast.start(prefs(c));
        readHealth(c, LocalDate.now(zone).atStartOfDay(zone).toInstant(), Instant.now(), (health, error) -> PhoneSteps.read(c, value -> {
            SharedPreferences p = prefs(c);
            long phone = PhoneSteps.stepsToday(PhoneSteps.today(), p.getString("baseDay", null), p.getLong("baseValue", 0), value);
            long[] pick = PhoneSteps.choose(health, phone);
            String weather = "";
            try {
                weather = HomeForecast.text(p, forecast, HomeForecast.WAIT_MS - (System.currentTimeMillis() - started));
            } catch (RuntimeException ignored) {
                // El clima es un agregado: si falla, el resumen de pasos sale igual.
            }
            finish(c, pick[0], pick[1] == 1, error, weather, test, done);
        }));
    }

    @SuppressLint("NewApi")
    private static void readHealth(Context c, Instant from, Instant to, HealthResult done) {
        HealthConnectManager hc = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE ? c.getSystemService(HealthConnectManager.class) : null;
        if (hc == null) {
            done.accept(-1, "unavailable");
            return;
        }
        AggregateRecordsRequest<Long> req = new AggregateRecordsRequest.Builder<Long>(
            new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build()
        )
            .addAggregationType(StepsRecord.STEPS_COUNT_TOTAL)
            .build();
        try {
            hc.aggregate(req, Executors.newSingleThreadExecutor(), new OutcomeReceiver<AggregateRecordsResponse<Long>, HealthConnectException>() {
                @Override
                public void onResult(AggregateRecordsResponse<Long> r) {
                    Long steps = r.get(StepsRecord.STEPS_COUNT_TOTAL);
                    done.accept(steps != null ? steps : 0, null);
                }

                @Override
                public void onError(HealthConnectException e) {
                    done.accept(-1, "hc-" + e.getErrorCode());
                }
            });
        } catch (RuntimeException e) {
            // Sin el permiso de pasos Health Connect tira SecurityException en vez de llamar a onError.
            done.accept(-1, e.getClass().getSimpleName());
        }
    }

    private static void finish(Context c, long steps, boolean fromPhone, String error, String weather, boolean test, Done done) {
        try {
            SharedPreferences p = prefs(c);
            p.edit()
                .putLong("lastRun", System.currentTimeMillis())
                .putLong("lastSteps", steps)
                .putBoolean("lastPhone", fromPhone)
                .putString("lastError", error)
                .putString("lastWeather", weather)
                .apply();
            notify(c, p, steps, fromPhone, weather, test);
        } finally {
            done.run();
        }
    }

    private static String fill(String template, SharedPreferences p, long steps) {
        Locale loc = Locale.forLanguageTag(p.getString("lang", "es"));
        NumberFormat nf = NumberFormat.getIntegerInstance(loc);
        int goal = p.getInt("goal", 7500);
        long pct = goal > 0 ? Math.round(steps * 100.0 / goal) : 0;
        return template.replace("{steps}", nf.format(steps)).replace("{goal}", nf.format(goal)).replace("{pct}", nf.format(pct));
    }

    /** Largo del paso estimado con la altura (41,5 % de la altura, la estimación habitual de los podómetros); el mismo que today.ts. */
    static final double STRIDE_OF_HEIGHT = 0.415;

    /** Kilómetros caminados estimados por los pasos y la altura (cm); -1 sin altura. */
    static double distanceKm(long steps, int heightCm) {
        if (heightCm < 50) return -1;
        return steps * heightCm / 100.0 * STRIDE_OF_HEIGHT / 1000.0;
    }

    /**
     * Lo que se suma al texto (etapa 3): la distancia estimada (con la altura cargada en la app) y la racha: «N días seguidos» si hoy ya
     * cumplió la meta, o, si todavía no y venía de una racha, cuántos pasos le faltan para no cortarla.
     */
    private static String extras(SharedPreferences p, long steps) {
        Locale loc = Locale.forLanguageTag(p.getString("lang", "es"));
        StringBuilder out = new StringBuilder();
        double km = distanceKm(steps, p.getInt("heightCm", 0));
        String distance = p.getString("distance", "");
        if (km >= 0 && !distance.isEmpty()) {
            NumberFormat nf = NumberFormat.getNumberInstance(loc);
            nf.setMaximumFractionDigits(1);
            nf.setMinimumFractionDigits(1);
            out.append(' ').append(distance.replace("{km}", nf.format(km)));
        }
        int goal = p.getInt("goal", 7500);
        LocalDate today = LocalDate.now(ZoneId.systemDefault());
        String days = p.getString("days", null);
        NumberFormat nf = NumberFormat.getIntegerInstance(loc);
        if (steps >= goal) {
            int n = DayLog.streak(days, today, steps, goal);
            String t = p.getString("streak", "");
            if (n >= 2 && !t.isEmpty()) out.append(' ').append(t.replace("{n}", nf.format(n)));
        } else {
            int before = DayLog.streak(days, today, 0, goal);
            String t = p.getString("streakAtRisk", "");
            if (before >= 1 && !t.isEmpty()) out.append(' ').append(t.replace("{n}", nf.format(before)).replace("{left}", nf.format(goal - steps)));
        }
        return out.toString();
    }

    private static void notify(Context c, SharedPreferences p, long steps, boolean fromPhone, String weather, boolean test) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        // Un día sin ningún paso registrado (reloj sin sincronizar, teléfono en un cajón) no se avisa: sería ruido. La prueba avisa siempre
        // (de madrugada el día recién empieza y daría 0: sin aviso parecería que no anduvo). Con el clima de mañana avisa igual.
        if (steps == 0 && !test && weather.isEmpty()) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, p.getString("channel", "Resumen del día"), NotificationManager.IMPORTANCE_DEFAULT));
        String body = steps < 0 ? p.getString("bodyFailed", "") : fill(p.getString("body", "{steps}"), p, steps);
        if (steps >= 0 && fromPhone) body += " " + p.getString("fromPhone", "");
        if (steps > 0) body += extras(p, steps);
        // Mañana en casa (etapa 4): en un renglón aparte. Sin pasos, solo el clima.
        if (!weather.isEmpty()) body = steps == 0 && !test ? weather : body + "\n" + weather;
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(OPEN_URL)).setComponent(new ComponentName(c, MainActivity.class));
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, REQUEST_OPEN, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_vikarg)
            .setColor(c.getColor(R.color.notification_color))
            .setContentTitle(p.getString("title", ""))
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(tap)
            .setAutoCancel(true)
            .build();
        nm.notify(NOTIFICATION_ID, n);
    }
}
