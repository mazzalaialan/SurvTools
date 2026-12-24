package ar.vikarg.survtools;

import android.content.Context;
import android.util.Base64;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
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
    static final int TEXT = 1, ALERT = 2, POSITION = 3, QUICK = 4, HELLO = 5, ACK = 8, BEACON = 9, ARRIVAL = 10, TRANSIT = 11, WATCH = 12;
    static final int OK = 1, STOP_HERE = 2, NEED_HELP = 3, COMING_BACK = 4, CALLED_EMERGENCY = 5, CALLED_HEALTH = 6, CALLED_FIRE = 7, IMPACT = 8;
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
            // También las llamadas a emergencias desde «Pedir ayuda» y una caída o choque detectado (wire.ts, isHelp).
            return type == QUICK && body.length == 1 && (body[0] == NEED_HELP || (body[0] >= CALLED_EMERGENCY && body[0] <= IMPACT));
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

    /**
     * Sella un paquete propio del servicio (etapa 3: la posición periódica). La versión, la etiqueta del grupo y el origen salen del «hola»
     * que mandó la web (sus primeros 14 B); vence = 0 (las posiciones no vencen) y ttl = 3, como DEFAULT_TTL de wire.ts.
     */
    static byte[] seal(byte[] key, byte[] hello, int type, long counter, long created, byte[] body, byte[] iv) throws Exception {
        ByteBuffer h = ByteBuffer.allocate(HEADER);
        h.put(hello, 0, 14).putInt((int) counter).putInt((int) created).putInt(0).put((byte) 3);
        byte[] head = h.array();
        head[1] = (byte) type;
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(TAG * 8, iv));
        c.updateAAD(head, 0, HEADER - 1);
        byte[] ct = c.doFinal(body);
        return ByteBuffer.allocate(HEADER + IV + ct.length).put(head).put(iv).put(ct).array();
    }

    /** Cuerpo de una posición (17 B), igual que encodeBody de wire.ts: grados × 1e5, altura (-32768 = sin dato), precisión, hora y batería. */
    /** Cómo se mueve (byte 17 de una posición, solo si no es a pie: así los de la 0.178.0, que esperan 17 B, siguen leyendo las demás). */
    static final int ON_FOOT = 0, IN_VEHICLE = 1, IN_PLANE = 2, ON_BOAT = 3;
    /** Solo en TRANSIT (un byte), nunca en la posición: las APK de antes descartan la posición con un modo mayor que 3 (wire.ts). */
    static final int ON_TRAIN = 4, ON_SUBWAY = 5;

    static byte[] positionBody(double lat, double lon, Double alt, double accuracy, long time, int battery) {
        return positionBody(lat, lon, alt, accuracy, time, battery, ON_FOOT);
    }

    static byte[] positionBody(double lat, double lon, Double alt, double accuracy, long time, int battery, int mode) {
        ByteBuffer b = ByteBuffer.allocate(mode == ON_FOOT ? 17 : 18)
                .putInt((int) Math.round(lat * 1e5))
                .putInt((int) Math.round(lon * 1e5))
                .putShort(alt == null ? Short.MIN_VALUE : (short) Math.max(-32767, Math.min(32767, Math.round(alt))))
                .putShort((short) Math.max(0, Math.min(65535, Math.round(accuracy))))
                .putInt((int) time)
                .put((byte) (battery < 0 || battery > 100 ? 255 : battery));
        if (mode != ON_FOOT) b.put((byte) mode);
        return b.array();
    }

    /** El tipo según la cabecera en claro (sin descifrar). */
    static int type(byte[] p) {
        return p.length >= HEADER && p[0] == 1 ? p[1] : 0;
    }

    /**
     * Suma un paquete a lo guardado. De las posiciones periódicas queda solo la última de cada compañero: cada 3 minutos durante horas
     * empujarían afuera a los mensajes.
     * shortcut: con la app cerrada no queda el rastro, solo el último punto; si hiciera falta, guardar unas pocas por compañero.
     */
    static synchronized void add(Context c, byte[] packet) {
        List<String> lines = read(c);
        lines.removeIf(l -> replaces(packet, Base64.decode(l, Base64.NO_WRAP)));
        lines.add(Base64.encodeToString(packet, Base64.NO_WRAP));
        write(c, keepLast(lines, MAX_STORED));
    }

    /** La posición periódica (o el tren o subte) nueva reemplaza a la guardada del mismo compañero (el origen va en claro en la cabecera). */
    static boolean replaces(byte[] fresh, byte[] stored) {
        return (type(fresh) == BEACON || type(fresh) == TRANSIT || type(fresh) == WATCH) && type(stored) == type(fresh) && Arrays.equals(Arrays.copyOfRange(fresh, 6, 14), Arrays.copyOfRange(stored, 6, 14));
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
        return read(c, FILE);
    }

    static List<String> read(Context c, String file) {
        File f = new File(c.getFilesDir(), file);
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
        write(c, FILE, lines);
    }

    static void write(Context c, String file, List<String> lines) {
        try (FileOutputStream out = new FileOutputStream(new File(c.getFilesDir(), file))) {
            out.write((String.join("\n", lines) + "\n").getBytes(StandardCharsets.US_ASCII));
        } catch (Exception ignored) {
            // Sin espacio: se pierde este paquete, y el reenvío del compañero al reconectarse lo vuelve a traer.
        }
    }
}
