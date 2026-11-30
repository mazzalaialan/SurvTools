package ar.vikarg.survtools;

import android.Manifest;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONArray;
import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.RecognitionListener;
import org.vosk.android.SpeechService;

/**
 * Reconocimiento de voz SIN CONEXIÓN (Vosk) para responder la guía de primeros auxilios.
 *
 * El modelo de cada idioma es una descarga aparte (decisión del dueño, 2026-11-28): `download` baja el ZIP y lo descomprime en
 * files/vosk/<idioma>; `remove` lo borra. `start` escucha con una gramática cerrada (solo las frases de la pantalla y los comandos) y avisa
 * cada resultado con el evento `result` ({ text, conf }: conf es la confianza mínima de las palabras). La app decide qué aceptar
 * (ver src/core/speech/voiceAnswer.ts y docs/investigaciones/guia-respuesta-por-voz.md).
 */
@CapacitorPlugin(name = "Vosk", permissions = { @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }) })
public class VoskPlugin extends Plugin {

    private Model model;
    private String modelLang;
    private SpeechService service;
    /** La escucha vigente: solo ella avisa a la app. Una que se cortó a propósito (al empezar otra) no avisa nada. */
    private Listener current;
    /** Los arranques van de a uno, en orden: antes cada uno iba en su hilo y a veces quedaban dos reconocedores a la vez (cada «pregunta»
     * sumaba otro y la app leía la pregunta una vez por cada uno). */
    private final ExecutorService starter = Executors.newSingleThreadExecutor();

    private File dir(String lang) {
        return new File(new File(getContext().getFilesDir(), "vosk"), lang.replaceAll("[^a-z]", ""));
    }

    private boolean ready(String lang) {
        return new File(dir(lang), "am/final.mdl").exists();
    }

    @PluginMethod
    public void status(PluginCall call) {
        String lang = call.getString("lang", "es");
        JSObject r = new JSObject();
        r.put("downloaded", ready(lang));
        r.put("mic", getPermissionState("microphone") == PermissionState.GRANTED);
        call.resolve(r);
    }

    @PluginMethod
    public void download(PluginCall call) {
        String lang = call.getString("lang", "es");
        String url = call.getString("url");
        String sha256 = call.getString("sha256");
        if (url == null) { call.reject("falta url"); return; }
        new Thread(() -> {
            File target = dir(lang);
            File tmp = new File(target.getParentFile(), lang + ".tmp");
            try {
                deleteTree(tmp);
                tmp.mkdirs();
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(20000);
                c.setReadTimeout(30000);
                // Solo un 200: un 429 (el límite de ancho de banda del servidor propio) o un error hacen fallar y la app prueba el respaldo.
                int code = c.getResponseCode();
                if (code != 200) throw new Exception("el servidor respondió " + code);
                long total = c.getContentLengthLong();
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                try (InputStream raw = c.getInputStream();
                     CountingStream counted = new CountingStream(new BufferedInputStream(new DigestInputStream(raw, md)), total);
                     ZipInputStream zip = new ZipInputStream(counted)) {
                    ZipEntry e;
                    byte[] buf = new byte[65536];
                    while ((e = zip.getNextEntry()) != null) {
                        // El ZIP trae una carpeta raíz (vosk-model-small-es-0.42/...): se saca.
                        String name = e.getName();
                        int slash = name.indexOf('/');
                        String rel = slash >= 0 ? name.substring(slash + 1) : name;
                        if (rel.isEmpty()) continue;
                        File out = new File(tmp, rel);
                        if (!out.getCanonicalPath().startsWith(tmp.getCanonicalPath() + File.separator)) throw new Exception("ZIP con rutas inválidas");
                        if (e.isDirectory()) { out.mkdirs(); continue; }
                        out.getParentFile().mkdirs();
                        try (OutputStream o = new FileOutputStream(out)) {
                            int n;
                            while ((n = zip.read(buf)) > 0) o.write(buf, 0, n);
                        }
                    }
                    // El lector de ZIP para antes del final del archivo: se lee lo que queda para que la huella cubra todo el archivo.
                    while (counted.read(buf) > 0) { }
                }
                if (sha256 != null) {
                    StringBuilder hex = new StringBuilder();
                    for (byte b : md.digest()) hex.append(String.format("%02x", b));
                    if (!hex.toString().equalsIgnoreCase(sha256)) throw new Exception("El archivo bajado no coincide con el modelo esperado (huella distinta)");
                }
                if (!new File(tmp, "am/final.mdl").exists()) throw new Exception("El ZIP no es un modelo de Vosk");
                closeModel();
                deleteTree(target);
                if (!tmp.renameTo(target)) throw new Exception("No se pudo guardar el modelo");
                call.resolve();
            } catch (Exception ex) {
                deleteTree(tmp);
                call.reject(ex.getMessage() == null ? "falló la descarga" : ex.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String lang = call.getString("lang", "es");
        stopService();
        closeModel();
        deleteTree(dir(lang));
        call.resolve();
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micCallback");
            return;
        }
        doStart(call);
    }

    @PermissionCallback
    private void micCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) doStart(call);
        else call.reject("sin permiso de micrófono", "NO_MIC");
    }

    private void doStart(PluginCall call) {
        String lang = call.getString("lang", "es");
        JSArray grammar = call.getArray("grammar");
        int timeout = call.getInt("timeoutMs", 8000);
        if (!ready(lang)) { call.reject("falta el modelo", "NO_MODEL"); return; }
        starter.execute(() -> {
            try {
                synchronized (this) {
                stopService();
                if (model == null || !lang.equals(modelLang)) {
                    closeModel();
                    model = new Model(dir(lang).getAbsolutePath());
                    modelLang = lang;
                }
                Recognizer rec = grammar != null && grammar.length() > 0
                    ? new Recognizer(model, 16000.0f, grammar.toString())
                    : new Recognizer(model, 16000.0f);
                rec.setWords(true);
                service = new SpeechService(rec, 16000.0f);
                current = new Listener();
                service.startListening(current, timeout);
                }
                call.resolve();
            } catch (Exception ex) {
                call.reject(ex.getMessage() == null ? "no se pudo escuchar" : ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopService();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        starter.shutdownNow();
        stopService();
        closeModel();
    }

    @Override
    protected void handleOnPause() {
        // Con la app en segundo plano no se escucha nunca.
        if (service != null) { stopService(); notifyListeners("stopped", new JSObject()); }
    }

    private synchronized void stopService() {
        // Primero se calla la escucha: al cortarse, Vosk manda su resultado final y eso NO es una respuesta ni un «se terminó el tiempo».
        if (current != null) { current.sent = true; current = null; }
        if (service != null) {
            try { service.stop(); service.shutdown(); } catch (Exception ignored) { }
            service = null;
        }
    }

    private synchronized void closeModel() {
        if (model != null) { try { model.close(); } catch (Exception ignored) { } model = null; modelLang = null; }
    }

    private class Listener implements RecognitionListener {
        volatile boolean sent = false;
        private void emit(String json) {
            if (sent) return;
            try {
                JSONObject o = new JSONObject(json);
                String text = o.optString("text", "").trim();
                if (text.isEmpty()) return;
                double conf = 1;
                JSONArray words = o.optJSONArray("result");
                if (words != null) for (int i = 0; i < words.length(); i++) {
                    JSONObject w = words.getJSONObject(i);
                    if (!"[unk]".equals(w.optString("word"))) conf = Math.min(conf, w.optDouble("conf", 0));
                }
                sent = true;
                stopService();
                JSObject r = new JSObject();
                r.put("text", text);
                r.put("conf", conf);
                notifyListeners("result", r);
            } catch (Exception ignored) { }
        }
        /** Lo que va oyendo, antes de que termine la frase: con los pitidos del metrónomo nunca hay silencio y la frase no se cierra sola,
         * así que la app decide con esto (ver useVoiceAnswers, «partial»). */
        @Override public void onPartialResult(String hypothesis) {
            if (sent) return;
            try {
                String text = new JSONObject(hypothesis).optString("partial", "").trim();
                JSObject r = new JSObject();
                r.put("text", text);
                notifyListeners("partial", r);
            } catch (Exception ignored) { }
        }
        @Override public void onResult(String hypothesis) { emit(hypothesis); }
        @Override public void onFinalResult(String hypothesis) { emit(hypothesis); if (!sent) { sent = true; notifyListeners("timeout", new JSObject()); } }
        @Override public void onError(Exception e) { if (sent) return; sent = true; stopService(); JSObject r = new JSObject(); r.put("message", String.valueOf(e.getMessage())); notifyListeners("error", r); }
        @Override public void onTimeout() { if (!sent) { sent = true; stopService(); notifyListeners("timeout", new JSObject()); } }
    }

    /** Cuenta los bytes leídos para avisar el avance de la descarga (evento `progress`, 0 a 100). */
    private class CountingStream extends java.io.FilterInputStream {
        private final long total;
        private long read = 0;
        private int last = -1;
        CountingStream(InputStream in, long total) { super(in); this.total = total; }
        private void tick(long n) {
            if (n <= 0) return;
            read += n;
            if (total > 0) {
                int pct = (int) (read * 100 / total);
                if (pct != last) { last = pct; JSObject r = new JSObject(); r.put("percent", pct); notifyListeners("progress", r); }
            }
        }
        @Override public int read() throws java.io.IOException { int b = super.read(); if (b >= 0) tick(1); return b; }
        @Override public int read(byte[] b, int off, int len) throws java.io.IOException { int n = super.read(b, off, len); tick(n); return n; }
    }

    private static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
