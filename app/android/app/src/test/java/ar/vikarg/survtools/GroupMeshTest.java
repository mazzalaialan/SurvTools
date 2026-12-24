package ar.vikarg.survtools;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.nio.ByteBuffer;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.Test;

/** La malla sin radio: una red de teléfonos en memoria que reenvía como GroupLink (fresh → hop → a todos menos al que lo trajo). */
public class GroupMeshTest {

    static final long NOW = 1_800_000_000L;

    /** Cabecera de wire.ts (27 B) más un cuerpo cualquiera: la malla no descifra. */
    static byte[] packet(int type, int origin, long counter, long created, long expires, int ttl) {
        ByteBuffer b = ByteBuffer.allocate(GroupInbox.HEADER + 30);
        b.put((byte) 1).put((byte) type).putInt(0xCAFE).putLong(origin).putInt((int) counter).putInt((int) created).putInt((int) expires).put((byte) ttl);
        return b.array();
    }

    /** Teléfonos 0..n-1 con enlaces entre los pares dados. */
    static final class Net {
        final List<GroupMesh> meshes = new ArrayList<>();
        final Map<Integer, Set<Integer>> links = new HashMap<>();
        /** Cuántas veces recibió cada teléfono algo nuevo (lo que la web vería por primera vez). */
        final int[] delivered;
        int transmissions;

        Net(int n, int[][] pairs) {
            delivered = new int[n];
            for (int i = 0; i < n; i++) {
                meshes.add(new GroupMesh());
                links.put(i, new HashSet<>());
            }
            for (int[] p : pairs) {
                links.get(p[0]).add(p[1]);
                links.get(p[1]).add(p[0]);
            }
        }

        void send(int from, byte[] p) {
            if (meshes.get(from).fresh(p)) meshes.get(from).keep(p, NOW);
            ArrayDeque<Object[]> air = new ArrayDeque<>();
            for (int to : links.get(from)) air.add(new Object[] { to, from, p });
            run(air);
        }

        /** Se encuentran: cada uno le da al otro lo guardado (como onConnectionResult en GroupLink). */
        void connect(int a, int b) {
            links.get(a).add(b);
            links.get(b).add(a);
            ArrayDeque<Object[]> air = new ArrayDeque<>();
            for (byte[] p : meshes.get(a).stored(NOW)) air.add(new Object[] { b, a, p });
            for (byte[] p : meshes.get(b).stored(NOW)) air.add(new Object[] { a, b, p });
            run(air);
        }

        void cut(int a, int b) {
            links.get(a).remove(b);
            links.get(b).remove(a);
        }

        private void run(ArrayDeque<Object[]> air) {
            while (!air.isEmpty()) {
                Object[] e = air.poll();
                int at = (int) e[0], came = (int) e[1];
                byte[] got = (byte[]) e[2];
                transmissions++;
                if (!meshes.get(at).fresh(got)) continue;
                meshes.get(at).keep(got, NOW);
                delivered[at]++;
                byte[] next = GroupMesh.hop(got, NOW);
                if (next == null) continue;
                for (int to : links.get(at)) if (to != came) air.add(new Object[] { to, at, next });
            }
        }
    }

    @Test
    public void enLineaLlegaHastaDondeAlcanzanLosSaltos() {
        // 0-1-2-3-4-5, ttl 3: lo reenvían 1 (queda 2), 2 (1) y 3 (0); 4 lo recibe y no lo reenvía; 5 no lo ve.
        Net net = new Net(6, new int[][] { { 0, 1 }, { 1, 2 }, { 2, 3 }, { 3, 4 }, { 4, 5 } });
        net.send(0, packet(GroupInbox.TEXT, 1, 1, NOW, NOW + 3600, 3));
        assertArrayEquals(new int[] { 0, 1, 1, 1, 1, 0 }, net.delivered);
    }

    @Test
    public void enUnAnilloCadaUnoLoRecibeUnaVezYNoQuedaDandoVueltas() {
        Net net = new Net(5, new int[][] { { 0, 1 }, { 1, 2 }, { 2, 3 }, { 3, 4 }, { 4, 0 } });
        net.send(0, packet(GroupInbox.TEXT, 1, 1, NOW, 0, 3));
        assertArrayEquals(new int[] { 0, 1, 1, 1, 1 }, net.delivered); // el eco que vuelve a 0 se descarta
        assertTrue(net.transmissions <= 10); // cada enlace, como mucho una vez en cada sentido
    }

    @Test
    public void todosConTodosNoMultiplicaLosPaquetes() {
        int[][] all = { { 0, 1 }, { 0, 2 }, { 0, 3 }, { 1, 2 }, { 1, 3 }, { 2, 3 } };
        Net net = new Net(4, all);
        net.send(2, packet(GroupInbox.QUICK, 7, 9, NOW, 0, 3));
        assertArrayEquals(new int[] { 1, 1, 0, 1 }, net.delivered);
        assertTrue(net.transmissions <= 12);
    }

    @Test
    public void unaPosicionViejaQueLlegaTardeNoSeReenvia() {
        GroupMesh m = new GroupMesh();
        assertTrue(m.fresh(packet(GroupInbox.BEACON, 1, NOW + 180, NOW + 180, 0, 3)));
        assertFalse(m.fresh(packet(GroupInbox.BEACON, 1, NOW, NOW, 0, 3))); // la de hace 3 min, por otro camino
        assertTrue(m.fresh(packet(GroupInbox.BEACON, 2, NOW, NOW, 0, 3))); // otro compañero
        assertTrue(m.fresh(packet(GroupInbox.BEACON, 1, NOW + 360, NOW + 360, 0, 3)));
        assertTrue(m.fresh(packet(GroupInbox.TEXT, 1, 5, NOW, 0, 3))); // los mensajes no se miran por la hora
        assertFalse(m.fresh(packet(GroupInbox.TEXT, 1, 5, NOW, 0, 2))); // el mismo, con otro ttl: repetido
        assertFalse(m.fresh(new byte[10]));
    }

    @Test
    public void elSaltoBajaElTtlSinTocarElRestoYCortaLoVencido() {
        byte[] p = packet(GroupInbox.ALERT, 3, 4, NOW, NOW + 60, 3);
        byte[] next = GroupMesh.hop(p, NOW);
        assertEquals(2, next[GroupInbox.HEADER - 1]);
        assertArrayEquals(Arrays.copyOf(p, GroupInbox.HEADER - 1), Arrays.copyOf(next, GroupInbox.HEADER - 1)); // lo autenticado, igual
        assertEquals(3, p[GroupInbox.HEADER - 1]); // el original no cambia
        assertNull(GroupMesh.hop(packet(GroupInbox.ALERT, 3, 4, NOW, NOW + 60, 0), NOW));
        assertNull(GroupMesh.hop(p, NOW + 61)); // vencido
        assertEquals((byte) 254, GroupMesh.hop(packet(GroupInbox.TEXT, 3, 4, NOW, 0, 255), NOW)[GroupInbox.HEADER - 1]);
    }

    @Test
    public void recuerdaHastaElTopeYOlvidaLoMasViejo() {
        GroupMesh m = new GroupMesh();
        for (int i = 0; i <= GroupMesh.SEEN_MAX; i++) m.fresh(packet(GroupInbox.TEXT, 1, i, NOW, 0, 3));
        assertTrue(m.fresh(packet(GroupInbox.TEXT, 1, 0, NOW, 0, 3))); // el primero ya se olvidó
        assertFalse(m.fresh(packet(GroupInbox.TEXT, 1, GroupMesh.SEEN_MAX, NOW, 0, 3)));
    }

    @Test
    public void elGrupoSeSeparaYAlJuntarseLlegaLoQueSeDijo() {
        // 0 y 1 adelante, 2 y 3 atrás. 0 avisa; después 1 se separa de 0 y se cruza con 2, que está con 3.
        Net net = new Net(4, new int[][] { { 0, 1 }, { 2, 3 } });
        net.send(0, packet(GroupInbox.ALERT, 1, 1, NOW, NOW + 3600, 3));
        assertArrayEquals(new int[] { 0, 1, 0, 0 }, net.delivered);
        net.cut(0, 1);
        net.connect(1, 2);
        assertArrayEquals(new int[] { 0, 1, 1, 1 }, net.delivered);
        net.connect(1, 3); // se vuelven a cruzar: nada repetido
        assertArrayEquals(new int[] { 0, 1, 1, 1 }, net.delivered);
    }

    @Test
    public void loGuardadoQuedaVigenteConElUltimoHolaYPosicionDeCadaUno() {
        GroupMesh m = new GroupMesh();
        m.keep(packet(GroupInbox.HELLO, 1, 1, NOW, NOW + 86_400, 3), NOW);
        m.keep(packet(GroupInbox.HELLO, 1, 2, NOW, NOW + 86_400, 3), NOW); // reemplaza al anterior
        m.keep(packet(GroupInbox.HELLO, 2, 1, NOW, NOW + 86_400, 3), NOW);
        m.keep(packet(GroupInbox.BEACON, 1, NOW, NOW, 0, 3), NOW);
        m.keep(packet(GroupInbox.BEACON, 1, NOW + 1, NOW + 1, 0, 3), NOW);
        m.keep(packet(GroupInbox.TEXT, 1, 3, NOW, 0, 3), NOW);
        m.keep(packet(GroupInbox.TEXT, 1, 4, NOW - 86_401, 0, 3), NOW); // de hace más de un día
        m.keep(packet(GroupInbox.ALERT, 1, 5, NOW - 100, NOW - 1, 3), NOW); // vencido
        List<byte[]> kept = m.stored(NOW);
        assertEquals(4, kept.size());
        assertEquals(2, ByteBuffer.wrap(kept.get(0)).getInt(14)); // el «hola» nuevo del 1
        assertEquals(0, m.stored(NOW + 86_402).size()); // al otro día ya no queda nada

        // «Mirando el mapa»: vale el último de cada uno y a los 90 s vence.
        GroupMesh w = new GroupMesh();
        w.keep(packet(GroupInbox.WATCH, 1, 10, NOW, NOW + 90, 3), NOW);
        w.keep(packet(GroupInbox.WATCH, 1, 11, NOW + 60, NOW + 150, 3), NOW + 60);
        assertEquals(1, w.stored(NOW + 60).size());
        assertEquals(0, w.stored(NOW + 151).size());

        for (int i = 0; i < GroupMesh.STORE_MAX + 10; i++) m.keep(packet(GroupInbox.TEXT, 3, i, NOW, 0, 3), NOW);
        assertEquals(GroupMesh.STORE_MAX, m.stored(NOW).size());
    }

    @Test
    public void alRecrearseElServicioLoGuardadoCuentaComoVisto() {
        byte[] p = packet(GroupInbox.TEXT, 1, 1, NOW, 0, 3);
        GroupMesh m = new GroupMesh();
        m.load(Arrays.asList(p, p), NOW);
        assertEquals(1, m.stored(NOW).size());
        assertFalse(m.fresh(p));
    }
}
