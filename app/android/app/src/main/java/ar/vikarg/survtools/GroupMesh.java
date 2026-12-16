package ar.vikarg.survtools;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * La malla del modo grupo (etapa 4, docs/investigaciones/celular-a-celular.md §3): Nearby conecta vecinos pero no reenvía, así que cada
 * teléfono reenvía lo nuevo que oye a sus otros vecinos con un salto menos (inundación con límite de saltos, como Meshtastic).
 * Lee solo la cabecera en claro (wire.ts): no necesita la clave, y el ttl (último byte) no entra en la autenticación del GCM.
 * Lógica pura, sin Android: se prueba con JUnit simulando una red de teléfonos (GroupMeshTest).
 */
final class GroupMesh {

    /** Identificadores recordados: un grupo de 5 con la posición cada 3 min suma unos 2.400 por día. */
    static final int SEEN_MAX = 5000;
    private static final int TTL = GroupInbox.HEADER - 1;

    private final Map<String, Boolean> seen = new LinkedHashMap<String, Boolean>() {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Boolean> eldest) {
            return size() > SEEN_MAX;
        }
    };
    /** La hora (created) de la última posición periódica de cada origen: una más vieja que llega tarde no se reenvía. */
    private final Map<String, Long> lastBeacon = new HashMap<>();

    /** true la primera vez que pasa un paquete (propio o ajeno) y lo anota; false si es repetido, viejo o no tiene el formato. */
    synchronized boolean fresh(byte[] p) {
        if (p == null || p.length < GroupInbox.HEADER || p[0] != 1) return false;
        String origin = new String(p, 6, 8, StandardCharsets.ISO_8859_1);
        String id = new String(p, 6, 12, StandardCharsets.ISO_8859_1); // origen + contador
        if (seen.containsKey(id)) return false;
        if (GroupInbox.type(p) == GroupInbox.BEACON) {
            long created = ByteBuffer.wrap(p).getInt(18) & 0xffffffffL;
            Long last = lastBeacon.get(origin);
            if (last != null && created <= last) return false;
            lastBeacon.put(origin, created);
        }
        seen.put(id, true);
        return true;
    }

    synchronized void clear() {
        seen.clear();
        lastBeacon.clear();
    }

    /** La copia para reenviar, con un salto menos; null si ya no le quedan saltos o venció (nowSec: segundos Unix). */
    static byte[] hop(byte[] p, long nowSec) {
        long expires = ByteBuffer.wrap(p).getInt(22) & 0xffffffffL;
        if ((p[TTL] & 0xff) == 0 || (expires != 0 && expires < nowSec)) return null;
        byte[] out = p.clone();
        out[TTL]--;
        return out;
    }
}
