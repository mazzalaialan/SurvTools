package ar.vikarg.survtools;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.health.connect.AggregateRecordsGroupedByDurationResponse;
import android.health.connect.AggregateRecordsGroupedByPeriodResponse;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.HealthConnectException;
import android.health.connect.LocalTimeRangeFilter;
import android.health.connect.HealthConnectManager;
import android.health.connect.HealthPermissions;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.ExerciseRoute;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.StepsRecord;
import android.os.Build;
import android.os.OutcomeReceiver;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/**
 * Health Connect (pedido del dueño, 2026-12-07): leer lo que un reloj dejó guardado, para pegarlo a una salida. Con el Redmi Watch 5 Lite,
 * Mi Fitness escribe el pulso (uno por segundo) y la ruta del GPS del reloj solo de los entrenamientos que se inician en el reloj; los pasos van
 * en bloques de media hora y llegan con horas de atraso. No es en vivo: para eso está la banda de pecho (HeartLogPlugin).
 *
 * Usa la API de Health Connect del propio sistema (android.health.connect, Android 14 o más nuevo): se llama desde Java sin dependencias.
 * En Android 13 o anterior Health Connect es una app aparte con otra biblioteca (Kotlin): por ahora no se usa ahí (`available: false`).
 *
 * También el sueño (ficha Sueño de Entrenamiento y Salud): las noches con sus etapas (despierto, liviano, profundo, REM), con su propio permiso.
 *
 * Todo queda en el teléfono: no se manda nada al servidor. Solo lectura.
 *
 * La ruta de un entrenamiento que escribió otra app (Mi Fitness) no viene con la sesión: hace falta el permiso de «todas las rutas»
 * (READ_EXERCISE_ROUTES, Health Connect más nuevo) o que la persona acepte esa ruta en un cartel del sistema (ACTION_REQUEST_EXERCISE_ROUTE).
 * `readRoute` prueba lo primero y, si no alcanza, muestra el cartel.
 */
// Todo lo de Health Connect corre solo con Android 14 o más nuevo: manager() da null antes y cada método lo revisa primero.
@SuppressLint("NewApi")
@CapacitorPlugin(
    name = "HealthLink",
    permissions = {
        @Permission(alias = "exercise", strings = { HealthPermissions.READ_EXERCISE }),
        @Permission(alias = "heartRate", strings = { HealthPermissions.READ_HEART_RATE }),
        @Permission(alias = "routes", strings = { HealthPermissions.READ_EXERCISE_ROUTES }),
        @Permission(alias = "sleep", strings = { HealthPermissions.READ_SLEEP }),
        // Resumen del día (DailySummary): los pasos y leerlos con la app cerrada. El de segundo plano es de Android 15 (o de Health Connect
        // actualizado en Android 14): va como texto porque la constante no existe en Android 14.
        @Permission(alias = "steps", strings = { HealthPermissions.READ_STEPS }),
        @Permission(alias = "background", strings = { DailySummary.BACKGROUND_PERMISSION }),
    }
)
public class HealthLinkPlugin extends Plugin {

    private static final int PAGE = 1000;
    private final Executor executor = Executors.newSingleThreadExecutor();

    private static boolean supported() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE;
    }

    /** Hay Health Connect (Android 14 o más nuevo). */
    private boolean available() {
        return supported() && Hc.manager(getContext()) != null;
    }

    private String state(String alias) {
        return getPermissionState(alias).toString().toLowerCase();
    }

    private JSObject statusObject() {
        JSObject ret = new JSObject();
        boolean available = available();
        ret.put("available", available);
        if (available) {
            JSObject p = new JSObject();
            p.put("exercise", state("exercise"));
            p.put("heartRate", state("heartRate"));
            p.put("routes", state("routes"));
            p.put("sleep", state("sleep"));
            p.put("steps", state("steps"));
            p.put("background", state("background"));
            ret.put("permissions", p);
        }
        return ret;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject());
    }

    /**
     * Pide permisos de lectura: por defecto entrenamientos, pulso y rutas (el de rutas puede no existir en Health Connect viejo: se ignora);
     * con `only: "sleep"`, solo el del sueño (lo pide la ficha Sueño); con `only: "steps"`, los pasos y leer en segundo plano (resumen del día).
     */
    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (!available()) {
            call.resolve(statusObject());
            return;
        }
        String only = call.getString("only");
        String[] aliases = "sleep".equals(only)
            ? new String[] { "sleep" }
            : "steps".equals(only) ? new String[] { "steps", "background" } : new String[] { "exercise", "heartRate", "routes" };
        requestPermissionForAliases(aliases, call, "accessDone");
    }

    @PermissionCallback
    private void accessDone(PluginCall call) {
        call.resolve(statusObject());
    }

    /** Abre los permisos de VikArg en Health Connect (para dar o sacar acceso después). */
    @PluginMethod
    public void openSettings(PluginCall call) {
        if (!available()) {
            call.reject("unavailable");
            return;
        }
        Intent i = new Intent(HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS);
        i.putExtra(Intent.EXTRA_PACKAGE_NAME, getContext().getPackageName());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    private Instant instant(PluginCall call, String key) {
        // Un Date.now() llega como Long y getDouble() da null para eso: se lee el número sea cual sea su tipo.
        double ms = call.getData().optDouble(key, Double.NaN);
        return Double.isNaN(ms) ? null : Instant.ofEpochMilli((long) ms);
    }

    /** Lee todas las páginas de un tipo de dato en el rango; `done` recibe la lista o null si falló (y la llamada ya quedó rechazada). */
    private <T> void readAll(PluginCall call, Class<T> type, Instant from, Instant to, Consumer<List<T>> done) {
        Hc.readAll(getContext(), executor, call, type, from, to, done);
    }

    private boolean checkRange(PluginCall call, Instant from, Instant to) {
        if (!available()) {
            call.reject("unavailable");
            return false;
        }
        if (from == null || to == null || !to.isAfter(from)) {
            call.reject("bad-range");
            return false;
        }
        return true;
    }

    /** Entrenamientos que se cruzan con [from, to] (ms): id, app de origen, tipo, título, inicio, fin y si tiene ruta. */
    @PluginMethod
    public void readSessions(PluginCall call) {
        Instant from = instant(call, "from"), to = instant(call, "to");
        if (!checkRange(call, from, to)) return;
        if (getPermissionState("exercise") != PermissionState.GRANTED) {
            call.reject("no-permission");
            return;
        }
        readAll(call, ExerciseSessionRecord.class, from, to, (list) -> {
            JSArray arr = new JSArray();
            for (ExerciseSessionRecord s : list) {
                JSObject o = new JSObject();
                o.put("id", s.getMetadata().getId());
                o.put("origin", s.getMetadata().getDataOrigin().getPackageName());
                o.put("type", s.getExerciseType());
                o.put("title", s.getTitle() != null ? s.getTitle().toString() : null);
                o.put("start", s.getStartTime().toEpochMilli());
                o.put("end", s.getEndTime().toEpochMilli());
                o.put("hasRoute", s.hasRoute());
                arr.put(o);
            }
            JSObject ret = new JSObject();
            ret.put("sessions", arr);
            call.resolve(ret);
        });
    }

    /** Pulso entre from y to (ms), aplanado como `[ms, lpm, ms, lpm, …]` (el mismo formato que HeartLogPlugin), ordenado por hora. */
    @PluginMethod
    public void readHeartRate(PluginCall call) {
        Instant from = instant(call, "from"), to = instant(call, "to");
        if (!checkRange(call, from, to)) return;
        if (getPermissionState("heartRate") != PermissionState.GRANTED) {
            call.reject("no-permission");
            return;
        }
        readAll(call, HeartRateRecord.class, from, to, (list) -> {
            List<long[]> samples = new ArrayList<>();
            for (HeartRateRecord r : list) {
                for (HeartRateRecord.HeartRateSample s : r.getSamples()) {
                    Instant t = s.getTime();
                    if (t.isBefore(from) || t.isAfter(to)) continue;
                    samples.add(new long[] { t.toEpochMilli(), s.getBeatsPerMinute() });
                }
            }
            samples.sort((a, b) -> Long.compare(a[0], b[0]));
            JSArray arr = new JSArray();
            for (long[] s : samples) {
                arr.put(s[0]);
                arr.put(s[1]);
            }
            JSObject ret = new JSObject();
            ret.put("samples", arr);
            call.resolve(ret);
        });
    }

    /**
     * Sueño que se cruza con [from, to] (ms): cada noche con id, app de origen, inicio, fin y sus etapas aplanadas `[inicio ms, fin ms, tipo, …]`
     * (tipos de SleepSessionRecord.StageType: 1 despierto, 2 dormido sin detalle, 3 fuera de la cama, 4 liviano, 5 profundo, 6 REM,
     * 7 despierto en la cama, 0 desconocido).
     */
    @PluginMethod
    public void readSleep(PluginCall call) {
        Instant from = instant(call, "from"), to = instant(call, "to");
        if (!checkRange(call, from, to)) return;
        if (getPermissionState("sleep") != PermissionState.GRANTED) {
            call.reject("no-permission");
            return;
        }
        readAll(call, SleepSessionRecord.class, from, to, (list) -> {
            JSArray arr = new JSArray();
            for (SleepSessionRecord s : list) {
                JSObject o = new JSObject();
                o.put("id", s.getMetadata().getId());
                o.put("origin", s.getMetadata().getDataOrigin().getPackageName());
                o.put("start", s.getStartTime().toEpochMilli());
                o.put("end", s.getEndTime().toEpochMilli());
                JSArray st = new JSArray();
                for (SleepSessionRecord.Stage g : s.getStages()) {
                    st.put(g.getStartTime().toEpochMilli());
                    st.put(g.getEndTime().toEpochMilli());
                    st.put(g.getType());
                }
                o.put("stages", st);
                arr.put(o);
            }
            JSObject ret = new JSObject();
            ret.put("nights", arr);
            call.resolve(ret);
        });
    }

    /**
     * Pasos por hora entre from y to (ms), sumados por Health Connect (reloj y teléfono sin contar dos veces): `buckets` aplanado como
     * `[inicio ms, pasos, …]`, solo las horas con datos. Para la ficha «Hoy» (pasos por hora desde la medianoche).
     */
    @PluginMethod
    public void readStepsByHour(PluginCall call) {
        Instant from = instant(call, "from"), to = instant(call, "to");
        if (!checkRange(call, from, to)) return;
        if (getPermissionState("steps") != PermissionState.GRANTED) {
            call.reject("no-permission");
            return;
        }
        AggregateRecordsRequest<Long> req = new AggregateRecordsRequest.Builder<Long>(
            new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build()
        )
            .addAggregationType(StepsRecord.STEPS_COUNT_TOTAL)
            .build();
        Hc.manager(getContext()).aggregateGroupByDuration(req, Duration.ofHours(1), executor, new OutcomeReceiver<List<AggregateRecordsGroupedByDurationResponse<Long>>, HealthConnectException>() {
            @Override
            public void onResult(List<AggregateRecordsGroupedByDurationResponse<Long>> list) {
                JSArray arr = new JSArray();
                for (AggregateRecordsGroupedByDurationResponse<Long> r : list) {
                    Long n = r.get(StepsRecord.STEPS_COUNT_TOTAL);
                    if (n == null || n == 0) continue;
                    arr.put(r.getStartTime().toEpochMilli());
                    arr.put((long) n);
                }
                JSObject ret = new JSObject();
                ret.put("buckets", arr);
                call.resolve(ret);
            }

            @Override
            public void onError(HealthConnectException e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "health-connect", String.valueOf(e.getErrorCode()));
            }
        });
    }

    /**
     * Pasos de cada día (hora local del teléfono) de los últimos `days` días, hoy incluido hasta ahora: `days` como `{"AAAA-MM-DD": pasos}`,
     * solo los días con datos. Para el promedio de 7 días y para completar la racha con los días de antes de prender el resumen.
     */
    @PluginMethod
    public void readStepsByDay(PluginCall call) {
        if (!available()) {
            call.reject("unavailable");
            return;
        }
        if (getPermissionState("steps") != PermissionState.GRANTED) {
            call.reject("no-permission");
            return;
        }
        Integer days = call.getInt("days", 30);
        int n = days == null ? 30 : Math.max(1, Math.min(60, days));
        LocalDate today = LocalDate.now(ZoneId.systemDefault());
        AggregateRecordsRequest<Long> req = new AggregateRecordsRequest.Builder<Long>(
            new LocalTimeRangeFilter.Builder().setStartTime(today.minusDays(n - 1).atStartOfDay()).setEndTime(today.plusDays(1).atStartOfDay()).build()
        )
            .addAggregationType(StepsRecord.STEPS_COUNT_TOTAL)
            .build();
        Hc.manager(getContext()).aggregateGroupByPeriod(req, Period.ofDays(1), executor, new OutcomeReceiver<List<AggregateRecordsGroupedByPeriodResponse<Long>>, HealthConnectException>() {
            @Override
            public void onResult(List<AggregateRecordsGroupedByPeriodResponse<Long>> list) {
                JSObject out = new JSObject();
                for (AggregateRecordsGroupedByPeriodResponse<Long> r : list) {
                    Long steps = r.get(StepsRecord.STEPS_COUNT_TOTAL);
                    if (steps != null && steps > 0) out.put(r.getStartTime().toLocalDate().toString(), (long) steps);
                }
                JSObject ret = new JSObject();
                ret.put("days", out);
                call.resolve(ret);
            }

            @Override
            public void onError(HealthConnectException e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "health-connect", String.valueOf(e.getErrorCode()));
            }
        });
    }

    /**
     * La ruta de un entrenamiento (`id` de readSessions, y `start`/`end` en ms para encontrarlo): puntos `[ms, lat, lon, altura|null,
     * precisión|null]`. Si la sesión no trae la ruta (es de otra app y no está el permiso de todas las rutas), muestra el cartel del sistema
     * para aceptar esa ruta. `points` vacío = la persona no la aceptó o el entrenamiento no tiene ruta.
     */
    @PluginMethod
    public void readRoute(PluginCall call) {
        String id = call.getString("id");
        Instant from = instant(call, "start"), to = instant(call, "end");
        if (id == null || id.isEmpty()) {
            call.reject("bad-id");
            return;
        }
        if (!checkRange(call, from, to)) return;
        if (getPermissionState("exercise") != PermissionState.GRANTED) {
            call.reject("no-permission");
            return;
        }
        readAll(call, ExerciseSessionRecord.class, from, to, (list) -> {
            ExerciseSessionRecord found = null;
            for (ExerciseSessionRecord s : list) if (id.equals(s.getMetadata().getId())) found = s;
            if (found == null) {
                call.reject("not-found");
                return;
            }
            if (found.getRoute() != null) {
                call.resolve(Hc.routeObject(found.getRoute()));
                return;
            }
            if (!found.hasRoute()) {
                call.resolve(Hc.routeObject(new ExerciseRoute(new ArrayList<>())));
                return;
            }
            Intent i = new Intent(HealthConnectManager.ACTION_REQUEST_EXERCISE_ROUTE);
            i.putExtra(HealthConnectManager.EXTRA_SESSION_ID, id);
            getActivity().runOnUiThread(() -> startActivityForResult(call, i, "routeDone"));
        });
    }

    @ActivityCallback
    private void routeDone(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        ExerciseRoute route = null;
        if (data != null) route = data.getParcelableExtra(HealthConnectManager.EXTRA_EXERCISE_ROUTE, ExerciseRoute.class);
        JSObject ret = Hc.routeObject(route != null ? route : new ExerciseRoute(new ArrayList<>()));
        ret.put("declined", route == null);
        call.resolve(ret);
    }

    /**
     * Lo que tiene tipos de Health Connect en la firma va acá y no en el plugin: Capacitor lee las firmas de todos los métodos del plugin al
     * arrancar (Plugin.initializeActivityLaunchers) y en Android 13 o más viejo esos tipos no existen: la app se cerraba al abrir
     * (Redmi Note 7, Android 10, 0.169.0). Esta clase se carga recién cuando se usa, y eso pasa solo con Health Connect.
     */
    @SuppressLint("NewApi")
    private static final class Hc {
        static HealthConnectManager manager(Context ctx) {
            return ctx.getSystemService(HealthConnectManager.class);
        }

        @SuppressWarnings("unchecked")
        static <T> void readAll(Context ctx, Executor executor, PluginCall call, Class<T> type, Instant from, Instant to, Consumer<List<T>> done) {
            List<Record> out = new ArrayList<>();
            readPage(manager(ctx), executor, call, (Class<Record>) type, from, to, -1, out, (Consumer<List<Record>>) (Consumer<?>) done);
        }

        private static <T extends Record> void readPage(HealthConnectManager hc, Executor executor, PluginCall call, Class<T> type, Instant from, Instant to, long token, List<T> out, Consumer<List<T>> done) {
            ReadRecordsRequestUsingFilters.Builder<T> b = new ReadRecordsRequestUsingFilters.Builder<>(type)
                .setTimeRangeFilter(new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build())
                .setPageSize(PAGE);
            if (token != -1) b.setPageToken(token);
            else b.setAscending(true);
            hc.readRecords(b.build(), executor, new OutcomeReceiver<ReadRecordsResponse<T>, HealthConnectException>() {
                @Override
                public void onResult(ReadRecordsResponse<T> r) {
                    out.addAll(r.getRecords());
                    long next = r.getNextPageToken();
                    if (next != -1) readPage(hc, executor, call, type, from, to, next, out, done);
                    else done.accept(out);
                }

                @Override
                public void onError(HealthConnectException e) {
                    call.reject(e.getMessage() != null ? e.getMessage() : "health-connect", String.valueOf(e.getErrorCode()));
                }
            });
        }

        static JSObject routeObject(ExerciseRoute route) {
            JSArray pts = new JSArray();
            for (ExerciseRoute.Location l : route.getRouteLocations()) {
                JSArray p = new JSArray();
                p.put(l.getTime().toEpochMilli());
                p.put((Object) l.getLatitude()); // put(double) declara JSONException; put(Object) no
                p.put((Object) l.getLongitude());
                p.put(l.getAltitude() != null ? (Object) l.getAltitude().getInMeters() : JSObject.NULL);
                p.put(l.getHorizontalAccuracy() != null ? (Object) l.getHorizontalAccuracy().getInMeters() : JSObject.NULL);
                pts.put(p);
            }
            JSObject ret = new JSObject();
            ret.put("points", pts);
            return ret;
        }
    }
}
