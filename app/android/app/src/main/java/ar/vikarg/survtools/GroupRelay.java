package ar.vikarg.survtools;

import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Internet como complemento del modo grupo (etapa 4b, docs/investigaciones/celular-a-celular.md §12): con señal, el servicio sube al
 * relevo del servidor propio (server/src/routes/groupRelay.ts) cada paquete nuevo que pasa por la malla, propio o traído por Nearby, y
 * baja lo nuevo de la sala: el pedido queda esperando en el servidor hasta que llega algo (aviso al instante, `wait`, en un hilo aparte
 * para no demorar las subidas); con un servidor viejo o sin señal, cada minuto. Lo bajado entra a la malla como si lo hubiera traído un vecino y se reenvía por Nearby. Así un
 * teléfono con señal hace de puente para los que están cerca sin señal. Anda con la app cerrada, porque vive en GroupLinkService.
 *
 * Consulta periódica y no push: el servicio ya está prendido por Nearby, y así Google no ve ni cuándo llega algo.
 * La sala cambia cada día (HMAC de la clave y el día): se sube a la de hoy y se baja también la de ayer, por los relojes y la medianoche.
 * Los paquetes van como los cifró la web: el servidor no puede leerlos.
 */
final class GroupRelay {

    static final String FROM = "internet";
    private static final String TAG = "GroupRelay";
    private static final long EVERY_S = 60;
    private static final int PER_POST = 50;
    private static final int MAX_QUEUE = 500;
    private static final int TIMEOUT_MS = 15_000;
    /** Lo que espera el servidor sin novedades (su tope es 55 s); la lectura espera eso más TIMEOUT_MS. */
    static final int WAIT_S = 50;

    private static final List<byte[]> up = new ArrayList<>();
    private static final Map<String, Long> after = new HashMap<>();
    private static Handler main;
    private static ScheduledExecutorService exec;
    /** El hilo que baja; cada start lo cambia y el viejo termina solo al volver de su pedido (stop corta la conexión). */
    private static volatile Thread poller;
    private static volatile HttpURLConnection waiting;
    /** La sala de ayer se mira como mucho una vez por minuto (cada novedad despierta otra vuelta). */
    private static long yesterdayAt;
    private static String base = "";
    private static byte[] key;

    private GroupRelay() {}

    /** Nombre de la sala de un día (días desde 1970, UTC): 16 B del HMAC-SHA256 de la clave del grupo, en hexadecimal. */
    static String room(byte[] key, long day) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        byte[] h = mac.doFinal(("vikarg-relay|" + day).getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder();
        for (int i = 0; i < 16; i++) hex.append(String.format("%02x", h[i]));
        return hex.toString();
    }

    /** url: la del relevo (`…/api/group-relay`), vacía = sin internet. stored: lo vigente, que se sube de nuevo (el servidor pudo reiniciarse). */
    static synchronized void start(String url, byte[] groupKey, List<byte[]> stored) {
        stop();
        if (url == null || url.isEmpty() || groupKey == null || groupKey.length != 32) return;
        if (main == null) main = new Handler(Looper.getMainLooper()); // acá y no al cargar la clase: JUnit no tiene Looper
        base = url;
        key = groupKey;
        up.addAll(stored);
        exec = Executors.newSingleThreadScheduledExecutor();
        exec.scheduleWithFixedDelay(GroupRelay::upload, 0, EVERY_S, TimeUnit.SECONDS);
        Thread t = new Thread(GroupRelay::poll, "GroupRelay-poll");
        t.setDaemon(true);
        poller = t;
        t.start();
    }

    private static void poll() {
        Thread me = Thread.currentThread();
        while (poller == me) {
            if (!download(me)) {
                try {
                    Thread.sleep(EVERY_S * 1000);
                } catch (InterruptedException e) {
                    return;
                }
            }
        }
    }

    /** ¿Está andando (hay servidor y clave)? */
    static synchronized boolean isOn() {
        return exec != null;
    }

    static synchronized void stop() {
        if (exec != null) exec.shutdownNow();
        exec = null;
        Thread t = poller;
        poller = null;
        if (t != null) t.interrupt();
        HttpURLConnection c = waiting;
        if (c != null) c.disconnect();
        synchronized (up) {
            up.clear();
        }
        after.clear();
        yesterdayAt = 0;
    }

    /** Un paquete nuevo de la malla: sale enseguida si hay señal (un pedido de ayuda no espera al minuto). */
    static synchronized void queue(byte[] p) {
        if (exec == null) return;
        synchronized (up) {
            up.add(p);
            while (up.size() > MAX_QUEUE) up.remove(0);
        }
        exec.execute(GroupRelay::upload);
    }

    private static void upload() {
        while (true) {
            List<byte[]> batch;
            synchronized (up) {
                if (up.isEmpty()) return;
                batch = new ArrayList<>(up.subList(0, Math.min(PER_POST, up.size())));
            }
            JSONArray list = new JSONArray();
            for (byte[] p : batch) list.put(Base64.encodeToString(p, Base64.NO_WRAP));
            try {
                String body = new JSONObject().put("packets", list).toString();
                if (request("POST", base + "/" + room(key, today()), body, false) == null) return; // sin señal: queda para la próxima
            } catch (Exception e) {
                return;
            }
            synchronized (up) {
                up.removeAll(batch);
            }
        }
    }

    /** Baja lo nuevo de ayer y de hoy; la de hoy espera en el servidor. true si el servidor la sostuvo (held): se vuelve a pedir enseguida. */
    private static boolean download(Thread me) {
        boolean held = false;
        for (long day : new long[] { today() - 1, today() }) {
            if (poller != me) return true;
            if (day != today()) {
                if (System.currentTimeMillis() - yesterdayAt < EVERY_S * 1000) continue;
                yesterdayAt = System.currentTimeMillis();
            }
            try {
                String room = room(key, day);
                Long last = after.get(room);
                boolean wait = day == today();
                String text = request("GET", base + "/" + room + "?after=" + (last == null ? 0 : last) + (wait ? "&wait=" + WAIT_S : ""), null, wait);
                if (text == null || poller != me) return false;
                JSONObject json = new JSONObject(text);
                if (wait && json.optBoolean("held")) held = true;
                JSONArray packets = json.getJSONArray("packets");
                for (int i = 0; i < packets.length(); i++) {
                    byte[] p = Base64.decode(packets.getString(i), Base64.NO_WRAP);
                    main.post(() -> GroupLink.fromRelay(p));
                }
                after.put(room, json.getLong("last"));
            } catch (Exception e) {
                Log.w(TAG, "bajar: " + e.getMessage());
            }
        }
        return held;
    }

    private static long today() {
        return System.currentTimeMillis() / 86_400_000L;
    }

    /** El cuerpo de la respuesta; null si no hay señal o el servidor respondió con error. */
    private static String request(String method, String url, String body, boolean wait) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            if (wait) waiting = c;
            c.setRequestMethod(method);
            c.setConnectTimeout(TIMEOUT_MS);
            c.setReadTimeout(wait ? WAIT_S * 1000 + TIMEOUT_MS : TIMEOUT_MS);
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = c.getOutputStream()) {
                    out.write(body.getBytes(StandardCharsets.UTF_8));
                }
            }
            if (c.getResponseCode() / 100 != 2) return null;
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                for (int n; (n = in.read(chunk)) > 0;) buf.write(chunk, 0, n);
                return buf.toString("UTF-8");
            }
        } catch (Exception e) {
            return null;
        } finally {
            if (wait && waiting == c) waiting = null;
            if (c != null) c.disconnect();
        }
    }
}
