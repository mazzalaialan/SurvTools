package ar.vikarg.survtools;

import android.content.Context;
import android.util.Base64;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Modo grupo con la app cerrada (etapa 2): sin la web no hay JavaScript, así que el servicio guarda acá los paquetes que llegan y la web
 * los levanta al abrirse (drain) y los procesa como si llegaran en ese momento (duplicados, contadores y la base son de la web).
 * Además abre los paquetes con la clave del grupo para la notificación: el formato es el de modules/group/wire.ts y cipher.ts.
 */
final class GroupInbox {

    static final int HEADER = 27;
    private static final int IV = 12;
    private static final int TAG = 16;
    static final int TEXT = 1, ALERT = 2, POSITION = 3, QUICK = 4, HELLO = 5;
    static final int OK = 1, STOP_HERE = 2, NEED_HELP = 3, COMING_BACK = 4;
    /** Tope de paquetes guardados (200 B cada uno como mucho): con más, se descartan los más viejos. */
    static final int MAX_STORED = 500;
    private static final String FILE = "group-inbox.txt";

    static final class Opened {
        int type;
        /** El origen en hexadecimal, como lo guarda la web. */
        String origin;
        long counter;
        long expires;
        byte[] body;

        String id() {
            return origin + ":" + counter;
        }

        boolean isHelp() {
            return type == QUICK && body.length == 1 && body[0] == NEED_HELP;
        }

        /** El texto de un texto, un aviso (sin los 5 B de hora y volumen) o un «hola» (el nombre); null para los demás. */
        String text() {
            if (type == TEXT || type == HELLO) return new String(body, StandardCharsets.UTF_8);
            if (type == ALERT && body.length > 5) return new String(body, 5, body.length - 5, StandardCharsets.UTF_8);
            return null;
        }
    }

    private GroupInbox() {}

    /** Abre un paquete con la clave AES del grupo; null si es de otro grupo, de otra versión, está roto o fue modificado. */
    static Opened open(byte[] key, byte[] p) {
        if (key == null || key.length != 32 || p == null || p.length < HEADER + IV + TAG || p.length > 200 || p[0] != 1) return null;
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(TAG * 8, p, HEADER, IV));
            c.updateAAD(p, 0, HEADER - 1); // todo menos el ttl
            Opened o = new Opened();
            o.body = c.doFinal(p, HEADER + IV, p.length - HEADER - IV);
            ByteBuffer b = ByteBuffer.wrap(p);
            o.type = p[1];
            StringBuilder hex = new StringBuilder();
            for (int i = 6; i < 14; i++) hex.append(String.format("%02x", p[i]));
            o.origin = hex.toString();
            o.counter = b.getInt(14) & 0xffffffffL;
            o.expires = b.getInt(22) & 0xffffffffL;
            return o;
        } catch (Exception e) {
            return null; // la etiqueta GCM no coincide
        }
    }

    /** El tipo según la cabecera en claro (sin descifrar). */
    static int type(byte[] p) {
        return p.length >= HEADER && p[0] == 1 ? p[1] : 0;
    }

    static synchronized void add(Context c, byte[] packet) {
        List<String> lines = read(c);
        lines.add(Base64.encodeToString(packet, Base64.NO_WRAP));
        write(c, keepLast(lines, MAX_STORED));
    }

    /** Lo guardado, en el orden en que llegó; el archivo queda vacío. */
    static synchronized ArrayList<String> drain(Context c) {
        ArrayList<String> lines = new ArrayList<>(read(c));
        new File(c.getFilesDir(), FILE).delete();
        return lines;
    }

    static synchronized void clear(Context c) {
        new File(c.getFilesDir(), FILE).delete();
    }

    static <T> List<T> keepLast(List<T> list, int max) {
        return list.size() <= max ? list : new ArrayList<>(list.subList(list.size() - max, list.size()));
    }

    private static List<String> read(Context c) {
        File f = new File(c.getFilesDir(), FILE);
        if (!f.exists()) return new ArrayList<>();
        try {
            ArrayList<String> out = new ArrayList<>();
            for (String l : Files.readAllLines(f.toPath(), StandardCharsets.US_ASCII)) if (!l.isEmpty()) out.add(l);
            return out;
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    private static void write(Context c, List<String> lines) {
        try (FileOutputStream out = new FileOutputStream(new File(c.getFilesDir(), FILE))) {
            out.write((String.join("\n", lines) + "\n").getBytes(StandardCharsets.US_ASCII));
        } catch (Exception ignored) {
            // Sin espacio: se pierde este paquete, y el reenvío del compañero al reconectarse lo vuelve a traer.
        }
    }
}
